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

## License

[MIT](LICENSE)
