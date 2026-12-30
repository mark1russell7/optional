---
"@mark1russell7/optional": minor
---

The entry `/schema` has limits, for a schema or a value that a different person wrote. Each check now ends with a `Result`, also for a very deep value and for a schema that doubles its work at each reference.

- The options `maxDepth`, `maxSteps` and `maxErrors` limit the levels, the work and the errors of a check. `DEFAULT_SCHEMA_LIMITS` has the defaults: 1000, 10,000,000 and 10,000. At a limit, the last error has the name of the limit as its `keyword`. A value past a default limit gets this error, also when a check of the last version accepted the value or gave a longer list.
- The option `errors: "first"` stops a check at the first bad field. `schemaDecoder` always stops there.
- The option `patterns: "linear"` refuses a regular expression whose time can grow faster than the text. The default `any` accepts each regular expression, as before.
- The time of `uniqueItems` grows with the size of the list, not with its square.
- `anyOf` and `oneOf` give a `Result` for a value with some hundred thousand errors, not a `RangeError`.
