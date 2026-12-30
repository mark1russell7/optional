---
"@mark1russell7/optional": minor
---

The entry `/schema` has options for a schema or a value that a different person wrote. With no options, each check gives the result of version 1.11.0.

- `UNTRUSTED_OPTIONS` is the choice for each schema and value from outside. It sets `patterns` to `linear`, `maxDepth` to 1000, `maxSteps` to 10,000,000 and `maxErrors` to 10,000.
- The options `maxDepth`, `maxSteps` and `maxErrors` limit the levels, the work and the errors of a check. With no option, a check has no limit. At a limit, the last error has the name of the limit as its `keyword`.
- The option `patterns: "linear"` refuses a regular expression whose time can grow faster than the text. The default `any` accepts each regular expression, as before.
- The option `errors: "first"` stops a check at the first bad field. `schemaDecoder` always stops there.
- A value with too many levels for the stack of the program gives a `Result` with the error `maxDepth`, not a `RangeError`. A check uses less of the stack at each level. A deep schema and a deep constant do not use the stack.
- The time of `uniqueItems` grows with the size of the list, not with its square.
- `anyOf` and `oneOf` give a `Result` for a value with some hundred thousand errors, not a `RangeError`.
