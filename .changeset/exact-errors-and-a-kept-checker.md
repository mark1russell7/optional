---
"@mark1russell7/optional": minor
---

MINOR: new exports and new optional parameters. Some results that were wrong change too.

New:

- `invalidOf(errors)` gives the invalid validation of a long list.
- `httpTimeReader({ now })` gives a reader of HTTP dates with your clock. A date of RFC 850 gets its century from `now`, and a leap second is a correct time.
- `cachedSchemaChecker(schema, options)` keeps the checker of a schema object, so a component needs no cache of its own.
- The option `unknown: "refuse"` of the schema checker makes a keyword that it does not know a problem of the schema. It finds a misspelled keyword.
- `validationMonoid` takes two different errors, and then shows that the monoid is not commutative and not idempotent.
- The types `HttpTimeOptions`, `DecodeErrors`, `SchemaErrors`, `SchemaProblems` and `Join`. The lists of errors have one entry or more in their type.

Repairs:

- `fromSentinel` finds the sentinel `NaN`.
- A schema loop inside `not`, `if`, `oneOf` or `contains` refuses the value, as each other loop does. Before, it could accept the value.
- A key of `schemas` with a fragment, a bad constant and a bad `maxDepth` give a clear error.
- A text with a lone surrogate is not a member of the domain of texts in `/structure`, as in the JSON decoder.
- The checks of `anyOf`, of a long `enum` and of shared records do less work.
- Some words of errors are more exact. Code that compares the full text of an error needs a look.

Deprecated, with the same result as before:

- `pointerText`: use `formatPointer` of the entry `/read`.
- `tryCatch` with a function that gives a promise: use `tryCatchAsync`.
