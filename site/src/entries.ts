// The API tables of the entries /read, /schema and /structure, with live examples. api.ts has the table of the root entry.
// The test of this file reads the four entries from the field `exports` of the package, so a new export needs a row.
import { none, some } from "@mark1russell7/optional";
import {
  arrayOf,
  checkFields,
  decodeAbsentOr,
  decodeArray,
  decodeFields,
  decodeInteger,
  decodeJson,
  decodeNullable,
  decodeNumber,
  decodeOneOf,
  decodePattern,
  decodeText,
  decodeUniqueList,
  formatPointer,
  httpTimeReader,
  isPlainObject,
  isUnsafeKey,
  kindOf,
  numberOf,
  parsePointer,
  pathText,
  present,
  readHttpTime,
  readPointer,
  readText,
  readTime,
  stringOf,
  textOf,
} from "@mark1russell7/optional/read";
import { ANNOTATION_KEYWORDS, cachedSchemaChecker, checkSchema, schemaChecker, schemaDecoder, UNTRUSTED_OPTIONS } from "@mark1russell7/optional/schema";
import { NUMBER_MAX, OPTIONAL_NUMBER_JSON, OPTIONAL_NUMBER_MAX, optionalMonoid, optionalsOf, TEXT_VALIDATION_JOIN, TYPES, WHOLE_NUMBERS } from "@mark1russell7/optional/structure";
import { API, type ApiRow } from "./api.ts";

const json = (value: unknown): string => JSON.stringify(value) ?? "undefined";

const READ: readonly ApiRow[] = [
  {
    names: ["isRecord(value)", "isPlainObject(value)", "kindOf(value)"],
    what: "The check of a record, the check of a plain object, and the kind of a value as text.",
    examples: [
      { code: "isPlainObject(new Date(0))", run: () => isPlainObject(new Date(0)) },
      { code: "kindOf([1])", run: () => kindOf([1]) },
    ],
  },
  {
    names: ["readText(value)", "readString(value)", "readNumber(value)", "readBoolean(value)", "readRecord(value)", "readArray(value, item)"],
    what: "A reader gives a value of one type, or undefined for a different type.",
    examples: [{ code: "readText(\" Flood \")", run: () => readText(" Flood ") }],
  },
  {
    names: ["readTime(value)", "readHttpTime(value)", "httpTimeReader(options)"],
    what: "The milliseconds of a date of ISO 8601, or of a date of HTTP, mail and RSS. The option now selects the century of a year with two digits.",
    examples: [
      { code: "readTime(\"2026-11-18T10:30:00Z\")", run: () => readTime("2026-11-18T10:30:00Z") },
      { code: "readHttpTime(\"Wed, 18 Nov 2026 10:30:00 GMT\")", run: () => readHttpTime("Wed, 18 Nov 2026 10:30:00 GMT") },
      { code: "httpTimeReader({ now: Date.UTC(2027, 0) })(\"Monday, 01-Mar-77 00:00:00 GMT\")", run: () => httpTimeReader({ now: Date.UTC(2027, 0) })("Monday, 01-Mar-77 00:00:00 GMT") },
    ],
  },
  {
    names: ["fieldOf(value, key)", "textOf(value, key)", "stringOf(value, key)", "numberOf(value, key)", "booleanOf(value, key)", "timeOf(value, key)", "httpTimeOf(value, key)", "recordOf(value, key)", "arrayOf(value, key, item)"],
    what: "The same reads on an own field of a record. A field of the prototype gives undefined.",
    examples: [
      { code: "textOf({ title: \" Flood \" }, \"title\")", run: () => textOf({ title: " Flood " }, "title") },
      { code: "stringOf({ title: \" Flood \" }, \"title\")", run: () => json(stringOf({ title: " Flood " }, "title")) },
      { code: "numberOf({ count: \"4\" }, \"count\")", run: () => numberOf({ count: "4" }, "count") },
      { code: "arrayOf({ tags: [\"a\", 1] }, \"tags\", readText)", run: () => json(arrayOf({ tags: ["a", 1] }, "tags", readText)) },
    ],
  },
  {
    names: ["decodeText", "decodeString", "decodeNumber", "decodeBoolean", "decodeTime", "decodeHttpTime", "decodeRecord", "decoderOf(reader, expected)"],
    what: "A decoder gives a Result: the value, or the path, the expected value and the found kind of the first bad field.",
    examples: [
      { code: "decodeNumber(4)", run: () => decodeNumber(4) },
      { code: "decodeNumber(NaN)", run: () => json(decodeNumber(NaN)) },
    ],
  },
  {
    names: ["decodeInteger(range)", "decodeNumberIn(range)", "decodeOneOf(values, expected)", "decodePattern(pattern, expected)"],
    what: "Decoders with a rule: a range, a list of permitted texts, a regular expression.",
    examples: [
      { code: "decodeInteger({ least: 0 })(-1)", run: () => json(decodeInteger({ least: 0 })(-1)) },
      { code: "decodeOneOf([\"low\", \"high\"], \"a level\")(\"low\")", run: () => decodeOneOf(["low", "high"], "a level")("low") },
      { code: "decodePattern(\"^[a-z]+$\", \"a name\")(\"B\")", run: () => json(decodePattern("^[a-z]+$", "a name")("B")) },
    ],
  },
  {
    names: ["decodeArray(item)", "decodeUniqueList(item, expected, keyOf)", "decodeOptional(decoder)", "decodeAbsentOr(decoder)", "decodeNullable(decoder)"],
    what: "Decoders that hold another decoder: a list, a list with no equal items, a value that can be absent or null.",
    examples: [
      { code: "decodeArray(decodeNumber)([1, \"2\"])", run: () => json(decodeArray(decodeNumber)([1, "2"])) },
      { code: "decodeUniqueList(decodeText, \"a new name\", (x) => x)([\"a\", \"a\"])", run: () => json(decodeUniqueList(decodeText, "a new name", (x) => x)(["a", "a"])) },
      { code: "decodeAbsentOr(decodeText)(undefined)", run: () => decodeAbsentOr(decodeText)(undefined) },
      { code: "decodeNullable(decodeText)(null)", run: () => decodeNullable(decodeText)(null) },
    ],
  },
  {
    names: ["decodeFields(shape, options)", "decodePresentFields(shape, options)", "checkFields(shape, options)", "present(fields)"],
    what: "Decoders of a record. The function checkFields gives one error for each bad field, and present leaves out each field that is undefined.",
    examples: [
      { code: "decodeFields({ id: decodeText })({ id: \"a\" })", run: () => json(decodeFields({ id: decodeText })({ id: "a" })) },
      {
        code: "checkFields({ id: decodeText, count: decodeNumber })({}) // the paths",
        run: () => {
          const checked = checkFields({ id: decodeText, count: decodeNumber })({});
          return checked.tag === "ok" ? "no error" : checked.error.map((error) => pathText(error.path)).join(", ");
        },
      },
      { code: "present({ a: 1, b: undefined })", run: () => json(present({ a: 1, b: undefined })) },
    ],
  },
  {
    names: ["decodeJson", "jsonDecoder(options)", "DEFAULT_JSON_DEPTH"],
    what: "A decoder of a value that JSON has, with a limit of levels.",
    examples: [
      { code: "decodeJson({ a: [1, null] })", run: () => json(decodeJson({ a: [1, null] })) },
      { code: "decodeJson({ at: new Date(0) })", run: () => json(decodeJson({ at: new Date(0) })) },
    ],
  },
  {
    names: ["readPointer(document, pointer)", "parsePointer(pointer)", "formatPointer(path)", "readStep(value, step)", "pathText(path)", "decodeError(path, expected, value)"],
    what: "JSON Pointers (RFC 6901), the text of a path, and an error for a rule between fields.",
    examples: [
      { code: "readPointer({ items: [{ id: \"a\" }] }, \"/items/0/id\")", run: () => readPointer({ items: [{ id: "a" }] }, "/items/0/id") },
      { code: "formatPointer([\"a/b\", 0])", run: () => formatPointer(["a/b", 0]) },
      { code: "parsePointer(\"/a~2\")", run: () => parsePointer("/a~2") },
      { code: "pathText([\"items\", 1, \"sent\"])", run: () => pathText(["items", 1, "sent"]) },
    ],
  },
  {
    names: ["isUnsafeKey(value)", "UNSAFE_KEYS"],
    what: "The keys that code which writes a record by name must not use.",
    examples: [{ code: "isUnsafeKey(\"__proto__\")", run: () => isUnsafeKey("__proto__") }],
  },
];

const SCHEMA: readonly ApiRow[] = [
  {
    names: ["schemaChecker(schema, options)", "cachedSchemaChecker(schema, options)"],
    what: "The checker of a schema, or the problems of the schema. The second function reads each schema record one time.",
    examples: [
      { code: "schemaChecker({ type: \"text\" }).tag", run: () => schemaChecker({ type: "text" }).tag },
      { code: "schemaChecker({ requird: [\"a\"] }, { unknown: \"refuse\" }).tag", run: () => schemaChecker({ requird: ["a"] }, { unknown: "refuse" }).tag },
      {
        code: "cachedSchemaChecker(schema) === cachedSchemaChecker(schema)",
        run: () => {
          const schema = { type: "string" };
          return cachedSchemaChecker(schema) === cachedSchemaChecker(schema);
        },
      },
    ],
  },
  {
    names: ["checkSchema(schema, value, options)", "UNTRUSTED_OPTIONS"],
    what: "The check of one value in one call, and the options for a schema or a value that a different person wrote.",
    examples: [
      { code: "checkSchema({ type: \"integer\" }, 4)", run: () => checkSchema({ type: "integer" }, 4) },
      { code: "checkSchema({ pattern: \"^(a+)+$\" }, \"a\", UNTRUSTED_OPTIONS).tag", run: () => checkSchema({ pattern: "^(a+)+$" }, "a", UNTRUSTED_OPTIONS).tag },
    ],
  },
  {
    names: ["schemaDecoder(checker)"],
    what: "A decoder of the entry /read from a checker. With anyOf, the error names each permitted value.",
    examples: [
      {
        code: "schemaDecoder(checker)(1) // anyOf: string, null",
        run: () => {
          const checker = schemaChecker({ anyOf: [{ type: "string" }, { type: "null" }] });
          return checker.tag === "ok" ? json(schemaDecoder(checker.value)(1)) : "a bad schema";
        },
      },
    ],
  },
  {
    names: ["SUPPORTED_KEYWORDS", "ANNOTATION_KEYWORDS", "UNSUPPORTED_KEYWORDS"],
    what: "The keywords that the checker applies, the keywords with no effect on a value, and the keywords that it does not support.",
    examples: [{ code: "ANNOTATION_KEYWORDS.includes(\"format\")", run: () => ANNOTATION_KEYWORDS.includes("format") }],
  },
  {
    names: ["pointerText(path)"],
    what: "An old name of formatPointer of the entry /read. Use formatPointer.",
    examples: [],
  },
];

const STRUCTURE: readonly ApiRow[] = [
  {
    names: ["TYPES"],
    what: "The types of the package as data: a domain, codecs, structures and maps for each type, each with the laws that it claims.",
    examples: [{ code: "TYPES.map((type) => type.name)", run: () => TYPES.map((type) => type.name).join(", ") }],
  },
  {
    names: ["optionalMonoid(semigroup)", "validationMonoid(monoid, error)", "NUMBER_MAX", "TEXT_JOIN", "OPTIONAL_NUMBER_MAX", "OPTIONAL_TEXT_JOIN", "TEXT_VALIDATION_JOIN"],
    what: "The monoid of a type from the join of its elements, and the monoids of numbers and texts.",
    examples: [
      { code: "OPTIONAL_NUMBER_MAX.op.apply(some(3), some(9))", run: () => OPTIONAL_NUMBER_MAX.op.apply(some(3), some(9)) },
      { code: "optionalMonoid(NUMBER_MAX).identity.value", run: () => optionalMonoid(NUMBER_MAX).identity.value },
      { code: "TEXT_VALIDATION_JOIN.refuted?.[0]?.note", run: () => TEXT_VALIDATION_JOIN.refuted?.[0]?.note },
    ],
  },
  {
    names: ["optionalMonad(element, functions, arrows)", "resultMonad(value, error, functions, arrows)", "validationFunctor(value, error, functions)", "OPTIONAL_NUMBER_MONAD", "NUMBER_RESULT_MONAD", "TEXT_VALIDATION_FUNCTOR"],
    what: "The monad of the optional and of the result, and the functor of the validation.",
    examples: [],
  },
  {
    names: ["optionalCodec(element)", "resultCodec(value, error)", "validationCodec(value, error)", "WHOLE_NUMBER_JSON", "TEXT_JSON", "OPTIONAL_NUMBER_JSON", "OPTIONAL_TEXT_JSON", "NUMBER_RESULT_JSON", "TEXT_VALIDATION_JSON"],
    what: "The way of a type to JSON and back. A decoder refuses each value that the encoder does not give.",
    examples: [
      { code: "OPTIONAL_NUMBER_JSON.encode.apply(none)", run: () => json(OPTIONAL_NUMBER_JSON.encode.apply(none)) },
      { code: "OPTIONAL_NUMBER_JSON.decode.apply({ tag: \"none\", more: 1 }).tag", run: () => OPTIONAL_NUMBER_JSON.decode.apply({ tag: "none", more: 1 }).tag },
    ],
  },
  {
    names: ["optionalsOf(element)", "resultsOf(value, error)", "validationsOf(value, error)", "WHOLE_NUMBERS", "TEXTS", "OPTIONAL_NUMBERS", "OPTIONAL_TEXTS", "NUMBER_RESULTS", "TEXT_VALIDATIONS"],
    what: "The domain of a type: its members, their equality, their text and a sampler.",
    examples: [{ code: "optionalsOf(WHOLE_NUMBERS).contains(some(1.5))", run: () => optionalsOf(WHOLE_NUMBERS).contains(some(1.5)) }],
  },
  {
    names: ["NUMBER_TO_OPTIONAL", "TEXT_TO_OPTIONAL"],
    what: "The maps of a number and of a text to its present value.",
    examples: [],
  },
];

/** The table of one entry of the package. */
export interface Entry {
  /** The key of the entry in the field `exports` of the package. */
  readonly path: string;
  /** The name that an import uses. */
  readonly specifier: string;
  readonly title: string;
  readonly rows: readonly ApiRow[];
}

/** The tables of the entries, in the order of the README. */
export const ENTRIES: readonly Entry[] = [
  { path: ".", specifier: "@mark1russell7/optional", title: "Optional, Result and Validation", rows: API },
  { path: "./read", specifier: "@mark1russell7/optional/read", title: "Typed reads of unknown values", rows: READ },
  { path: "./schema", specifier: "@mark1russell7/optional/schema", title: "Checks against a JSON Schema", rows: SCHEMA },
  { path: "./structure", specifier: "@mark1russell7/optional/structure", title: "The types and their laws as data", rows: STRUCTURE },
];
