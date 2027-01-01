---
"@mark1russell7/optional": minor
---

MINOR: new exports and new optional parameters. Some results that were wrong change too.

New:

- `invalidOf(errors)` gives the invalid validation of a long list.
- `httpTimeReader({ now })` gives a reader of HTTP dates with your clock. A date of RFC 850 gets its century from `now`.
- `cachedSchemaChecker(schema, options)` keeps the checker of a schema object, so a component needs no cache of its own.
- The option `unknown: "refuse"` of the schema checker makes a keyword that it does not know a problem of the schema. It finds a misspelled keyword.
- `validationMonoid` takes two different errors, and then shows that the monoid is not commutative and not idempotent.
- The types `HttpTimeOptions`, `DecodeErrors`, `SchemaErrors`, `SchemaProblems` and `Join`. The lists of errors have one entry or more in their type.

Repairs that change a result:

- `fromSentinel` finds the sentinel `NaN`.
- `readTime` and `readHttpTime` accept a leap second at the end of a month, for example `2016-12-31T23:59:60Z`. Before, it gave `undefined`.
- `decodePattern` accepts a pattern that only the old mode of regular expressions reads, for example `\-`, as the schema keyword `pattern` does. Before, it threw a `SyntaxError`.
- `jsonDecoder` throws a `RangeError` for a `maxDepth` of `NaN`, of a negative number or of a fraction. With `Infinity`, a value with a cycle gives an error and no exception.
- A schema loop inside `not`, `if`, `oneOf` or `contains` refuses the value, as each other loop does. Before, it could accept the value.
- A key of `schemas` with a fragment, and a constant that JSON does not have under the rule `json`, give a problem of the schema.
- A text with a lone surrogate is not a member of the domain of texts in `/structure`, as in the JSON decoder.
- A value that a later schema of `anyOf` accepts needs less work, and a value that each schema refuses needs a little more.
- The checks of a long `enum` and of shared records do less work.
- Some words of errors are more exact. Code that compares the full text of an error needs a look.
- The lists of errors have a narrower type. Code that reads them needs no change. Code that writes its own function of the type `SchemaChecker` gives a list with one error or more. `schemaDecoder` also accepts a function that gives any list of errors.

Deprecated, with the same result as before:

- `pointerText`: use `formatPointer` of the entry `/read`.
- `tryCatch` with a function that gives a promise: use `tryCatchAsync`.
