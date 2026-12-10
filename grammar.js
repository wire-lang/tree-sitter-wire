/**
 * @file Tree-sitter grammar for Wire, a hardware description language.
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  or: 2,
  and: 3,
  compare: 4,
  bitor: 5,
  bitxor: 6,
  bitand: 7,
  shift: 8,
  concat: 9,
  additive: 10,
  multiplicative: 11,
  cast: 12,
  unary: 13,
  postfix: 15,
  generic: 20,
};

const BINARY_OPERATORS = [
  [PREC.or, ['||']],
  [PREC.and, ['&&']],
  [PREC.compare, ['==', '!=', '<', '<=', '>', '>=']],
  [PREC.bitor, ['|']],
  [PREC.bitxor, ['^']],
  [PREC.bitand, ['&']],
  [PREC.shift, ['<<', '>>']],
  [PREC.concat, ['++']],
  [PREC.additive, ['+', '-', '+%', '-%']],
  [PREC.multiplicative, ['*', '*%', '/', '%']],
];

// Inside `<...>` only arithmetic is allowed, so `>` always closes the list.
const CONST_OPERATORS = BINARY_OPERATORS.filter(
  ([precedence]) =>
    precedence === PREC.additive || precedence === PREC.multiplicative,
);

const sepBy1 = (sep, rule) => seq(rule, repeat(seq(sep, rule)));
const commaSep1 = (rule) => seq(sepBy1(',', rule), optional(','));
const commaSep = (rule) => optional(commaSep1(rule));

/**
 * The operator rules of one expression family. Wire has three: plain
 * expressions, conditions (no struct literals) and const expressions
 * (arithmetic only, no struct literals). A family's operands are its own
 * members, so its restriction reaches every operand outside brackets, as in
 * the compiler. The plain family's rules are the visible nodes. The others
 * are hidden and aliased to them.
 *
 * @param {string} prefix rule name prefix, empty for the plain family
 * @param {string} operand the family's expression rule
 * @param {any[]} table binary operator table
 * @param {($: any) => RuleOrLiteral[]} atoms the family's other atoms
 */
function operatorRules(prefix, operand, table, atoms) {
  const name = (base) => (prefix ? `_${prefix}_${base}` : base);
  return {
    [name('unary_expression')]: ($) =>
      prec(
        PREC.unary,
        seq(field('operator', choice('!', '-')), field('operand', $[operand])),
      ),

    [name('binary_expression')]: ($) =>
      choice(
        ...table.map(([precedence, tokens]) =>
          prec.left(
            precedence,
            seq(
              field('left', $[operand]),
              field(
                'operator',
                tokens.length === 1 ? tokens[0] : choice(...tokens),
              ),
              field('right', $[operand]),
            ),
          ),
        ),
      ),

    [name('cast_expression')]: ($) =>
      prec.left(
        PREC.cast,
        seq(field('value', $[operand]), 'as', field('type', $._type)),
      ),

    [name('call_expression')]: ($) =>
      prec(
        PREC.postfix,
        seq(field('function', $[operand]), field('arguments', $.arguments)),
      ),

    // Turbofish: `Counter::<8>`, `x.trunc::<4>`. A path stops before `::<`.
    // Postfix binds tightest, so the target is never a prefix, binary or
    // cast expression.
    [name('generic_function')]: ($) =>
      prec(
        PREC.postfix,
        seq(
          field(
            'function',
            choice(
              $._path,
              ...literals($),
              ...postfixOperators($, prefix),
              ...atoms($),
            ),
          ),
          '::',
          field('type_arguments', $.type_arguments),
        ),
      ),

    [name('field_expression')]: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $[operand]),
          '.',
          field('field', choice($._field_identifier, $.integer_literal)),
        ),
      ),

    // a[3], a[7:0]
    [name('index_expression')]: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $[operand]),
          '[',
          field('index', $._expression),
          optional(seq(':', field('low', $._expression))),
          ']',
        ),
      ),
  };
}

/**
 * A family's rule, aliased to its visible name.
 *
 * @param {any} $
 * @param {string} prefix
 * @param {string[]} names
 */
const familyRules = ($, prefix, names) =>
  names.map((base) =>
    prefix ? alias($[`_${prefix}_${base}`], $[base]) : $[base],
  );

/** @param {any} $ @param {string} prefix */
const prefixOperators = ($, prefix) =>
  familyRules($, prefix, [
    'unary_expression',
    'binary_expression',
    'cast_expression',
  ]);

/** @param {any} $ @param {string} prefix */
const postfixOperators = ($, prefix) =>
  familyRules($, prefix, [
    'call_expression',
    'generic_function',
    'field_expression',
    'index_expression',
  ]);

/** Literal atoms. @param {any} $ */
const literals = ($) => [
  $.integer_literal,
  $.boolean_literal,
  $.string_literal,
  $.dontcare,
];

/** Atoms of plain expressions, besides paths and literals. @param {any} $ */
const expressionAtoms = ($) => [
  $.parenthesized_expression,
  $.tuple_expression,
  $.unit_expression,
  $.array_expression,
  $.struct_expression,
  $._block_like_expression,
];

/** Atoms of conditions, besides paths and literals. @param {any} $ */
const conditionAtoms = ($) => [
  $.parenthesized_expression,
  $.tuple_expression,
  $.unit_expression,
  $.array_expression,
  $._block_like_expression,
];

/**
 * Atoms of const expressions that can start a generic argument. A tuple,
 * unit or array there starts a type.
 *
 * @param {any} $
 */
const constArgumentAtoms = ($) => [
  $.parenthesized_expression,
  $.struct_expression,
  alias($.block, $.const_block),
  $.comb_block,
  $.if_expression,
  $.match_expression,
];

/** Atoms of const expressions, besides paths and literals. @param {any} $ */
const constAtoms = ($) => [
  ...constArgumentAtoms($),
  $.tuple_expression,
  $.unit_expression,
  $.array_expression,
];

/**
 * A family's members that are not a bare path.
 *
 * @param {any} $
 * @param {string} prefix
 * @param {($: any) => RuleOrLiteral[]} atoms
 */
const nonPath = ($, prefix, atoms) => [
  ...literals($),
  ...prefixOperators($, prefix),
  ...postfixOperators($, prefix),
  ...atoms($),
];

/** Types without a domain. @param {any} $ */
const typeAtoms = ($) => [
  $._type_identifier,
  $.scoped_type_identifier,
  $.generic_type,
  $.array_type,
  $.tuple_type,
  $.unit_type,
  $.parenthesized_type,
  $.flip_type,
  $.function_type,
];

/**
 * Types without a domain that can start a generic argument. There `(x)` is
 * a const expression.
 *
 * @param {any} $
 */
const typeArgumentAtoms = ($) =>
  typeAtoms($).filter((rule) => rule.name !== 'parenthesized_type');

/** Patterns that can be an operand of `|`. @param {any} $ */
const patternAtoms = ($) => [
  $.integer_literal,
  $.negative_literal,
  $.bit_pattern,
  $.boolean_literal,
  $.string_literal,
  $.identifier,
  $.scoped_identifier,
  $.wildcard_pattern,
  $.tuple_pattern,
  $.parenthesized_pattern,
  $.tuple_struct_pattern,
  $.struct_pattern,
  $.range_pattern,
];

module.exports = grammar({
  name: 'wire',

  // `_error_sentinel` is in no rule. The parser marks it valid only during
  // error recovery, which tells the scanner that it cannot trust the others.
  externals: ($) => [$.block_comment, $.string_content, $._error_sentinel],

  extras: ($) => [/\s/, $.line_comment, $.block_comment, $.doc_comment],

  word: ($) => $.identifier,

  supertypes: ($) => [$._expression, $._type, $._pattern, $._statement, $._item],

  conflicts: ($) => [
    [$._type_identifier, $.scoped_identifier],
    [$.unit_type, $.unit_expression],
    [$._type_identifier, $._expression],
  ],

  rules: {
    source_file: ($) => repeat($._item),

    // ---------------------------------------------------------------- Items

    _item: ($) =>
      choice(
        $.attribute_item,
        $.use_declaration,
        $.const_item,
        $.type_item,
        $.domain_item,
        $.struct_item,
        $.enum_item,
        $.interface_item,
        $.module_item,
        $.extern_module_item,
        $.pipeline_item,
        $.function_item,
      ),

    visibility: (_) => 'pub',

    attribute_item: ($) => seq('#', '[', commaSep1($.attribute), ']'),

    // #[top], #[name("PLLE2_BASE")], #[test(cycles = 300)]
    attribute: ($) =>
      seq(
        field('name', $._path),
        optional(field('arguments', alias($.attribute_arguments, $.arguments))),
      ),

    attribute_arguments: ($) =>
      seq(
        '(',
        commaSep(
          choice($._expression, alias($.attribute_argument, $.named_argument)),
        ),
        ')',
      ),

    attribute_argument: ($) =>
      seq(field('name', $.identifier), '=', field('value', $._expression)),

    use_declaration: ($) =>
      seq(optional($.visibility), 'use', field('argument', $._use_clause), ';'),

    _use_clause: ($) =>
      choice($._path, $.scoped_use_list, $.use_wildcard, $.use_as_clause),

    scoped_use_list: ($) =>
      seq(optional(seq(field('path', $._path), '::')), field('list', $.use_list)),

    use_list: ($) => seq('{', commaSep($._use_clause), '}'),

    use_wildcard: ($) => seq(optional(seq($._path, '::')), '*'),

    use_as_clause: ($) =>
      seq(field('path', $._path), 'as', field('alias', $.identifier)),

    const_item: ($) =>
      seq(
        optional($.visibility),
        'const',
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        '=',
        field('value', $._expression),
        ';',
      ),

    type_item: ($) =>
      seq(
        optional($.visibility),
        'type',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        '=',
        field('type', $._type),
        ';',
      ),

    // domain Sys { clock: clk, reset: rst sync high, period: 40 }
    domain_item: ($) =>
      seq(
        optional($.visibility),
        'domain',
        field('name', $._type_identifier),
        field('body', $.domain_body),
      ),

    domain_body: ($) =>
      seq(
        '{',
        commaSep(choice($.clock_field, $.reset_field, $.domain_property)),
        '}',
      ),

    clock_field: ($) => seq('clock', ':', field('signal', $.identifier)),

    // reset: none, reset: rst sync high, reset: rst_n low async. The parser
    // takes settings after `none` too, elaboration rejects them.
    reset_field: ($) =>
      seq(
        'reset',
        ':',
        choice('none', field('signal', $.identifier)),
        optional($._reset_settings),
      ),

    // Each setting at most once, in either order.
    _reset_settings: ($) =>
      choice(
        seq(
          field('kind', $.reset_kind),
          optional(field('polarity', $.reset_polarity)),
        ),
        seq(
          field('polarity', $.reset_polarity),
          optional(field('kind', $.reset_kind)),
        ),
      ),

    reset_kind: (_) => choice('sync', 'async'),
    reset_polarity: (_) => choice('high', 'low'),

    domain_property: ($) =>
      seq(field('name', $._field_identifier), ':', field('value', $._expression)),

    struct_item: ($) =>
      seq(
        optional($.visibility),
        'struct',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.field_declaration_list),
      ),

    field_declaration_list: ($) =>
      seq('{', commaSep(seq(repeat($.attribute_item), $.field_declaration)), '}'),

    field_declaration: ($) =>
      seq(field('name', $._field_identifier), ':', field('type', $._type)),

    ordered_field_declaration_list: ($) => seq('(', commaSep($._type), ')'),

    enum_item: ($) =>
      seq(
        optional($.visibility),
        'enum',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        optional(seq(':', field('repr', $._type))),
        field('body', $.enum_variant_list),
      ),

    enum_variant_list: ($) =>
      seq('{', commaSep(seq(repeat($.attribute_item), $.enum_variant)), '}'),

    enum_variant: ($) =>
      seq(
        field('name', $.identifier),
        optional(
          field(
            'body',
            choice($.field_declaration_list, $.ordered_field_declaration_list),
          ),
        ),
        optional(seq('=', field('value', $._expression))),
      ),

    interface_item: ($) =>
      seq(
        optional($.visibility),
        'interface',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('body', $.port_block),
      ),

    port_block: ($) =>
      seq('{', commaSep(seq(repeat($.attribute_item), $.port)), '}'),

    module_item: ($) =>
      seq(
        optional($.visibility),
        'module',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('inputs', $.port_list),
        optional(seq('->', field('outputs', $.port_list))),
        optional(field('domain', $.domain_annotation)),
        field('body', $.block),
      ),

    // Verilog and vendor black boxes.
    extern_module_item: ($) =>
      seq(
        optional($.visibility),
        'extern',
        'module',
        field('name', $._type_identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('inputs', $.port_list),
        optional(seq('->', field('outputs', $.port_list))),
        optional(field('domain', $.domain_annotation)),
        ';',
      ),

    port_list: ($) =>
      seq('(', commaSep(seq(repeat($.attribute_item), $.port)), ')'),

    port: ($) =>
      seq(
        field('name', $.identifier),
        ':',
        optional(field('direction', $.port_direction)),
        field('type', $._type),
      ),

    port_direction: (_) => choice('in', 'out', 'inout'),

    domain_annotation: ($) => seq('@', field('name', $._type_identifier)),

    // pipeline mul_add(a: u<16>, b: u<16>) -> u<32> latency 2 { ... }
    pipeline_item: ($) =>
      seq(
        optional($.visibility),
        'pipeline',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        '->',
        field('return_type', $._type),
        'latency',
        field('latency', $._condition),
        optional(field('domain', $.domain_annotation)),
        field('body', $.block),
      ),

    function_item: ($) =>
      seq(
        optional($.visibility),
        'fn',
        field('name', $.identifier),
        optional(field('type_parameters', $.type_parameters)),
        field('parameters', $.parameters),
        optional(seq('->', field('return_type', $._type))),
        field('body', $.block),
      ),

    parameters: ($) => seq('(', commaSep($.parameter), ')'),

    parameter: ($) =>
      seq(
        optional('const'),
        field('name', $.identifier),
        ':',
        field('type', $._type),
      ),

    type_parameters: ($) =>
      seq(
        '<',
        commaSep1(choice($.const_parameter, $.domain_parameter, $.type_parameter)),
        '>',
      ),

    const_parameter: ($) =>
      seq(
        'const',
        field('name', $.identifier),
        ':',
        field('type', $._type),
        optional(seq('=', field('default', $._const_expression))),
      ),

    domain_parameter: ($) => seq('domain', field('name', $._type_identifier)),

    type_parameter: ($) =>
      seq(
        field('name', $._type_identifier),
        optional(seq('=', field('default', $._type))),
      ),

    // ---------------------------------------------------------------- Types

    _type: ($) => choice(...typeAtoms($), $.domain_type),

    // Preferred over `_type`, so in `fn(A) -> B @D` the domain is on `B`.
    _type_atom: ($) => prec(1, choice(...typeAtoms($))),

    _type_identifier: ($) => alias($.identifier, $.type_identifier),

    scoped_type_identifier: ($) =>
      seq(field('path', $._path), '::', field('name', $._type_identifier)),

    // u<8>, s<W + 1>, Stream<Pixel>, Fifo<u<8>, {DEPTH << 1}>
    generic_type: ($) =>
      prec(
        PREC.generic,
        seq(
          field('type', choice($._type_identifier, $.scoped_type_identifier)),
          field('type_arguments', $.type_arguments),
        ),
      ),

    // Each argument is a type, a const expression, or `_` to infer it.
    type_arguments: ($) =>
      seq(
        '<',
        commaSep1(
          choice($._type_argument, $._const_argument, $.inferred_argument),
        ),
        '>',
      ),

    _type_argument: ($) =>
      choice(
        ...typeArgumentAtoms($),
        alias($._type_argument_domain_type, $.domain_type),
      ),

    _type_argument_domain_type: ($) =>
      seq(
        field('type', choice(...typeArgumentAtoms($))),
        '@',
        field('domain', $._type_identifier),
      ),

    inferred_argument: (_) => '_',

    array_type: ($) =>
      seq('[', field('element', $._type), ';', field('length', $._expression), ']'),

    tuple_type: ($) =>
      seq('(', $._type, ',', optional(commaSep1($._type)), ')'),

    unit_type: (_) => seq('(', ')'),

    parenthesized_type: ($) => seq('(', $._type, ')'),

    flip_type: ($) => seq('flip', field('type', $._type_atom)),

    // fn(u<8>, bool) -> u<8>, a compile-time function.
    function_type: ($) =>
      seq(
        'fn',
        field('parameters', alias($.function_type_parameters, $.parameters)),
        optional(seq('->', field('return_type', $._type))),
      ),

    function_type_parameters: ($) => seq('(', commaSep($._type), ')'),

    domain_type: ($) =>
      seq(field('type', $._type_atom), '@', field('domain', $._type_identifier)),

    // ----------------------------------------------------------- Statements

    // A block-like expression right before `}` is the block's value.
    block: ($) =>
      seq(
        '{',
        repeat($._statement),
        choice(
          seq(optional($._expression), '}'),
          prec(2, seq($._block_like_expression, '}')),
        ),
      ),

    _statement: ($) =>
      choice(
        $.attribute_item,
        $.expression_statement,
        $.let_declaration,
        $.reg_declaration,
        $.mem_declaration,
        $.const_item,
        $.assignment_statement,
        $.connect_statement,
        $.for_statement,
        $.stage_statement,
        $.assertion_statement,
        $.return_statement,
        $.empty_statement,
      ),

    empty_statement: (_) => ';',

    // A block-like statement needs no `;` and does not continue into an
    // operator: `if c {} -x;` is two statements.
    expression_statement: ($) =>
      choice(
        seq($._expression, ';'),
        prec(1, $._block_like_expression),
        prec(2, seq($._block_like_expression, ';')),
      ),

    let_declaration: ($) =>
      seq(
        'let',
        field('pattern', $._pattern),
        optional(seq(':', field('type', $._type))),
        optional(seq('=', field('value', $._expression))),
        ';',
      ),

    // reg count: u<8> @Sys = 0;
    reg_declaration: ($) =>
      seq(
        'reg',
        field('name', $.identifier),
        ':',
        field('type', $._type),
        optional(seq('=', field('value', $._expression))),
        ';',
      ),

    // mem ram: [u<32>; 1024] @Sys = [0; 1024];
    mem_declaration: ($) =>
      seq(
        'mem',
        field('name', $.identifier),
        ':',
        field('type', $._type),
        optional(seq('=', field('value', $._expression))),
        ';',
      ),

    assignment_statement: ($) =>
      seq(field('left', $._expression), '=', field('right', $._expression), ';'),

    // Bulk interface connection: `fifo.input <> upstream;`
    connect_statement: ($) =>
      seq(field('left', $._expression), '<>', field('right', $._expression), ';'),

    // Elaboration-time loop: `for i in 0..N { ... }`.
    for_statement: ($) =>
      seq(
        'for',
        field('pattern', choice($.identifier, $.wildcard_pattern)),
        'in',
        field('value', $.range_expression),
        field('body', $.block),
      ),

    // Ranges are written only in `for` loops and in patterns.
    range_expression: ($) =>
      seq(
        field('start', $._condition),
        field('operator', choice('..', '..=')),
        field('end', $._condition),
      ),

    stage_statement: (_) => seq('stage', ';'),

    assertion_statement: ($) =>
      seq(
        field('kind', choice('assert', 'assume', 'cover')),
        field('condition', $._expression),
        optional(seq(',', field('message', $.string_literal))),
        ';',
      ),

    return_statement: ($) => seq('return', optional($._expression), ';'),

    // ---------------------------------------------------------- Expressions

    _expression: ($) =>
      choice(
        $.identifier,
        $.scoped_identifier,
        ...nonPath($, '', expressionAtoms),
      ),

    ...operatorRules('', '_expression', BINARY_OPERATORS, expressionAtoms),

    // The condition of `if`, `match` and `for`, and the `latency` value.
    // These never start a struct literal, so in `if c { ... }` the brace
    // opens the block.
    _condition: ($) =>
      choice(
        $.identifier,
        $.scoped_identifier,
        ...nonPath($, 'condition', conditionAtoms),
      ),

    ...operatorRules('condition', '_condition', BINARY_OPERATORS, conditionAtoms),

    // Generic arguments and const parameter defaults. `{ ... }` lifts the
    // operator restriction: `u<{N << 1}>`.
    _const_expression: ($) =>
      choice($.identifier, $.scoped_identifier, ...nonPath($, 'const', constAtoms)),

    // A whole generic argument. A bare path there is a type.
    _const_argument: ($) => choice(...nonPath($, 'const', constArgumentAtoms)),

    ...operatorRules('const', '_const_expression', CONST_OPERATORS, constAtoms),

    _block_like_expression: ($) =>
      choice($.block, $.comb_block, $.if_expression, $.match_expression),

    _path: ($) => choice($.identifier, $.scoped_identifier),

    scoped_identifier: ($) =>
      seq(field('path', $._path), '::', field('name', $.identifier)),

    arguments: ($) =>
      seq('(', commaSep(choice($._expression, $.named_argument)), ')'),

    named_argument: ($) =>
      seq(field('name', $.identifier), ':', field('value', $._expression)),

    parenthesized_expression: ($) => seq('(', $._expression, ')'),

    tuple_expression: ($) =>
      seq('(', $._expression, ',', optional(commaSep1($._expression)), ')'),

    unit_expression: (_) => seq('(', ')'),

    array_expression: ($) =>
      seq(
        '[',
        choice(
          seq(field('value', $._expression), ';', field('length', $._expression)),
          commaSep($._expression),
        ),
        ']',
      ),

    struct_expression: ($) =>
      seq(
        field('name', choice($._type_identifier, $.scoped_type_identifier)),
        field('body', $.field_initializer_list),
      ),

    field_initializer_list: ($) => seq('{', commaSep($.field_initializer), '}'),

    field_initializer: ($) =>
      seq(field('field', $._field_identifier), ':', field('value', $._expression)),

    comb_block: ($) => seq('comb', $.block),

    if_expression: ($) =>
      prec.right(
        seq(
          'if',
          field('condition', $._condition),
          field('consequence', $.block),
          optional(field('alternative', $.else_clause)),
        ),
      ),

    else_clause: ($) => seq('else', choice($.block, $.if_expression)),

    match_expression: ($) =>
      seq('match', field('value', $._condition), field('body', $.match_block)),

    match_block: ($) =>
      seq(
        '{',
        repeat($.match_arm),
        optional(alias($.last_match_arm, $.match_arm)),
        '}',
      ),

    // An arm with a block-like body needs no comma.
    match_arm: ($) =>
      seq(
        field('pattern', $.match_pattern),
        '=>',
        choice(
          seq(field('value', $._expression), ','),
          field('value', prec(1, $._block_like_expression)),
        ),
      ),

    last_match_arm: ($) =>
      seq(
        field('pattern', $.match_pattern),
        '=>',
        field('value', $._expression),
      ),

    match_pattern: ($) =>
      seq($._pattern, optional(seq('if', field('condition', $._expression)))),

    // ------------------------------------------------------------- Patterns

    _pattern: ($) => choice(...patternAtoms($), $.or_pattern),

    _or_pattern_operand: ($) => choice(...patternAtoms($)),

    wildcard_pattern: (_) => '_',

    negative_literal: ($) => seq('-', $.integer_literal),

    // (), (a,), (a, b)
    tuple_pattern: ($) =>
      seq(
        '(',
        optional(seq($._pattern, ',', optional(commaSep1($._pattern)))),
        ')',
      ),

    parenthesized_pattern: ($) => seq('(', $._pattern, ')'),

    tuple_struct_pattern: ($) =>
      seq(field('type', $._path), '(', commaSep($._pattern), ')'),

    struct_pattern: ($) =>
      seq(
        field('type', $._path),
        '{',
        commaSep(choice($.field_pattern, $.remaining_field_pattern)),
        '}',
      ),

    field_pattern: ($) =>
      seq(
        field('name', $._field_identifier),
        optional(seq(':', field('pattern', $._pattern))),
      ),

    remaining_field_pattern: (_) => '..',

    or_pattern: ($) =>
      seq($._or_pattern_operand, repeat1(seq('|', $._or_pattern_operand))),

    range_pattern: ($) =>
      seq(
        field('start', choice($.integer_literal, $.negative_literal)),
        choice('..=', '..'),
        field('end', choice($.integer_literal, $.negative_literal)),
      ),

    // ------------------------------------------------------------- Literals

    // 42, 1_000, 0xff, 0o17, 0b1010
    integer_literal: (_) =>
      token(
        choice(
          /[0-9][0-9_]*/,
          /0[xX][0-9a-fA-F_]+/,
          /0[oO][0-7_]+/,
          /0[bB][01_]+/,
        ),
      ),

    // 0b10??_01??, 0o7?, 0x?F: each `?` digit is don't-care. Patterns only.
    bit_pattern: (_) =>
      token(
        choice(
          /0[bB][01_]*\?[01_?]*/,
          /0[oO][0-7_]*\?[0-7_?]*/,
          /0[xX][0-9a-fA-F_]*\?[0-9a-fA-F_?]*/,
        ),
      ),

    boolean_literal: (_) => choice('true', 'false'),

    dontcare: (_) => 'dontcare',

    // `string_content` is lexed by the external scanner, so `/*` inside a
    // string does not start a comment.
    string_literal: ($) =>
      seq(
        '"',
        repeat(choice($.string_content, $.escape_sequence)),
        token.immediate('"'),
      ),

    // \n \r \t \0 \\ \" \', \x41 up to \x7F, \u{1F600}
    escape_sequence: (_) =>
      token.immediate(
        seq(
          '\\',
          choice(/[nrt0\\"']/, /x[0-7][0-9a-fA-F]/, /u\{[0-9a-fA-F]{1,6}\}/),
        ),
      ),

    _field_identifier: ($) => alias($.identifier, $.field_identifier),

    identifier: (_) => /[a-zA-Z_][a-zA-Z0-9_]*/,

    // ------------------------------------------------------------- Comments

    // `///` not followed by another `/` starts a doc comment. `//`, and
    // `////` or more slashes, start a line comment. Block comments nest, so
    // the external scanner lexes them.
    line_comment: (_) => token(/\/\/([^/\n][^\n]*)?|\/\/\/\/[^\n]*/),

    doc_comment: (_) => token(/\/\/\/([^/\n][^\n]*)?/),
  },
});
