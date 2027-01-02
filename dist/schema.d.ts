/**
 * The check of a value against a JSON Schema of draft 2020-12. `schemaChecker` reads a schema one time and gives a
 * checker. The checker gives a `Result`: the value, or its errors. A bad field has one error or more: one for each keyword
 * that refuses it. Each error has the path and the JSON Pointer of the field.
 *
 * The entry reads a schema as data. It makes no code from a text at run time, so it operates under a content security
 * policy with no `unsafe-eval`. This entry has no dependency, and the other entries do not change.
 */
import { type Result } from "./index.js";
import { type DecodeError, type Decoder, type Fields, type Path } from "./read.js";
/** A JSON Schema: a record of keywords, or a boolean. The schema `true` accepts each value, and `false` refuses each value. */
export type JsonSchema = boolean | Fields;
/**
 * The error of one bad field. It has the three fields of the `DecodeError` of the entry `/read`, and three more fields.
 * The error does not hold the value, but its path and its pointer hold the keys of the data. When the keys of a record are
 * secret, use only `schemaPointer` in a message.
 */
export interface SchemaError extends DecodeError {
    /** The JSON Pointer (RFC 6901) of the bad field in the value. An empty text is the root value. */
    readonly pointer: string;
    /**
     * The keyword that refuses the field, for example `type` or `required`. A schema `false` at the root gives `false`. A
     * check that stops at a limit gives the name of the limit: `maxDepth`, `maxSteps` or `maxErrors`. A value that JSON does
     * not have gives `values`, the name of the option that refuses it.
     */
    readonly keyword: string;
    /** The JSON Pointer of the keyword in the schema. It goes through each `$ref` on the way, for example `/properties/a/$ref/type`. */
    readonly schemaPointer: string;
}
/** A list of errors with one error or more. A check that refuses a value always has an error. */
export type SchemaErrors = readonly [SchemaError, ...SchemaError[]];
/** A problem of a schema: a keyword with a wrong value, a reference with no target, or a dialect that is not draft 2020-12. */
export interface SchemaProblem {
    /** The address of the document of the problem: a key of the option `schemas`, or an empty text for the schema of the call. */
    readonly document: string;
    /** The JSON Pointer of the keyword in its document. */
    readonly pointer: string;
    /** The keyword of the problem, or the name of the option. A value that is not a schema gives an empty text. */
    readonly keyword: string;
    /** The problem, in words. */
    readonly problem: string;
}
/** A list of problems with one problem or more. */
export type SchemaProblems = readonly [SchemaProblem, ...SchemaProblem[]];
/**
 * The reason that `checkSchema` gives no value. The tag `schema` is a fault of the schema: the function did not read the
 * value. The tag `value` is a value that the schema refuses.
 */
export type SchemaRefusal = {
    readonly tag: "schema";
    readonly problems: SchemaProblems;
} | {
    readonly tag: "value";
    readonly errors: SchemaErrors;
};
/**
 * The limits of a check. Each limit is a count of 1 or more, so one input always gives the same result. A check with no
 * limit in its options has no limit. The limit `Infinity` is no limit too.
 */
export interface SchemaLimits {
    /**
     * The most levels of schemas in schemas, in the schema and in a check. In a check, each step into a field or an item is
     * one level. Each step through a `$ref`, an `allOf` or another keyword that holds a schema is one level too.
     */
    readonly maxDepth: number;
    /**
     * The most steps of one check. One schema on one place of the value is one step. The checker also counts the compared
     * records and lists, and one step for 16 fields, names or characters that it reads. With the rule `linear` for
     * patterns, it counts the upper bound of the steps of each pattern in the same way.
     *
     * The read of a schema has the same limit. It counts 1000 steps for each new read of a record that is at more than one
     * address. Only a schema that a program made has such records, because JSON text has no shared records.
     */
    readonly maxSteps: number;
    /** The most errors of one check, and the most problems of one schema. A check with more errors gives one more error, which names the limit. */
    readonly maxErrors: number;
}
/**
 * The options for a schema or a value that a different person wrote. With them, each check ends in a short time.
 *
 * - `values` is `json`, so a check accepts only a value that JSON has.
 * - `patterns` is `linear`, so no regular expression needs a very long time.
 * - `maxDepth` is 1000. The stack of Node.js holds more levels, and 64 nested lists through a `$ref` need 127 levels.
 * - `maxSteps` is 10,000,000. A value of some million fields is below it, and a schema that doubles its work is not.
 * - `maxErrors` is 10,000. A person reads fewer errors, and the errors of a full list stay below some megabytes.
 *
 * To change one of them, spread this record: `{ ...UNTRUSTED_OPTIONS, maxSteps: 100_000 }`.
 */
export declare const UNTRUSTED_OPTIONS: SchemaLimits & {
    readonly values: "json";
    readonly patterns: "linear";
};
/**
 * The options of `schemaChecker` and `checkSchema`. With no options, a check has no limits, and each regular expression
 * runs. For a schema or a value that a different person wrote, use `UNTRUSTED_OPTIONS`.
 */
export interface SchemaOptions extends Partial<SchemaLimits> {
    /**
     * More schema documents, each at its address. A `$ref` of the schema can refer to them. The checker does not fetch a
     * document. An address is the base URI of its document, and an `$id` of the document adds a second address. The case
     * of the scheme and the host, and the segments `.` and `..`, do not count. An address has no fragment.
     */
    readonly schemas?: Readonly<Record<string, unknown>>;
    /**
     * The rule for the regular expressions of `pattern` and `patternProperties`.
     *
     * - `any`, the default, accepts each regular expression. Some of them need a very long time for a short text.
     * - `linear` accepts a regular expression only when its time cannot grow faster than the text. The rule reads the
     *   syntax when it reads the schema. A pattern that it refuses is a problem of the schema, with the reason.
     */
    readonly patterns?: "any" | "linear";
    /**
     * The rule for a value that JSON does not have, for example a `Date`, `NaN` or a field with the value `undefined`.
     *
     * - `any`, the default, applies the schema to each value as it is. Each object that is not a list is an `object`, also a
     *   `Date` and a `Map`. The keywords of a number accept `NaN`. `required` accepts a field with the value `undefined`.
     * - `json` refuses the value first. A number that is not finite gives one error with the keyword `values`. An
     *   object that is not a list or a plain object (`isPlainObject`) gives one too. The checker applies the schema only to
     *   a value with no such error. A value of `JSON.parse` has none. A value of `enum` or `const` that JSON does not have
     *   is a problem of the schema.
     */
    readonly values?: "any" | "json";
    /** The errors of a bad value: `all`, the default, or `first`. With `first`, the check stops at the first bad field. */
    readonly errors?: "all" | "first";
    /**
     * The rule for a word of a schema that is not a keyword of draft 2020-12, for example a misspelled `requird`.
     *
     * - `ignore`, the default, ignores it, as the specification tells.
     * - `refuse` makes it a problem of the schema. A keyword of `UNSUPPORTED_KEYWORDS` is a problem too, with its reason.
     */
    readonly unknown?: "ignore" | "refuse";
}
/**
 * A checker gives the value when the schema accepts it, or its errors: one for each keyword that refuses a field. The type
 * `T` is a statement of the caller: the checker does not prove that the schema describes `T`.
 */
export type SchemaChecker<T = unknown> = (value: unknown) => Result<T, SchemaErrors>;
/**
 * The keywords of draft 2020-12 that the checker applies. The checker also reads the schemas of `definitions`, the name
 * of `$defs` in older drafts. That word is not a keyword of draft 2020-12, so it is not in the list. The list is frozen.
 */
export declare const SUPPORTED_KEYWORDS: readonly string[];
/**
 * The keywords of draft 2020-12 that the checker reads as annotations. They refuse no value. Draft 2020-12 gives
 * `format` and the three content keywords no check by default. The list is frozen.
 */
export declare const ANNOTATION_KEYWORDS: readonly string[];
/** The keywords of draft 2020-12 that the checker does not support, each with the reason. The record is frozen. */
export declare const UNSUPPORTED_KEYWORDS: Readonly<Record<string, string>>;
/**
 * This function gives the JSON Pointer (RFC 6901) of a path, for example `/items/0/id`.
 *
 * @deprecated Use `formatPointer` of the entry `/read`. It is the same function.
 */
export declare function pointerText(path: Path): string;
/**
 * This function reads a schema of draft 2020-12 and gives its checker. A schema with a problem gives each problem, and
 * no checker. Do not change the schema after the call.
 *
 * The checker reads only the own fields of a record, so a key, for example `__proto__` or `constructor`, is a usual key. A
 * missing field has the error of `required` at its own path, and its found kind is `undefined`.
 *
 * The schema describes a value of JSON. For a value that a program made, set the option `values` to `json`. The check then
 * refuses a `Date`, `NaN` and each other value that JSON does not have. With no option, `type: "object"` accepts a `Date`.
 *
 * The checker does these operations in a different way from a usual library:
 *
 * - It makes no code from a text at run time. It reads the schema into a plan of data.
 * - `multipleOf` is exact on the decimal text of each number. Thus 0.3 is a multiple of 0.1.
 * - `minLength` and `maxLength` count Unicode code points.
 * - A `$ref` has its target in the schema or in the option `schemas`. The checker does not fetch a document.
 * - `format` and the content keywords are annotations: they refuse no value.
 *
 * With no options, a check has no limits. A schema can double its work at each reference, and a pattern can need a very
 * long time. For a schema or a value that a different person wrote, use `UNTRUSTED_OPTIONS`. A check that comes to a limit
 * stops, and refuses the value. Its last error has the name of the limit as its keyword, and the root as its path. A value
 * with too many levels for the stack of the program gives the error of `maxDepth`, also with no options.
 *
 * @param schema - The schema: a record of keywords or a boolean. A `$schema` names draft 2020-12, or is absent.
 * @param options - More schema documents for the references, the rule for patterns, the limits and the mode of the errors.
 */
export declare function schemaChecker<T = unknown>(schema: unknown, options?: SchemaOptions): Result<SchemaChecker<T>, SchemaProblems>;
/**
 * This function gives the result of `schemaChecker`, and keeps it for the next call with the same schema record and the same
 * record of options. Use it where a schema comes in at each call, for example in a component. Then no caller needs a cache.
 *
 * The same record is the same object, not an equal one. Keep the options in a constant, for example `UNTRUSTED_OPTIONS`: a
 * new record at each call reads the schema again. Do not change the schema or the options after the first use. The cache
 * does not keep a schema in memory that the program does not use.
 *
 * @param schema - The schema, as for `schemaChecker`. A schema that is not a record is read at each call.
 * @param options - The options, as for `schemaChecker`.
 */
export declare function cachedSchemaChecker<T = unknown>(schema: unknown, options?: SchemaOptions): Result<SchemaChecker<T>, SchemaProblems>;
/**
 * This function makes a decoder of the entry `/read` from a checker. The decoder gives one error of the checker as a
 * `DecodeError`. It stops at the first bad field, also with a checker that gives all errors. Thus the checker goes where a
 * decoder goes, for example in the shape of `decodeFields`.
 *
 * When no schema of `anyOf` or `oneOf` accepts the value, the error is from the schema that read the most of the value.
 * Schemas that refuse the same field join their expected values, for example `string or null`.
 *
 * @param checker - A checker of `schemaChecker`, or a function of a program that gives a list of errors. When that list is
 * empty, the decoder refuses the value with an error at its root.
 */
export declare function schemaDecoder<T>(checker: (value: unknown) => Result<T, readonly SchemaError[]>): Decoder<T>;
/**
 * This function checks one value against a schema of draft 2020-12, in one call. Its parameters and its result are data,
 * so a remote caller can use it. It reads the schema at each call: for many values, make one checker with
 * `schemaChecker`.
 *
 * For a schema or a value from a remote caller, use `UNTRUSTED_OPTIONS`.
 *
 * @param schema - The schema: a record of keywords or a boolean, as for `schemaChecker`.
 * @param value - The value to check. The result holds the same value, with no copy.
 * @param options - The same options as for `schemaChecker`. They are data too, but do not take them from a remote caller:
 *   the options select the limits and the rule for patterns.
 * @returns The value, or the reason of the refusal: each problem of the schema, or each error of the value.
 */
export declare function checkSchema(schema: unknown, value: unknown, options?: SchemaOptions): Result<unknown, SchemaRefusal>;
//# sourceMappingURL=schema.d.ts.map