---
"@mark1russell7/optional": minor
---

The entry `/schema` has options for a schema or a value that a different person wrote. With no options, each check gives the result of version 1.11.0, but for one repair of shared schema records.

- `UNTRUSTED_OPTIONS` is the choice for each schema and value from outside. It sets `values` to `json`, `patterns` to `linear`, `maxDepth` to 1000, `maxSteps` to 10,000,000 and `maxErrors` to 10,000.
- The options `maxDepth`, `maxSteps` and `maxErrors` limit the levels, the work and the errors of a check. With no option, a check has no limit. At a limit, the last error has the name of the limit as its `keyword`.
- The option `patterns: "linear"` refuses a regular expression whose time can grow faster than the text. The default `any` accepts each regular expression, as before.
- The option `values: "json"` refuses each value that JSON does not have, for example a `Date`, `NaN` or a field with the value `undefined`. The default `any` applies the schema to each value, as before.
- One schema record in two places below two `$id` now resolves its references in each place. Before, each place used the targets of the first one. The checker reads such a record one time for each address, so a program that puts one record at a large number of addresses needs more time. `maxSteps` limits it.
- The option `errors: "first"` stops a check at the first bad field. `schemaDecoder` always stops there.
- A value with too many levels for the stack of the program gives a `Result` with the error `maxDepth`, not a `RangeError`. A check uses less of the stack at each level. A deep schema and a deep constant do not use the stack.
- The time of `uniqueItems` grows with the size of the list, not with its square. The exception is a list of records that are equal in their first 64 levels or first 10,000 parts.
- `anyOf` and `oneOf` give a `Result` for a value with some hundred thousand errors, not a `RangeError`.

The entry `/read` has more decoders. Each present decoder stays as it is.

- `readString`, `stringOf` and `decodeString` give a string with no change, also an empty string. `decodeText` removes the spaces at the two ends.
- `decodeInteger({ least, most })` and `decodeNumberIn({ least, most, above, below })` accept a number in a range. The error names the range.
- `decodeNullable(decoder)` accepts `null` as a value.
- `present(fields)` leaves out each field with the value `undefined`, and `Present<T>` is its type with optional keys. `decodePresentFields(shape)` is `decodeFields` with such a record.
