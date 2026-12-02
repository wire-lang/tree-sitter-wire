# tree-sitter-wire

[Tree-sitter](https://tree-sitter.github.io/) grammar for Wire, a hardware
description language.

## Development

```sh
npm ci                                # install the pinned tree-sitter CLI
npm run generate                      # regenerate src/ from grammar.js
npm test                              # run the corpus tests in test/corpus
npm run parse -- examples/demo.wire   # print the syntax tree for a file
```

The generated parser in `src/` is committed, so the grammar can be built
without the tree-sitter CLI. After editing `grammar.js`, run `npm run generate`
and commit the result; CI fails if `src/` is out of date.

`src/scanner.c` is written by hand, not generated. It lexes block comments,
which nest, so a regular expression cannot match them, and the contents of
strings, so that `/*` in a string does not start a comment.

The grammar parses every file the Wire compiler parses. CI checks this on each
change and daily against the compiler's `main` branch: it parses the
compiler's golden corpus, standard library and examples, and every source the
compiler's unit tests parse. To run the check from a compiler checkout next to
this one:

```sh
WIRE_SNIPPETS=/tmp/wire-snippets cargo test
WIRE_SNIPPETS=/tmp/wire-snippets cargo test tree_sitter_parses_the_corpus -- --ignored
```

## License

[MIT](LICENSE)
