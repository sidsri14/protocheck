# protocheck

Audit JavaScript source text for prototype-pollution shapes:

- `__proto__` / `constructor.prototype` used
- merge/copy helpers fed request bodies, query strings, or parsed input
- bracket assignments keyed by request data
- `for...in` copies with no own-property guard nearby
- dotted-path setters fed untrusted input
- self-declared examples/fixtures

## Run

Node 20+, no dependencies:

```sh
node bin/protocheck.js check <file>
node bin/protocheck.js check <file> --json --fail-on-high
node bin/protocheck.js rules
```

## Rules

| id | severity | fires when |
|---|---|---|
| P001 | high | `__proto__` or `constructor.prototype` appears on a non-comment line |
| P002 | high | `merge`/`extend`/`Object.assign`/`defaultsDeep` etc. called with `req.body`, `req.query`, `req.params`, `JSON.parse`, `payload`, `userInput`, `untrusted`, or `input` |
| P003 | medium | `target[...req.body/query/params/payload...] =` bracket assignment keyed by request input |
| P004 | medium | `for (... in ...)` loop with no `Object.hasOwn`/`hasOwnProperty`/`Object.keys` within 4 lines |
| P005 | medium | `setPath`/`setByPath`/`setNested`/`deepSet`/`setIn`/`assignPath`/`set` called with request/parsed input |
| P006 | low | file declares itself an example / fixture |

`#`, `//`, `/*`, `*` comment lines and `protocheck:ignore` lines are skipped
by line-scoped rules.

Scoring: 100 minus 10 per high, 5 per medium, 2 per low, floored at 0.
`pass` is false when any high finding exists.

## Example

```sh
$ node bin/protocheck.js check examples/sloppy.js
protocheck protocheck/report/v1 lines=8
score=78 high=1 medium=2 low=1 pass=false
```

## Tests

```sh
npm test
```

17 tests cover each rule's firing and non-firing case, comment exemptions,
guard-aware `for...in` handling, multi-finding aggregation, scoring,
formatting, and rule listing.

## Limits

- Reads text with line-scoped regexes — nothing is executed, no object is
  touched, no request is parsed.
- Cannot follow values across helper functions or know whether a key
  allowlist lives in another module.
- P004 checks a ±4 line window for a guard; unusual layouts may need
  `protocheck:ignore` on reviewed loops.
- A clean report means "no obvious pollution shape", not "the app cannot be
  polluted".

## License

MIT
