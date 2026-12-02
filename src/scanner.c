// External scanner for Wire: nested block comments and string contents.
//
// `/* a /* b */ c */` is one comment. A regex cannot count nesting, so the
// block comment is lexed here. An unterminated one is not a token, and the
// parser reports an error.
//
// Comments are extras, valid between any two tokens, so the scanner is also
// asked for one inside a string. String contents are lexed here too, which
// keeps `"/* x */"` a string.

#include "tree_sitter/parser.h"

#include <wctype.h>

enum TokenType {
  BLOCK_COMMENT,
  STRING_CONTENT,
  ERROR_SENTINEL,
};

void *tree_sitter_wire_external_scanner_create(void) { return NULL; }

void tree_sitter_wire_external_scanner_destroy(void *payload) { (void)payload; }

unsigned tree_sitter_wire_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_wire_external_scanner_deserialize(void *payload, const char *buffer,
                                                   unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

// Everything up to a quote, a backslash or a line break. A string does not
// span lines.
static bool scan_string_content(TSLexer *lexer) {
  bool has_content = false;
  while (!lexer->eof(lexer) && lexer->lookahead != '"' && lexer->lookahead != '\\' &&
         lexer->lookahead != '\r' && lexer->lookahead != '\n') {
    lexer->advance(lexer, false);
    has_content = true;
  }
  lexer->mark_end(lexer);
  lexer->result_symbol = STRING_CONTENT;
  return has_content;
}

static bool scan_block_comment(TSLexer *lexer) {
  // The scanner runs before the lexer skips whitespace.
  while (iswspace(lexer->lookahead)) {
    lexer->advance(lexer, true);
  }

  if (lexer->lookahead != '/') {
    return false;
  }
  lexer->advance(lexer, false);
  if (lexer->lookahead != '*') {
    return false;
  }
  lexer->advance(lexer, false);

  unsigned depth = 1;
  while (!lexer->eof(lexer)) {
    int32_t character = lexer->lookahead;
    lexer->advance(lexer, false);

    if (character == '/' && lexer->lookahead == '*') {
      lexer->advance(lexer, false);
      depth++;
    } else if (character == '*' && lexer->lookahead == '/') {
      lexer->advance(lexer, false);
      depth--;
      if (depth == 0) {
        lexer->mark_end(lexer);
        lexer->result_symbol = BLOCK_COMMENT;
        return true;
      }
    }
  }

  return false;
}

bool tree_sitter_wire_external_scanner_scan(void *payload, TSLexer *lexer,
                                            const bool *valid_symbols) {
  (void)payload;

  // During error recovery every symbol is valid, so string contents cannot
  // be told apart from code. Only comments are lexed then.
  bool recovering = valid_symbols[ERROR_SENTINEL];

  if (valid_symbols[STRING_CONTENT] && !recovering) {
    return scan_string_content(lexer);
  }

  if (valid_symbols[BLOCK_COMMENT]) {
    return scan_block_comment(lexer);
  }

  return false;
}
