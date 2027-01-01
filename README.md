# optional

The Optional and the Result of the family. An optional is a value that is present (`some`) or absent (`none`). It replaces `null`, `undefined` and exceptions in a total evaluation. A result is a value (`ok`) or an error (`err`).

```sh
pnpm add @mark1russell7/optional
```

| Entry | What it has |
|---|---|
| `@mark1russell7/optional` | Optional values, results and validations |
| `@mark1russell7/optional/read` | [Typed reads](#typed-reads) of unknown values: readers and decoders |
| `@mark1russell7/optional/schema` | [Checks of a value](#schema-checks) against a JSON Schema of draft 2020-12 |
| `@mark1russell7/optional/structure` | The [structures](#structures) of the types as data, with their laws |

```ts
import { fromNullable, getOr, map, none, some, type Optional } from "@mark1russell7/optional";

const width: Optional<number> = some(4);
getOr(map(width, (w) => w * 2), 0); // 8
getOr(fromNullable(undefined), 0);  // 0
```

## Users

| Project | Use |
|---|---|
| [render](https://github.com/mark1russell7/render) | `@render/optional` gives the exports of this package. |
| [Vex](https://github.com/metrograph-labs/vex) | The type `Optional` of `@mark1russell7/vex` is the type of this package. |

## API

| Export | What it does |
|---|---|
| `Optional<T>`, `Some<T>`, `None` | The types: `{ tag: "some", value }` or `{ tag: "none" }` |
| `some(value)`, `none` | The two kinds of value. `none` is one frozen object. |
| `isSome(o)`, `isNone(o)` | The type guards |
| `map(o, f)`, `flatMap(o, f)` | `f` applies to a present value. An absent value stays absent. The tests check the functor laws and the monad laws. |
| `joinOptionals(a, b, join)` | Two present values join with `join`. With one present value, the result is that value. With no present value, it is `none`. |
| `filter(o, p)` | The present value stays when `p` is `true` for it. Otherwise, the result is `none`. A type guard `p` narrows the type. |
| `unwrap(o)`, `getOr(o, fallback)` | The present value, or `undefined`, or the fallback |
| `fromNullable(value)` | `none` for `null` and `undefined`, else `some(value)` |
| `fromSentinel(value, sentinel)`, `toSentinel(o, sentinel)` | The change between this form and a sentinel form |
| `Result<T, E>`, `Ok<T>`, `Err<E>` | The types: `{ tag: "ok", value }` or `{ tag: "err", error }` |
| `ok(value)`, `err(error)` | The two kinds of result |
| `isOk(r)`, `isErr(r)` | The type guards |
| `mapResult(r, f)`, `flatMapResult(r, f)` | `f` applies to a value. An error stays the same. The tests check the functor laws and the monad laws. |
| `mapErr(r, f)` | `f` applies to an error. A value stays the same. The tests check the functor laws. |
| `getOkOr(r, fallback)` | The value, or the fallback for an error |
| `tryCatch(f, onError?)`, `tryCatchAsync(f, onError?)` | `ok` of the value of `f`, or `err` of the thrown value or the rejection |
| `fromOptional(o, error)`, `toOptional(r)` | The change between an optional and a result. The tests check the round trip. |
| `Validation<T, E>`, `Valid<T>`, `Invalid<E>` | The types: `{ tag: "valid", value }` or `{ tag: "invalid", errors }` with one error or more |
| `valid(value)`, `invalid(...errors)`, `isValid(v)` | The two kinds of validation, and the type guard |
| `invalidOf(errors)` | The invalid validation of a list with one error or more. Use it for a long list, because a call with too many arguments stops. |
| `collectResults(results)` | The values of a list of results, or all errors of the list |
| `joinValidations(a, b, join)`, `mapValidation(v, f)` | The join of two validations, which keeps all errors, and a function on the value |
| `fromResult(r)`, `toResult(v)` | The change between a result and a validation. The result has the list of all errors. |

## Results

A result carries the error of a step that failed. `flatMapResult` stops at the first error.

```ts
import { err, flatMapResult, getOkOr, mapErr, ok, tryCatch, type Result } from "@mark1russell7/optional";

const parse = (text: string): Result<unknown, string> => mapErr(tryCatch(() => JSON.parse(text) as unknown), () => "not JSON");
const width = (value: unknown): Result<number, string> => (typeof value === "number" ? ok(value) : err("not a number"));

getOkOr(flatMapResult(parse("4"), width), 0);   // 4
flatMapResult(parse("{"), width);               // { tag: "err", error: "not JSON" }
```

## All errors

`flatMapResult` stops at the first error. `collectResults` gives all errors of a list of results.

```ts
import { collectResults, err, ok, toResult } from "@mark1russell7/optional";

const checked = collectResults([ok(1), err("no width"), err("no height")]);
// { tag: "invalid", errors: ["no width", "no height"] }
toResult(checked); // { tag: "err", error: ["no width", "no height"] }
```

A validation has its own name, because it is not a monad. In a monad, the join of two values agrees with `flatMap`. For two invalid values, `joinValidations` gives the errors of both. A `flatMap` cannot do this: it has no value for its function, so it cannot read the errors of the second one.

## Structures

The entry `@mark1russell7/optional/structure` gives the types of this package as data: domains, JSON codecs, structures and maps. Each part has its laws in the field `claims`, and the tests check each claim on random values with `checkClaims` of [`@mark1russell7/structures`](https://www.npmjs.com/package/@mark1russell7/structures). The entry has the [form of a type library](https://github.com/mark1russell7/algebra/blob/main/docs/TYPE-LIBRARIES.md), and it has no dependency.

| Type | Structures |
|---|---|
| `Optional<T>` | The monad of `map` and `flatMap`. Also a monoid, when `T` has an associative join. Its identity is `none`. |
| `Result<T, E>` | The monad of `mapResult` and `flatMapResult` |
| `Validation<T, E>` | The functor of `mapValidation`. Also a monoid, when `T` has a monoid. It keeps all errors. |

A monad is a functor too. `TYPES` has these structures for numbers and texts. These functions make them for other elements:

| Export | What it does |
|---|---|
| `optionalsOf`, `resultsOf`, `validationsOf` | The domain: the members, their equality, their text and a sampler with a seed |
| `optionalCodec`, `resultCodec`, `validationCodec` | The way to JSON and back |
| `optionalMonad`, `resultMonad`, `validationFunctor` | The monad or the functor |
| `optionalMonoid`, `validationMonoid` | The monoid from the join of the elements. The last parameter of `validationMonoid` gives two different errors. They show that the monoid is not commutative and not idempotent. |

```ts
import { none, some, type Optional } from "@mark1russell7/optional";
import { NUMBER_MAX, optionalMonoid } from "@mark1russell7/optional/structure";

const largest = optionalMonoid(NUMBER_MAX);
const read: Optional<number>[] = [some(3), none, some(9)];
read.reduce(largest.op.apply, largest.identity.value); // { tag: "some", value: 9 }
```

## Typed reads

The entry `@mark1russell7/optional/read` reads unknown values, for example the value of a parsed JSON text. It has no dependency.

- A reader gives a value of one type, or `undefined` for a value of a different type.
- A field reader reads an own field of a record. A field of the prototype gives `undefined`.
- A decoder gives a `Result`: the value, or the path of the first bad field.
- Use `readArray` when one bad item must not stop the other items, for example the entries of a feed. Use `decodeArray` when each item must be correct.

| Export | What it does |
|---|---|
| `isRecord(value)` | `true` for an object that is not an array and not `null` |
| `isPlainObject(value)` | `true` for a record whose prototype is `Object.prototype` or `null`. A class instance, a `Date` and a `Map` give `false`. |
| `readText`, `readNumber`, `readBoolean`, `readRecord` | A text with no space at its ends (a blank text gives `undefined`), a finite number, a boolean, a record |
| `readString`, `stringOf`, `decodeString` | A string with no change, for example a password or an edited text. An empty string stays. |
| `readTime(value)` | The milliseconds of an ISO 8601 text: a date, or a date and a time with a zone. Other texts give `undefined`. |
| `readHttpTime(value)` | The milliseconds of a date of HTTP (RFC 9110) or of mail and RSS (RFC 5322), for example `Wed, 18 Nov 2026 10:30:00 GMT` |
| `httpTimeReader({ now })` | A reader of the same dates, with your clock. A date of RFC 850 has a year of two digits, and `now` gives its century. |
| `readArray(value, item)` | The items that the reader `item` reads. The reader drops each other item. |
| `fieldOf`, `textOf`, `numberOf`, `booleanOf`, `timeOf`, `httpTimeOf`, `recordOf`, `arrayOf` | The same reads on an own field of a record |
| `decodeText`, `decodeNumber`, `decodeBoolean`, `decodeTime`, `decodeHttpTime`, `decodeRecord`, `decoderOf(reader, expected)` | Decoders of one value |
| `decodeArray(item)`, `decodeFields(shape)`, `decodeOptional(decoder)` | Decoders of an array, of a record and of an optional value |
| `decodeFields(shape, { unknown: "refuse" })` | A decoder of a record that refuses each field that `shape` does not name. A misspelled key of a file gives an error. |
| `decodePresentFields(shape, options)` | As `decodeFields`, but an absent field has no key in the record, and an optional key in its type |
| `present(fields)`, `Present<T>` | A record with no field that is `undefined`, and its type with optional keys. Use it with a result of `checkFields`. |
| `decodeInteger({ least, most })` | A decoder of a safe integer in a range, for example a count. The error names the range: `an integer of 0 or more`. |
| `decodeNumberIn({ least, most, above, below })` | A decoder of a finite number in a range. The limits `least` and `most` are in the range, and `above` and `below` are not. |
| `decodeOneOf(values, expected)` | A decoder of a text that is one of `values`, for example the ids of a table |
| `readPointer(document, pointer)` | The value that a JSON Pointer (RFC 6901) names, for example `/items/0/id`, or `undefined`. The escapes `~0` and `~1` work. It reads only own fields. |
| `parsePointer(pointer)`, `formatPointer(path)`, `readStep(value, step)` | The steps of a pointer with the escapes undone, the pointer of a path, and one step of a read. A bad pointer gives `undefined`. |
| `DecodeError`, `pathText(path)`, `kindOf(value)` | The error: the path as keys and indexes, the expected value and the kind of the found value. It does not hold the value. |
| `decodeError(path, expected, value)` | The error of a bad field, for a decoder that examines a rule between fields |
| `decodePattern(pattern, expected)` | A decoder of a text that agrees with a pattern of JSON Schema (flag `u`, not anchored). It does not change the text. |
| `decodeAbsentOr(decoder)` | A decoder of a field that can be absent. Only `undefined` is absent: `null` goes to `decoder`. |
| `decodeNullable(decoder)` | A decoder that gives `null` for `null`. Each other value goes to `decoder`, also `undefined`. |
| `checkFields(shape, options)`, `DecodeErrors` | A check of a record that gives one error for each bad field, not only the first. `DecodeErrors` is the type of its list, with one error or more. `decodeFields` gives the first of these errors. |
| `decodeUniqueList(item, expected, keyOf)` | A decoder of a list with one item or more and no two items with the same key |
| `decodeJson`, `jsonDecoder({ maxDepth })`, `JsonValue` | A decoder of a JSON value: finite numbers, no lone surrogate, only lists and plain objects, `DEFAULT_JSON_DEPTH` (64) levels or less |
| `isUnsafeKey(value)`, `UNSAFE_KEYS` | `true` for `__proto__`, `constructor` and `prototype`, the keys that code which writes a record by name must not use |

```ts
import { decodeArray, decodeFields, decodeText, decodeTime, pathText, textOf } from "@mark1russell7/optional/read";

textOf({ title: " Flood " }, "title"); // "Flood"
const feed = decodeFields({ items: decodeArray(decodeFields({ id: decodeText, sent: decodeTime })) });
const result = feed({ items: [{ id: "a", sent: "2026-11-18T10:00:00Z" }, { id: "b", sent: "Nov 18" }] });
// { tag: "err", error: { path: ["items", 1, "sent"], expected: "time", found: "string" } }
if (result.tag === "err") pathText(result.error.path); // "$.items[1].sent"
```

## Schema checks

The entry `@mark1russell7/optional/schema` checks a value against a JSON Schema of draft 2020-12. It has no dependency.

- A bad value gives the errors of all its bad fields, not only the first error. Each keyword that refuses a field gives one error, so one field can have more than one.
- Each error has the JSON Pointer (RFC 6901) of its field. An error does not hold the value of a field, but its pointer holds the keys. Do not write an error to a log when a key can be a secret.
- The checker reads the schema one time, before the first value. A bad schema gives a list of problems, and no checker.
- By default, the checker ignores a keyword that it does not know, as draft 2020-12 tells. With the option `unknown: "refuse"`, such a keyword is a problem of the schema. Use it for a schema that you write: it finds a misspelled keyword.
- The checker reads the schema as data. It makes no code from a text, so it operates under a content security policy with no `unsafe-eval`.
- The checker does not fetch a schema. The option `schemas` gives the documents that a `$ref` refers to.
- For a schema or a value that a different person wrote, use the options `UNTRUSTED_OPTIONS`. They give each check limits, so it always ends in a short time with a `Result` ([Limits](#limits)).
- The time of `uniqueItems` grows with the size of the list, not with its square. The exception is a list of records that are equal in their first 64 levels or first 10,000 parts.
- `multipleOf` is exact for decimal numbers, so `0.3` is a multiple of `0.1`. A length counts code points, not UTF-16 units.

| Export | What it does |
|---|---|
| `checkSchema(schema, value, options?)` | A `Result` in one call: the value, or a `SchemaRefusal`. Its parameters and its result are data. It reads the schema at each call. |
| `SchemaRefusal` | The reason of the refusal: `{ tag: "schema", problems }` for a bad schema, `{ tag: "value", errors }` for a bad value |
| `schemaChecker(schema, options?)` | A `Result`: a checker, or the problems of the schema. Each problem has its document, JSON Pointer, keyword and words. |
| `cachedSchemaChecker(schema, options?)` | The result of `schemaChecker`, kept for the next call with the same schema object and the same options object. Do not change a schema after its first use. |
| `SchemaErrors`, `SchemaProblems` | The lists of the errors of a value and of the problems of a schema, with one entry or more |
| `SchemaChecker<T>` | A checker: the value, or a list of `SchemaError`. `T` is a statement of the caller, not a proof. |
| `SchemaOptions` | The options: `schemas`, `patterns`, `values`, `errors`, `unknown` and the three limits |
| `UNTRUSTED_OPTIONS` | The options for each schema and value that a different person wrote: the rule `linear` for patterns, the rule `json` for values, and the three limits |
| `SchemaLimits` | The limits `maxDepth`, `maxSteps` and `maxErrors` |
| `SchemaError` | A `DecodeError` of the entry `/read`, with three more fields: `pointer`, `keyword` and `schemaPointer` |
| `schemaDecoder(checker)` | A decoder of the entry `/read`, with the first error of the checker. It stops at that error. |
| `pointerText(path)` | Deprecated: use `formatPointer` of the entry `/read`. It gives the same text. |
| `SUPPORTED_KEYWORDS`, `ANNOTATION_KEYWORDS`, `UNSUPPORTED_KEYWORDS` | The keywords that the checker applies, the keywords that refuse no value, and the keywords that it does not support, each with the reason |

```ts
import { schemaChecker } from "@mark1russell7/optional/schema";

const checker = schemaChecker({
  type: "object",
  required: ["id"],
  properties: { id: { type: "string" }, lines: { type: "array", items: { type: "integer", minimum: 1 } } },
});
if (checker.tag === "ok") checker.value({ lines: [1, 0, "2"] });
// { tag: "err", error: [
//   { pointer: "/id", keyword: "required", ... },
//   { pointer: "/lines/1", keyword: "minimum", ... },
//   { pointer: "/lines/2", keyword: "type", ... } ] }
```

### Limits

With no options, a check has no limits. That is correct for a schema and a value that you trust. For each schema or value that a different person wrote, use the options `UNTRUSTED_OPTIONS`:

```ts
import { checkSchema, schemaChecker, UNTRUSTED_OPTIONS } from "@mark1russell7/optional/schema";

checkSchema(schema, value, UNTRUSTED_OPTIONS);
const checker = schemaChecker(schema, { ...UNTRUSTED_OPTIONS, errors: "first", maxSteps: 100_000 });
```

| Option | Default | `UNTRUSTED_OPTIONS` | What it does |
|---|---|---|---|
| `maxDepth` | no limit | 1000 | Limits the levels of a schema, and of a check. Each step into a field is one level. Each step through a `$ref`, an `allOf` or another keyword that holds a schema is one level too. |
| `maxSteps` | no limit | 10,000,000 | Limits the work of one check. One schema on one place of the value is one step. It also limits the new reads of a record that a program put at more than one address of a schema. |
| `maxErrors` | no limit | 10,000 | Limits the errors of one check, and the problems of one schema. |
| `patterns` | `any` | `linear` | With `linear`, the checker refuses a regular expression whose time can grow faster than the text. The refusal is a problem of the schema, with the reason. |
| `values` | `any` | `json` | With `json`, the check refuses each value that JSON does not have, for example a `Date`, `NaN` or a field with the value `undefined`. |
| `errors` | `all` | not set | With `first`, the check stops at the first bad field and gives one error. |
| `unknown` | `ignore` | not set | With `refuse`, a keyword that the checker does not know is a problem of the schema. |

A check that gets to a limit stops, and gives a `Result` with one more error. The error has the root as its path, and its `keyword` is the name of the limit. The errors before it are correct, but the list is not complete.

The time to read a schema grows with the size of its text. The rule `linear` needs some seconds for a megabyte of patterns. Thus, limit the size of a text from outside before you parse it.

A value can have more levels than the stack of the program holds. It gives the error of `maxDepth`, also with no options. The checker does not throw a `RangeError` for it.

The rule `any` for values applies the schema to each value as it is. Then `type: "object"` accepts a `Date`, and `minimum` accepts `NaN`. Use `json` for a value that a program made, before `JSON.stringify` writes it.

The rule `linear` reads only the syntax of a pattern. It also refuses some patterns that are fast, for example a pattern with a look behind or a back reference. An unlimited repeat needs a `^` before it, or its place is the end of the pattern.

### Keywords

The checker applies each keyword of the vocabularies core, applicator, unevaluated and validation of draft 2020-12. This includes `$ref`, `$dynamicRef`, `unevaluatedProperties` and `unevaluatedItems`.

These items are not supported:

| Item | Reason |
|---|---|
| `$vocabulary` | The checker has one dialect: each vocabulary of draft 2020-12, with `format` as an annotation. A meta-schema cannot change the vocabularies. |
| A `$schema` of a different draft | The checker gives a problem of the schema, not a check of a different draft. |
| `format` as an assertion | Draft 2020-12 makes `format` an annotation by default. The checker reads `format`, `contentEncoding`, `contentMediaType` and `contentSchema` as annotations. |
| `dependencies` | This keyword is not a keyword of draft 2020-12. Use `dependentRequired` and `dependentSchemas`. |
| Integers past 2^53 | `JSON.parse` reads each number as a double. The checker compares the doubles that it gets. |

The tests start the official JSON Schema Test Suite for draft 2020-12. The file `test/json-schema-suite/README.md` gives the commit, the license and the reason of each skipped test case.

## Site

The site [mark1russell7.github.io/optional](https://mark1russell7.github.io/optional/) shows the package live in the browser:

- The pipeline playground shows the value after each step. After a `none`, the functions of the next steps do not operate.
- The law panel checks the functor laws and the monad laws on random cases from a seed.
- The typed reads section decodes a feed that you edit, and shows the path of each bad field.
- The API tables name each export of the four entries. A test compares them with the entries.
- The page [schema](https://mark1russell7.github.io/optional/schema/) checks a value against a schema. The page has a content security policy with no `unsafe-eval`. At each load, it checks its examples. The site check of CI fails when a check fails or the policy stops the checker.

The source of the site is in `site/`. `pnpm --filter @optional/site run dev` starts it.

## Commands

```sh
pnpm install
pnpm check    # the type check, the tests, the conventions, the API report and the writing rules, also of the site
pnpm build    # dist/: commit it after a change, because a github: dependency does not build the package
```

The package has no linter and no formatter of TypeScript, because the template of these repositories gives none to a package. The type check is strict, and `pnpm lint:ste` examines the prose.

Two scripts read times. Start them in CI only, because a time from a shared computer tells nothing:

- `bench/speed-gate.ts` times each case on the base commit and on the head. The workflow `speed.yml` starts it on each pull request that changes `dist/` or `bench/`.
- `bench/growth-gate.ts` compares the time of each case for 1,000 and for 10,000 items. It finds a cost that grows as the square. No workflow starts it at this time: its step is in the patch `notes/workflow-gates.patch`.

## Writing style

The prose of this repository follows ASD-STE100 Simplified Technical English (STE). STE is a style target. ASD does not certify this repository.

## License

MIT
