---
"@mark1russell7/optional": minor
---

The entry `/read` has the new function `checkFields`: a check of a record that gives one error for each bad field, not only the first. Its first error is the error of `decodeFields`. The new type `DecodedFields` names the record of the two functions.
