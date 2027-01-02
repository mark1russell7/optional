# Changelog

This file lists the changes of each version of `@mark1russell7/optional`. The versions follow Semantic Versioning.

## 1.12.1

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 1.12.0

### Minor Changes

- b6e2222: The entry `/schema` has options for a schema or a value that a different person wrote. With no options, each check gives the result of version 1.11.0, but for one repair of shared schema records.
  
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

## 1.11.0

### Minor Changes

- d346fd1: The new entry `/structure` gives the optional, the result and the validation as data: domains, JSON codecs, structures and maps, each with its laws. `optionalMonoid` makes a monoid from each associative join, with `none` as the identity.
  
  The root entry has `joinOptionals`, and the new type `Validation` for a value or all errors. `collectResults` makes a validation from a list of results.

## 1.10.1

### Patch Changes

- 4f6f2cc: The fields of `Some`, `Ok` and `Err` have a text each. A tool that is made from the types of the package shows these texts to its user. The behaviour does not change.

## 1.10.0

### Minor Changes

- 33c30a7: The entry `/read` has the new function `checkFields`: a check of a record that gives one error for each bad field, not only the first. Its first error is the error of `decodeFields`. The new type `DecodedFields` names the record of the two functions.

## 1.9.1

### Patch Changes

- 11d7b9c: The source maps of the build come from TypeScript 7.1. The code and the API are the same.

## 1.9.0

### Minor Changes

- dc94127: The entry `@mark1russell7/optional/schema` gets `checkSchema(schema, value, options)`: the check of one value in one call. Its parameters and its result are data. The new type `SchemaRefusal` tells a bad schema from a bad value.
- a76a68e: The entry `@mark1russell7/optional/read` gets a reader of JSON Pointers (RFC 6901): `readPointer`, `parsePointer`, `formatPointer` and `readStep`. The reader works with the escapes `~0` and `~1`, reads only own fields, and gives `undefined` for a value that is not there.

## 1.8.0

### Minor Changes

- 4164677: The entry `@mark1russell7/optional/read` gets more decoders: `decodeError`, `decodePattern`, `decodeAbsentOr`, `decodeUniqueList`, `decodeJson` and `jsonDecoder` with a depth limit, and the unsafe-key check `isUnsafeKey` with `UNSAFE_KEYS`.

## 1.7.0

### Minor Changes

- 54a1fd5: The new entry `@mark1russell7/optional/schema` checks a value against a JSON Schema of draft 2020-12. A bad value gives one error for each bad field, with its JSON Pointer. The checker reads the schema as data, so it operates under a content security policy with no `unsafe-eval`.

## 1.6.0

### Minor Changes

- 0b86d24: The entry `/read` gets the option `unknown: "refuse"` of `decodeFields` and the decoder `decodeOneOf`. The option refuses each field that the shape does not name. The default keeps the old behavior.

### Patch Changes

- e3f2e16: An automated dependency update changes the shipped files, so this PATCH ships them.

## 1.5.1

An automated dependency update changes the shipped files, so this PATCH ships them.

## 1.5.0

- The entry `/read` has the new function `readHttpTime`. It reads the three date forms of RFC 9110 and the date and time of RFC 5322, the date of RSS.
- A zone is an offset, for example `-0500`, or a name of RFC 5322, for example `GMT` or `EST`. `UTC` and the military zone `Z` are also UTC.
- A year of two digits follows RFC 5322: 00 to 49 are 2000 to 2049. A military zone other than `Z` gives `undefined`.
- `httpTimeOf` reads an own field of a record with `readHttpTime`, and `decodeHttpTime` is its decoder.
- MINOR: three new exports, and each old export stays the same.

## 1.4.0

- The entry `/read` has the new function `isPlainObject`. It is true for a record whose prototype is `Object.prototype` or `null`.
- An object literal, a value of `JSON.parse` and `Object.create(null)` are plain objects. An array, a class instance, a `Date` and a `Map` are not.
- MINOR: a new export, and each old export stays the same.

## 1.3.0

- The new entry `@mark1russell7/optional/read` reads unknown values, for example the value of a parsed JSON text. The root entry does not change.
- `isRecord` is true for an object that is not an array and not `null`.
- The readers `readText`, `readNumber`, `readBoolean`, `readTime`, `readRecord` and `readArray` give `undefined` for a value of a wrong type.
- `readTime` reads only ISO 8601: a date, or a date and a time with a zone. A local time with no zone gives `undefined`.
- The field readers `fieldOf`, `textOf`, `numberOf`, `booleanOf`, `timeOf`, `recordOf` and `arrayOf` read only an own field of a record.
- The decoders give a `Result`. The error has the path of the first bad field as keys and indexes, the expected value and the kind of the found value.
- MINOR: a new entry, and each old export stays the same.
