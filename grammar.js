/**
 * @file Tree-sitter grammar for Wire, a hardware description language.
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  range: 1,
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

const sepBy1 = (sep, rule) => seq(rule, repeat(seq(sep, rule)));
const commaSep1 = (rule) => seq(sepBy1(',', rule), optional(','));
const commaSep = (rule) => optional(commaSep1(rule));

module.exports = grammar({
  name: 'wire',

  extras: ($) => [/\s/, $.line_comment, $.block_comment, $.doc_comment],

  word: ($) => $.identifier,

  supertypes: ($) => [$._expression, $._type, $._pattern, $._statement, $._item],

  conflicts: ($) => [
    // `if en {` — `en` could start a struct literal `en { field: ... }`.
    [$._expression, $._type_identifier],
    [$.scoped_identifier, $._type_identifier],
  ],

  rules: {
    source_file: ($) => repeat($._item),

    // ───────────────────────────── Items ─────────────────────────────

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

    attribute: ($) =>
      seq(field('name', $._path), optional(field('arguments', $.arguments))),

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

    // domain Sys { clock: clk, reset: rst sync high }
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

    reset_field: ($) =>
      seq(
        'reset',
        ':',
        field('signal', $.identifier),
        optional(field('kind', $.reset_kind)),
        optional(field('polarity', $.reset_polarity)),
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

    port_block: ($) => seq('{', commaSep($.port), '}'),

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

    // Verilog / vendor black boxes.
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

    port_list: ($) => seq('(', commaSep($.port), ')'),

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
        field(
          'latency',
          choice($.integer_literal, $.identifier, $.parenthesized_expression),
        ),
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

    // ───────────────────────────── Types ─────────────────────────────

    _type: ($) =>
      choice(
        $._type_identifier,
        $.scoped_type_identifier,
        $.generic_type,
        $.array_type,
        $.tuple_type,
        $.unit_type,
        $.flip_type,
        $.domain_type,
      ),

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

    type_arguments: ($) =>
      seq('<', commaSep1(choice($._type, $._const_argument)), '>'),

    array_type: ($) =>
      seq('[', field('element', $._type), ';', field('length', $._expression), ']'),

    tuple_type: ($) =>
      seq('(', $._type, ',', optional(commaSep1($._type)), ')'),

    unit_type: (_) => seq('(', ')'),

    flip_type: ($) => prec(1, seq('flip', field('type', $._type))),

    domain_type: ($) =>
      prec.left(seq(field('type', $._type), '@', field('domain', $._type_identifier))),

    // ──────────────── Const expressions (inside `<...>`) ────────────────
    //
    // Restricted so that `>` always closes the argument list. Comparisons and
    // shifts need a const block: `u<{N << 1}>`.

    _const_argument: ($) =>
      choice(
        $.integer_literal,
        $.boolean_literal,
        alias($.const_binary_expression, $.binary_expression),
        alias($.const_call_expression, $.call_expression),
        alias($.const_parenthesized_expression, $.parenthesized_expression),
        $.const_block,
      ),

    _const_expression: ($) =>
      choice($.identifier, $.scoped_identifier, $._const_argument),

    const_binary_expression: ($) => {
      const table = [
        [PREC.additive, choice('+', '-')],
        [PREC.multiplicative, choice('*', '/', '%')],
      ];
      return choice(
        ...table.map(([p, op]) =>
          prec.left(
            p,
            seq(
              field('left', $._const_expression),
              field('operator', op),
              field('right', $._const_expression),
            ),
          ),
        ),
      );
    },

    const_call_expression: ($) =>
      seq(field('function', $._path), field('arguments', $.arguments)),

    const_parenthesized_expression: ($) => seq('(', $._const_expression, ')'),

    const_block: ($) => seq('{', $._expression, '}'),

    // ─────────────────────────── Statements ───────────────────────────

    block: ($) => seq('{', repeat($._statement), optional($._expression), '}'),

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

    expression_statement: ($) =>
      choice(seq($._expression, ';'), prec(1, $._block_like_expression)),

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

    // mem ram: [u<32>; 1024] @Sys;
    mem_declaration: ($) =>
      seq('mem', field('name', $.identifier), ':', field('type', $._type), ';'),

    assignment_statement: ($) =>
      seq(field('left', $._expression), '=', field('right', $._expression), ';'),

    // Bulk interface connection: `fifo.input <> upstream;`
    connect_statement: ($) =>
      seq(field('left', $._expression), '<>', field('right', $._expression), ';'),

    // Elaboration-time loop (generate).
    for_statement: ($) =>
      seq(
        'for',
        field('pattern', $._pattern),
        'in',
        field('value', $._expression),
        field('body', $.block),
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

    // ─────────────────────────── Expressions ───────────────────────────

    _expression: ($) =>
      choice(
        $.identifier,
        $.scoped_identifier,
        $.integer_literal,
        $.boolean_literal,
        $.string_literal,
        $.dontcare,
        $.unary_expression,
        $.binary_expression,
        $.cast_expression,
        $.range_expression,
        $.call_expression,
        $.generic_function,
        $.field_expression,
        $.index_expression,
        $.parenthesized_expression,
        $.tuple_expression,
        $.array_expression,
        $.struct_expression,
        $._block_like_expression,
      ),

    _block_like_expression: ($) =>
      choice($.block, $.comb_block, $.if_expression, $.match_expression),

    _path: ($) => choice($.identifier, $.scoped_identifier),

    scoped_identifier: ($) =>
      seq(field('path', $._path), '::', field('name', $.identifier)),

    unary_expression: ($) =>
      prec(
        PREC.unary,
        seq(field('operator', choice('!', '-')), field('operand', $._expression)),
      ),

    binary_expression: ($) => {
      const table = [
        [PREC.or, '||'],
        [PREC.and, '&&'],
        [PREC.compare, choice('==', '!=', '<', '<=', '>', '>=')],
        [PREC.bitor, '|'],
        [PREC.bitxor, '^'],
        [PREC.bitand, '&'],
        [PREC.shift, choice('<<', '>>')],
        [PREC.concat, '++'],
        [PREC.additive, choice('+', '-', '+%', '-%')],
        [PREC.multiplicative, choice('*', '*%', '/', '%')],
      ];
      return choice(
        ...table.map(([p, op]) =>
          prec.left(
            p,
            seq(
              field('left', $._expression),
              field('operator', op),
              field('right', $._expression),
            ),
          ),
        ),
      );
    },

    cast_expression: ($) =>
      prec.left(
        PREC.cast,
        seq(field('value', $._expression), 'as', field('type', $._type)),
      ),

    range_expression: ($) =>
      prec.left(
        PREC.range,
        seq(
          field('start', $._expression),
          field('operator', choice('..', '..=')),
          field('end', $._expression),
        ),
      ),

    call_expression: ($) =>
      prec(
        PREC.postfix,
        seq(field('function', $._expression), field('arguments', $.arguments)),
      ),

    arguments: ($) =>
      seq('(', commaSep(choice($._expression, $.named_argument)), ')'),

    named_argument: ($) =>
      seq(field('name', $.identifier), ':', field('value', $._expression)),

    // Counter::<8>, x.trunc::<4>
    generic_function: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('function', choice($._path, $.field_expression)),
          '::',
          field('type_arguments', $.type_arguments),
        ),
      ),

    field_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '.',
          field('field', choice($._field_identifier, $.integer_literal)),
        ),
      ),

    // a[3], a[7:0]
    index_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '[',
          field('index', $._expression),
          optional(seq(':', field('low', $._expression))),
          ']',
        ),
      ),

    parenthesized_expression: ($) => seq('(', $._expression, ')'),

    tuple_expression: ($) =>
      seq('(', $._expression, ',', optional(commaSep1($._expression)), ')'),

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
      prec.dynamic(
        -1,
        seq(
          field('name', choice($._type_identifier, $.scoped_type_identifier)),
          field('body', $.field_initializer_list),
        ),
      ),

    field_initializer_list: ($) => seq('{', commaSep($.field_initializer), '}'),

    field_initializer: ($) =>
      seq(field('field', $._field_identifier), ':', field('value', $._expression)),

    comb_block: ($) => seq('comb', $.block),

    if_expression: ($) =>
      prec.right(
        seq(
          'if',
          field('condition', $._expression),
          field('consequence', $.block),
          optional(field('alternative', $.else_clause)),
        ),
      ),

    else_clause: ($) => seq('else', choice($.block, $.if_expression)),

    match_expression: ($) =>
      seq('match', field('value', $._expression), field('body', $.match_block)),

    match_block: ($) =>
      seq(
        '{',
        repeat($.match_arm),
        optional(alias($.last_match_arm, $.match_arm)),
        '}',
      ),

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

    // ──────────────────────────── Patterns ────────────────────────────

    _pattern: ($) =>
      choice(
        $.integer_literal,
        $.boolean_literal,
        $.string_literal,
        $.negative_literal,
        $.identifier,
        $.scoped_identifier,
        $.wildcard_pattern,
        $.tuple_pattern,
        $.tuple_struct_pattern,
        $.struct_pattern,
        $.or_pattern,
        $.range_pattern,
      ),

    wildcard_pattern: (_) => '_',

    negative_literal: ($) => seq('-', $.integer_literal),

    tuple_pattern: ($) => seq('(', commaSep($._pattern), ')'),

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

    or_pattern: ($) => prec.left(-1, seq($._pattern, '|', $._pattern)),

    range_pattern: ($) =>
      seq(
        field('start', choice($.integer_literal, $.negative_literal)),
        choice('..=', '..'),
        field('end', choice($.integer_literal, $.negative_literal)),
      ),

    // ──────────────────────────── Literals ────────────────────────────

    // 42, 1_000, 0xff, 0o17, 0b1010, 0b10??_01?? (`?` = don't-care bit in patterns)
    integer_literal: (_) =>
      token(
        choice(
          /[0-9][0-9_]*/,
          /0[xX][0-9a-fA-F_]+/,
          /0[oO][0-7_]+/,
          /0[bB][01_?]+/,
        ),
      ),

    boolean_literal: (_) => choice('true', 'false'),

    dontcare: (_) => 'dontcare',

    string_literal: ($) =>
      seq(
        '"',
        repeat(choice($.string_content, $.escape_sequence)),
        token.immediate('"'),
      ),

    string_content: (_) => token.immediate(prec(1, /[^"\\\n]+/)),

    escape_sequence: (_) => token.immediate(seq('\\', /[\\"nrt0]/)),

    _field_identifier: ($) => alias($.identifier, $.field_identifier),

    identifier: (_) => /[a-zA-Z_][a-zA-Z0-9_]*/,

    // ──────────────────────────── Comments ────────────────────────────

    line_comment: (_) => token(seq('//', /[^\n]*/)),

    doc_comment: (_) => token(prec(1, seq('///', /[^\n]*/))),

    block_comment: (_) =>
      token(seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/')),
  },
});
