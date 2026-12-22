/**
 * The check of a value against a JSON Schema of draft 2020-12. `schemaChecker` reads a schema one time and gives a
 * checker. The checker gives a `Result`: the value, or one error for each bad field, with its path and its JSON Pointer.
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
 * The error does not hold the value, so a message of the error does not show the data.
 */
export interface SchemaError extends DecodeError {
    /** The JSON Pointer (RFC 6901) of the bad field in the value. An empty text is the root value. */
    readonly pointer: string;
    /** The keyword that refuses the field, for example `type` or `required`. A schema `false` at the root gives `false`. */
    readonly keyword: string;
    /** The JSON Pointer of the keyword in the schema. It goes through each `$ref` on the way, for example `/properties/a/$ref/type`. */
    readonly schemaPointer: string;
}
/** A problem of a schema: a keyword with a wrong value, a reference with no target, or a dialect that is not draft 2020-12. */
export interface SchemaProblem {
    /** The address of the document of the problem: a key of the option `schemas`, or an empty text for the schema of the call. */
    readonly document: string;
    /** The JSON Pointer of the keyword in its document. */
    readonly pointer: string;
    /** The keyword of the problem. A value that is not a schema gives an empty text. */
    readonly keyword: string;
    /** The problem, in words. */
    readonly problem: string;
}
/**
 * The reason that `checkSchema` gives no value. The tag `schema` is a fault of the schema: the function did not read the
 * value. The tag `value` is a value that the schema refuses.
 */
export type SchemaRefusal = {
    readonly tag: "schema";
    readonly problems: readonly SchemaProblem[];
} | {
    readonly tag: "value";
    readonly errors: readonly SchemaError[];
};
/** The options of `schemaChecker` and `checkSchema`. */
export interface SchemaOptions {
    /**
     * More schema documents, each at its address. A `$ref` of the schema can refer to them. The checker does not fetch a
     * document. An address is the base URI of its document, and an `$id` of the document adds a second address.
     */
    readonly schemas?: Readonly<Record<string, unknown>>;
}
/**
 * A checker gives the value when the schema accepts it, or one error for each bad field. The type `T` is a statement of
 * the caller: the checker does not prove that the schema describes `T`.
 */
export type SchemaChecker<T = unknown> = (value: unknown) => Result<T, readonly SchemaError[]>;
/** The keywords of draft 2020-12 that the checker applies. */
export declare const SUPPORTED_KEYWORDS: readonly string[];
/**
 * The keywords of draft 2020-12 that the checker reads as annotations. They refuse no value. Draft 2020-12 gives
 * `format` and the three content keywords no check by default.
 */
export declare const ANNOTATION_KEYWORDS: readonly string[];
/** The keywords of draft 2020-12 that the checker does not support, each with the reason. */
export declare const UNSUPPORTED_KEYWORDS: Readonly<Record<string, string>>;
/**
 * This function gives the JSON Pointer (RFC 6901) of a path, for example `/items/0/id`. The root path gives an empty
 * text. A `~` of a key becomes `~0`, and a `/` becomes `~1`.
 */
export declare function pointerText(path: Path): string;
/**
 * This function reads a schema of draft 2020-12 and gives its checker. A schema with a problem gives each problem, and
 * no checker. Do not change the schema after the call.
 *
 * The checker reads only the own fields of a record, so a key, for example `__proto__` or `constructor`, is a usual key. A
 * missing field has the error of `required` at its own path, and its found kind is `undefined`. A value that JSON does
 * not have, for example `undefined` or `NaN`, has no type: each `type` refuses it.
 *
 * The checker does these operations in a different way from a usual library:
 *
 * - It makes no code from a text at run time. It reads the schema into a plan of data.
 * - `multipleOf` is exact on the decimal text of each number. Thus 0.3 is a multiple of 0.1.
 * - `minLength` and `maxLength` count Unicode code points.
 * - A `$ref` has its target in the schema or in the option `schemas`. The checker does not fetch a document.
 * - `format` and the content keywords are annotations: they refuse no value.
 *
 * @param schema - The schema: a record of keywords or a boolean. A `$schema` names draft 2020-12, or is absent.
 * @param options - More schema documents for the references.
 */
export declare function schemaChecker<T = unknown>(schema: unknown, options?: SchemaOptions): Result<SchemaChecker<T>, readonly SchemaProblem[]>;
/**
 * This function makes a decoder of the entry `/read` from a checker. The decoder gives the first error of the checker
 * as a `DecodeError`. Thus the checker goes where a decoder goes, for example in the shape of `decodeFields`.
 */
export declare function schemaDecoder<T>(checker: SchemaChecker<T>): Decoder<T>;
/**
 * This function checks one value against a schema of draft 2020-12, in one call. Its parameters and its result are data,
 * so a remote caller can use it. It reads the schema at each call: for many values, make one checker with
 * `schemaChecker`.
 *
 * @param schema - The schema: a record of keywords or a boolean, as for `schemaChecker`.
 * @param value - The value to check. The result holds the same value, with no copy.
 * @param options - The documents that a `$ref` refers to.
 * @returns The value, or the reason of the refusal: each problem of the schema, or each error of the value.
 */
export declare function checkSchema(schema: unknown, value: unknown, options?: SchemaOptions): Result<unknown, SchemaRefusal>;
//# sourceMappingURL=schema.d.ts.map