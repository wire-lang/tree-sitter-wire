; Patterns are written so that no two capture the same node, using predicates
; where they would otherwise overlap. That keeps the result independent of
; whether a highlighter lets the first or the last matching pattern win. The
; one exception is field access vs. method calls; see "Functions".
;
; Only predicates the tree-sitter core understands are used (match?, any-of?
; and their negations); editor-specific ones like has-ancestor? are avoided.

; ───────────────────────────── Comments ─────────────────────────────

(line_comment) @comment
(block_comment) @comment
(doc_comment) @comment.documentation

; ───────────────────────────── Literals ─────────────────────────────

(integer_literal) @number
(boolean_literal) @boolean
(string_literal) @string
(escape_sequence) @string.escape
(dontcare) @constant.builtin
(wildcard_pattern) @variable.builtin

; ────────────────────────────── Types ───────────────────────────────

((type_identifier) @type.builtin
  (#any-of? @type.builtin "bool" "u" "s" "Index" "clock" "reset" "int" "uint" "str"))

((type_identifier) @type
  (#not-any-of? @type "bool" "u" "s" "Index" "clock" "reset" "int" "uint" "str"))

; ──────────────────────── Identifiers by shape ───────────────────────
;
; Every `identifier` pattern below is guarded by exactly one of three
; mutually exclusive shapes: ALL_CAPS, Capitalized, or lowercase.

; WIDTH, DEPTH
((identifier) @constant
  (#match? @constant "^[A-Z][A-Z0-9_]*$"))

; Op::Add, Instr::Imm(..), Instr::Alu { .. }: enum variants.
((scoped_identifier
   name: (identifier) @constructor)
  (#match? @constructor "^[A-Z]")
  (#not-match? @constructor "^[A-Z][A-Z0-9_]*$"))

(enum_variant
  name: (identifier) @constructor
  (#not-match? @constructor "^[A-Z][A-Z0-9_]*$"))

; Op in Op::Add, Counter in Counter::<8>(..), Stream in `use std::stream::Stream`.
((scoped_identifier
   path: (identifier) @type)
  (#match? @type "^[A-Z]")
  (#not-match? @type "^[A-Z][A-Z0-9_]*$"))

((scoped_type_identifier
   path: (identifier) @type)
  (#match? @type "^[A-Z]")
  (#not-match? @type "^[A-Z][A-Z0-9_]*$"))

((generic_function
   function: (identifier) @type)
  (#match? @type "^[A-Z]")
  (#not-match? @type "^[A-Z][A-Z0-9_]*$"))

((call_expression
   function: (identifier) @type)
  (#match? @type "^[A-Z]")
  (#not-match? @type "^[A-Z][A-Z0-9_]*$"))

((use_list
   (identifier) @type)
  (#match? @type "^[A-Z]")
  (#not-match? @type "^[A-Z][A-Z0-9_]*$"))

; std::stream: lowercase path segments are modules.
((scoped_identifier
   path: (identifier) @module)
  (#match? @module "^[a-z_]"))

((scoped_type_identifier
   path: (identifier) @module)
  (#match? @module "^[a-z_]"))

((scoped_use_list
   path: (identifier) @module)
  (#match? @module "^[a-z_]"))

((use_wildcard
   (identifier) @module)
  (#match? @module "^[a-z_]"))

; `stream` in std::stream::Valid, std::stream::{..} and std::stream::*.
((scoped_identifier
   path: (scoped_identifier
     name: (identifier) @module))
  (#match? @module "^[a-z_]"))

((scoped_type_identifier
   path: (scoped_identifier
     name: (identifier) @module))
  (#match? @module "^[a-z_]"))

((scoped_use_list
   path: (scoped_identifier
     name: (identifier) @module))
  (#match? @module "^[a-z_]"))

((use_wildcard
   (scoped_identifier
     name: (identifier) @module))
  (#match? @module "^[a-z_]"))

; ───────────────────────────── Functions ─────────────────────────────

((function_item
   name: (identifier) @function)
  (#match? @function "^[a-z_]"))

((pipeline_item
   name: (identifier) @function)
  (#match? @function "^[a-z_]"))

((call_expression
   function: (identifier) @function.call)
  (#match? @function.call "^[a-z_]"))

((call_expression
   function: (scoped_identifier
     name: (identifier) @function.call))
  (#match? @function.call "^[a-z_]"))

((generic_function
   function: (identifier) @function.call)
  (#match? @function.call "^[a-z_]"))

; `a.b` is a property unless it is called, as in `a.b()` or `a.b::<4>()`.
; Queries cannot say "not inside a call", so this is the one place that relies
; on pattern order: the last matching pattern wins, as in the tree-sitter CLI
; and Neovim, so the general property pattern comes before the method ones.
(field_expression
  field: (field_identifier) @property)

(call_expression
  function: (field_expression
    field: (field_identifier) @function.method.call))

(generic_function
  function: (field_expression
    field: (field_identifier) @function.method.call))

; ──────────────────────── Parameters and fields ─────────────────────

((parameter
   name: (identifier) @variable.parameter)
  (#match? @variable.parameter "^[a-z_]"))

((port
   name: (identifier) @variable.parameter)
  (#match? @variable.parameter "^[a-z_]"))

((named_argument
   name: (identifier) @variable.parameter)
  (#match? @variable.parameter "^[a-z_]"))

(field_declaration
  name: (field_identifier) @property)

(field_initializer
  field: (field_identifier) @property)

(field_pattern
  name: (field_identifier) @property)

(domain_property
  name: (field_identifier) @property)

; ───────────────────────────── Attributes ────────────────────────────

((attribute
   name: (identifier) @attribute)
  (#not-match? @attribute "^[A-Z][A-Z0-9_]*$"))

(attribute
  name: (scoped_identifier
    name: (identifier) @attribute))

; ────────────────────────────── Keywords ─────────────────────────────

(visibility) @keyword.modifier

[
  "const"
  "type"
  "domain"
  "struct"
  "enum"
  "interface"
  "module"
  "extern"
  "pipeline"
  "latency"
  "let"
  "reg"
  "mem"
  "comb"
  "stage"
  "flip"
  "clock"
  "reset"
  "sync"
  "async"
  "high"
  "low"
  "in"
  "out"
  "inout"
  "as"
] @keyword

"fn" @keyword.function
"use" @keyword.import
"return" @keyword.return
"for" @keyword.repeat

[
  "if"
  "else"
  "match"
] @keyword.conditional

[
  "assert"
  "assume"
  "cover"
] @keyword.debug

; ──────────────────────────── Operators ──────────────────────────────

[
  "="
  "=="
  "!="
  "<="
  ">="
  "||"
  "&&"
  "|"
  "^"
  "&"
  "<<"
  ">>"
  "++"
  "+"
  "-"
  "+%"
  "-%"
  "*"
  "*%"
  "/"
  "%"
  "!"
  "<>"
  ".."
  "..="
  "=>"
  "->"
] @operator

; `<` and `>` are brackets around generic arguments, comparisons elsewhere.
(type_arguments ["<" ">"] @punctuation.bracket)
(type_parameters ["<" ">"] @punctuation.bracket)
(binary_expression operator: ["<" ">"] @operator)

; ─────────────────────────── Punctuation ─────────────────────────────

[
  "("
  ")"
  "["
  "]"
  "{"
  "}"
] @punctuation.bracket

[
  ","
  ";"
  ":"
  "::"
  "."
] @punctuation.delimiter

"#" @punctuation.special
"@" @punctuation.special
