---
"@mark1russell7/optional": minor
---

The new entry `@mark1russell7/optional/schema` checks a value against a JSON Schema of draft 2020-12. A bad value gives one error for each bad field, with its JSON Pointer. The checker reads the schema as data, so it operates under a content security policy with no `unsafe-eval`.
