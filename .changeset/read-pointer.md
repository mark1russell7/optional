---
"@mark1russell7/optional": minor
---

The entry `@mark1russell7/optional/read` gets a reader of JSON Pointers (RFC 6901): `readPointer`, `parsePointer`, `formatPointer` and `readStep`. The reader works with the escapes `~0` and `~1`, reads only own fields, and gives `undefined` for a value that is not there.
