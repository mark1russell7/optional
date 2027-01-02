/**
 * The typed reads of unknown values, for example the value of a parsed JSON text. A reader gives a value of one type,
 * or `undefined` for a value of a different type. A decoder gives a `Result`: the value, or the path of the first bad
 * field. This entry has no dependency, and the root entry does not change.
 */
import { type Result } from "./index.js";
/** A record: an object that is not an array and not `null`, with values of an unknown type. */
export type Fields = Readonly<Record<string, unknown>>;
/** A reader gives a value of the type `T` from an unknown value, or `undefined` when the value has a different type. */
export type Reader<T> = (value: unknown) => T | undefined;
/** This function tells if a value is a record: an object that is not an array and not `null`. */
export declare function isRecord(value: unknown): value is Fields;
/**
 * This function tells if a value is a plain object: a record whose prototype is `Object.prototype` or `null`. An object
 * literal, a value of `JSON.parse` and `Object.create(null)` are plain objects. An array, a class instance, a `Date` and
 * a `Map` are not. An object of a different realm, for example of `node:vm`, has a different `Object.prototype`. Thus
 * it is not a plain object.
 */
export declare function isPlainObject(value: unknown): value is Fields;
/**
 * This function gives the value of an own field of a record. A value that is not a record gives `undefined`. A field
 * of the prototype, for example `constructor` or `__proto__`, also gives `undefined`.
 */
export declare function fieldOf(value: unknown, key: string): unknown;
/**
 * This function gives a text with no space at its two ends. A value that is not a string gives `undefined`. A string
 * of only spaces also gives `undefined`, because an empty text is an absent text in most records. `readString` gives a
 * text with no change, for example a password or an edited text.
 */
export declare function readText(value: unknown): string | undefined;
/** This function gives a string with no change, also an empty string. A value that is not a string gives `undefined`. */
export declare function readString(value: unknown): string | undefined;
/** This function gives a finite number. `NaN`, an infinity and a value that is not a number give `undefined`. */
export declare function readNumber(value: unknown): number | undefined;
/** This function gives a boolean. A value that is not a boolean gives `undefined`, also the text `"true"`. */
export declare function readBoolean(value: unknown): boolean | undefined;
/** This function gives a record. An array, `null` and a value that is not an object give `undefined`. */
export declare function readRecord(value: unknown): Fields | undefined;
/**
 * This function gives the time of an ISO 8601 text, in milliseconds since 1970-01-01T00:00:00Z. The text is a date, for
 * example `2026-11-18`, or a date and a time with a zone, for example `2026-11-18T10:30:00.5+01:00`.
 *
 * A date with no time is the start of that day in UTC. A time with no zone gives `undefined`, because a local time is
 * not one instant. A text that `Date.parse` reads, but that is not ISO 8601, gives `undefined`, for example
 * `Wed, 18 Nov 2026 10:30:00 GMT`. A day that its month does not have, for example `2026-02-30`, also gives `undefined`.
 *
 * A leap second has the second 60, and it comes only at the end of a month in UTC, for example `2016-12-31T23:59:60Z`. Its
 * time is the first instant of the next month, because the time of JavaScript has no leap seconds.
 */
export declare function readTime(value: unknown): number | undefined;
/**
 * This function gives the time of a date of HTTP or of mail, in milliseconds since 1970-01-01T00:00:00Z. It reads the
 * three forms of RFC 9110 and the date and time of RFC 5322, the date of RSS. Some examples:
 *
 * - `Wed, 18 Nov 2026 10:30:00 GMT`, the IMF-fixdate of RFC 9110
 * - `Wednesday, 18-Nov-26 10:30:00 GMT` and `Wed Nov 18 10:30:00 2026`, the obsolete forms of RFC 9110
 * - `18 Nov 2026 10:30 -0500 (EST)` and `Wed, 18 Nov 2026 10:30:00 Z`, the forms of RFC 5322 and RSS
 *
 * Upper case and lower case letters of the names give the same time. The name of the day is not compared with the date.
 * A year of two digits from 00 to 49 is from 2000 to 2049. A year of two digits from 50 to 99 is from 1950 to 1999. The
 * military zones other than `Z` give `undefined`, because RFC 822 gave them the wrong sign.
 *
 * An ISO 8601 text, a space at
 * an end and a day that its month does not have also give `undefined`. A leap second has the same rule as in `readTime`.
 *
 * RFC 9110 has a different rule for the year of two digits of its RFC 850 form, and that rule needs the present time.
 * `httpTimeReader` applies it.
 */
export declare function readHttpTime(value: unknown): number | undefined;
/** The options of `httpTimeReader`. */
export interface HttpTimeOptions {
    /** The present time, in milliseconds since 1970-01-01T00:00:00Z, for example `Date.now()`. */
    readonly now: number;
}
/**
 * This function makes a reader with the results of `readHttpTime`, but with the rule of RFC 9110 for the RFC 850 form. In
 * that form, a year of two digits is the latest year that is not more than 50 years after `now`. For example, with a
 * `now` in 2026, the year 70 is 2070, and the year 80 is 1980. A `now` that is not a time throws a `RangeError`.
 */
export declare function httpTimeReader({ now }: HttpTimeOptions): Reader<number>;
/**
 * This function gives the items of an array that the reader `item` reads. The reader drops each item of a different
 * type. A value that is not an array gives `undefined`. `decodeArray` refuses an array with a bad item.
 */
export declare function readArray<T>(value: unknown, item: Reader<T>): readonly T[] | undefined;
/** This function gives the text of an own field of a record (`readText`), or `undefined`. */
export declare function textOf(value: unknown, key: string): string | undefined;
/** This function gives the string of an own field of a record with no change (`readString`), or `undefined`. */
export declare function stringOf(value: unknown, key: string): string | undefined;
/** This function gives the finite number of an own field of a record (`readNumber`), or `undefined`. */
export declare function numberOf(value: unknown, key: string): number | undefined;
/** This function gives the boolean of an own field of a record (`readBoolean`), or `undefined`. */
export declare function booleanOf(value: unknown, key: string): boolean | undefined;
/** This function gives the time of the ISO 8601 text of an own field of a record (`readTime`), or `undefined`. */
export declare function timeOf(value: unknown, key: string): number | undefined;
/** This function gives the time of the HTTP or mail date of an own field of a record (`readHttpTime`), or `undefined`. */
export declare function httpTimeOf(value: unknown, key: string): number | undefined;
/** This function gives the record of an own field of a record (`readRecord`), or `undefined`. */
export declare function recordOf(value: unknown, key: string): Fields | undefined;
/** This function gives the items of the array of an own field of a record (`readArray`), or `undefined`. */
export declare function arrayOf<T>(value: unknown, key: string, item: Reader<T>): readonly T[] | undefined;
/** The path of a field: the key of each record and the index of each array, from the root to the field. */
export type Path = readonly (string | number)[];
/** The kind of a value: the result of `typeof`, with `null` and `array` as two more kinds. */
export type ValueKind = "undefined" | "null" | "array" | "object" | "string" | "number" | "boolean" | "bigint" | "symbol" | "function";
/** This function gives the kind of a value. */
export declare function kindOf(value: unknown): ValueKind;
/**
 * The error of a decoder: the path of the first bad field, the expected value and the kind of the found value. The
 * error does not hold the value. Its path holds the keys of the data, so a message with the path shows them. Keep the
 * path out of a message when the keys of a record are secret.
 */
export interface DecodeError {
    /** The path of the bad field. An empty path is the root value. */
    readonly path: Path;
    /** The expected value, for example `text` or `record`. */
    readonly expected: string;
    /** The kind of the found value. */
    readonly found: ValueKind;
}
/** A decoder gives a value of the type `T` from an unknown value, or the error of the first bad field. */
export type Decoder<T> = (value: unknown) => Result<T, DecodeError>;
/** The type of the value of a decoder. */
export type Decoded<D> = D extends Decoder<infer T> ? T : never;
/** The decoders of the fields of a record, one for each key. */
export type Shape = Readonly<Record<string, Decoder<unknown>>>;
/** A list of errors with one error or more. A check that refuses a value always has an error. */
export type DecodeErrors = readonly [DecodeError, ...DecodeError[]];
/** This function makes a decoder from a reader. A value that the reader does not read gives an error with the name `expected`. */
export declare function decoderOf<T>(reader: Reader<T>, expected: string): Decoder<T>;
/** This decoder gives a text with no space at its two ends (`readText`). It refuses a blank text. */
export declare const decodeText: Decoder<string>;
/** This decoder gives a string with no change (`readString`), also an empty string and the spaces at its two ends. */
export declare const decodeString: Decoder<string>;
/** This decoder gives a finite number (`readNumber`). */
export declare const decodeNumber: Decoder<number>;
/** The range of `decodeInteger`. With no field, each safe integer is in the range. */
export interface IntegerRange {
    /** The smallest number of the range. */
    readonly least?: number;
    /** The largest number of the range. */
    readonly most?: number;
}
/** The range of `decodeNumberIn`. Each side has one limit or no limit: the limit is in the range, or it is outside. */
export interface NumberRange extends IntegerRange {
    /** The limit below the range: each number of the range is more than `above`. */
    readonly above?: number;
    /** The limit above the range: each number of the range is less than `below`. */
    readonly below?: number;
}
/**
 * This function makes a decoder of an integer in a range, for example `decodeInteger({ least: 0 })` for a count. An
 * integer outside the range of `Number.isSafeInteger` gives an error, because such a number is not exact. The expected
 * name gives the range, for example `an integer from 1 to 9`. A range with no integer, and a limit that is not a safe
 * integer, throw a `RangeError` when the decoder is made. The limits `above` and `below` of `NumberRange` do too.
 */
export declare function decodeInteger(range?: IntegerRange): Decoder<number>;
/**
 * This function makes a decoder of a finite number in a range, for example `decodeNumberIn({ above: 0 })` for a price.
 * The expected name gives the range, for example `a number of 0 or more and less than 1`. A range
 * with no number throws a `RangeError` when the decoder is made. A limit that is not a finite number does too, and so do two
 * limits for one side.
 */
export declare function decodeNumberIn(range: NumberRange): Decoder<number>;
/** This decoder gives a boolean (`readBoolean`). */
export declare const decodeBoolean: Decoder<boolean>;
/** This decoder gives the time of an ISO 8601 text (`readTime`). */
export declare const decodeTime: Decoder<number>;
/** This decoder gives the time of a date of HTTP or of mail (`readHttpTime`). */
export declare const decodeHttpTime: Decoder<number>;
/** This decoder gives a record (`readRecord`). It does not examine the fields. */
export declare const decodeRecord: Decoder<Fields>;
/**
 * This function makes a decoder of a text that is one of `values`, for example the ids of a table. The comparison is
 * exact: it does not trim the text and it does not change the case. Another value gives an error with the name `expected`.
 */
export declare function decodeOneOf<const T extends string>(values: readonly T[], expected: string): Decoder<T>;
/** This function makes a decoder that gives `undefined` for an absent value: `undefined` or `null`. Other values go to `decoder`. */
export declare function decodeOptional<T>(decoder: Decoder<T>): Decoder<T | undefined>;
/** This function makes a decoder that also gives `null` for `null`. Each other value goes to `decoder`, also `undefined`. */
export declare function decodeNullable<T>(decoder: Decoder<T>): Decoder<T | null>;
/** This function makes a decoder of an array. Each item goes to `item`. The first bad item gives the error, with its index in the path. */
export declare function decodeArray<T>(item: Decoder<T>): Decoder<readonly T[]>;
/** The options of `decodeFields`. */
export interface FieldsOptions {
    /**
     * The action for an own field that `shape` does not name. With `"ignore"`, the default, the decoder drops the field.
     * With `"refuse"`, the field gives an error, so a misspelled key of a file does not go unseen.
     */
    readonly unknown?: "ignore" | "refuse";
}
/** The value that the decoders of a shape give: a record with the decoded value of each key. */
export type DecodedFields<S extends Shape> = {
    readonly [K in keyof S]: Decoded<S[K]>;
};
/**
 * This function makes a decoder of a record. Each key of `shape` reads its own field with its decoder, in the order of
 * the keys of `shape`. The first bad field gives the error, with its key in the path. The decoder ignores the other
 * fields. With the option `unknown: "refuse"`, the first other own field gives an error after the fields of `shape`.
 * The expected value of that error names the keys of `shape`.
 *
 * The record has each key of `shape`. Thus a decoder that gives `undefined` for an absent field makes a key with the
 * value `undefined`. `decodePresentFields` leaves such a key out. `checkFields` gives the error of each bad field.
 */
export declare function decodeFields<S extends Shape>(shape: S, options?: FieldsOptions): Decoder<DecodedFields<S>>;
/**
 * The type of a record with no field that is `undefined`. A field of `T` that can be `undefined` becomes an optional key
 * with no `undefined`, as the setting `exactOptionalPropertyTypes` of TypeScript needs it.
 */
export type Present<T> = {
    readonly [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
    readonly [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};
/**
 * This function gives a copy of a record with no field that has the value `undefined`. Each other field stays, also a
 * field with the value `null`. It reads the own fields with a text as their key.
 */
export declare function present<T extends object>(fields: T): Present<T>;
/**
 * This function makes a decoder of a record, as `decodeFields` does, and leaves out each field that its decoder gives as
 * `undefined`. With `decodeAbsentOr` or `decodeOptional`, an absent field thus has no key in the record, and an
 * optional key in the type. The record of a JSON value is then a JSON value too.
 *
 * For the errors of all fields, use `mapResult(check(value), present)` with a check of `checkFields`.
 */
export declare function decodePresentFields<S extends Shape>(shape: S, options?: FieldsOptions): Decoder<Present<DecodedFields<S>>>;
/**
 * This function makes a check of a record that gives one error for each bad field. Use it for a form or for a file that
 * a person corrects. The errors are in the order of the keys of `shape`. With the option `unknown: "refuse"`, each
 * other own field gives an error after them. A field with more than one fault gives the first error of its decoder.
 *
 * The check accepts the same values as `decodeFields` and gives the same record. Its first error is the error of
 * `decodeFields`.
 */
export declare function checkFields<S extends Shape>(shape: S, options?: FieldsOptions): (value: unknown) => Result<DecodedFields<S>, DecodeErrors>;
/** This function gives the text of a path for a message, for example `$.items[0].id`. A key that is not a name goes in brackets. */
export declare function pathText(path: Path): string;
/**
 * This function gives the steps of a JSON Pointer (RFC 6901): the reference tokens with the escapes undone. The escape
 * `~1` is a `/` and the escape `~0` is a `~`. The empty pointer gives no step: it names the whole document.
 *
 * A text that is not a pointer gives `undefined`. Three cases exist. The text does not start with `/`. A `~` has no `0`
 * or `1` after it. The value is not a string. For example, `/a~1b/m~0n` gives `["a/b", "m~n"]`.
 */
export declare function parsePointer(pointer: unknown): readonly string[] | undefined;
/**
 * This function gives the JSON Pointer of a path (RFC 6901). It escapes `~` as `~0` and `/` as `~1` in each key, and it
 * writes an index as its digits. An empty path gives the empty pointer. `parsePointer` reads the text back to the keys.
 */
export declare function formatPointer(path: Path): string;
/**
 * This function reads one step of a JSON Pointer from a value. A record gives its own field with that key. An array gives
 * the item at an index of decimal digits with no leading zero, for example `0` or `12`. The step `-` names the end of an
 * array, so it gives `undefined`. A missing key or index, a field of the prototype and a value that is not a record or
 * an array also give `undefined`.
 */
export declare function readStep(value: unknown, step: string): unknown;
/**
 * This function reads the value that a JSON Pointer (RFC 6901) names in a document, for example a parsed JSON text. The
 * empty pointer gives the document. A missing value gives `undefined`, and so does a text that is not a pointer
 * (`parsePointer`). A value of `null` in the document gives `null`. This function does not read a field of the prototype, for
 * example `/__proto__` or `/constructor`.
 *
 * For a value of JSON, this function does not throw. A getter of a program that throws, and a revoked `Proxy`, throw
 * through it.
 */
export declare function readPointer(document: unknown, pointer: unknown): unknown;
/**
 * This function makes the error of a bad field: its path, the expected value and the kind of the found value. The
 * error does not hold the value. A decoder that examines a rule between fields gives its error with this function.
 */
export declare function decodeError(path: Path, expected: string, value: unknown): DecodeError;
/**
 * This function makes a decoder of a text that agrees with `pattern`. The pattern has the form of the keyword
 * `pattern` of JSON Schema: a regular expression of ECMA-262 with the flag `u`. A pattern that only the mode with no flag
 * reads, for example `\-`, gets that mode, as in the entry `/schema`. As in JSON Schema, the pattern is not anchored: use
 * `^` and `$` to examine the full text. The decoder does not change the text. A bad pattern throws a `SyntaxError` when
 * the decoder is made, not when it decodes.
 */
export declare function decodePattern(pattern: string, expected: string): Decoder<string>;
/**
 * This function makes a decoder of a field that can be absent. Only `undefined` is absent and gives `undefined`. The
 * value `null` goes to `decoder`, which can refuse it. Thus an absent field has one form. `decodeOptional` also reads
 * `null` as absent.
 */
export declare function decodeAbsentOr<T>(decoder: Decoder<T>): Decoder<T | undefined>;
/**
 * This function makes a decoder of a list with one item or more, and no two items with the same key. Each item goes to
 * `item`, and `keyOf` gives the key of a decoded item. An empty list gives an error with the name `expected`. The
 * second item with a key gives an error with its index in the path.
 */
export declare function decodeUniqueList<T>(item: Decoder<T>, expected: string, keyOf: (item: T) => string | number): Decoder<readonly T[]>;
/** A value of JSON: `null`, a boolean, a finite number, a text, a list or a record of such values. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};
/** The options of `jsonDecoder`. */
export interface JsonOptions {
    /**
     * The most levels of lists and records. The default is `DEFAULT_JSON_DEPTH`. A deeper value gives an error at the
     * first list or record below the limit. The limit also stops a value with a cycle. It is an integer of 0 or more, or `Infinity`.
     */
    readonly maxDepth?: number;
}
/** The default limit of the levels of lists and records of `jsonDecoder`: 64. */
export declare const DEFAULT_JSON_DEPTH: number;
/**
 * This function makes a decoder of a JSON value. The decoder gives the value as it is, or the path of its first node
 * that `JSON.stringify` does not write back as the same value:
 *
 * - a number that is not finite, a text or a key with a lone surrogate
 * - `undefined`, a function, a symbol, a `bigint`, a hole of a list, and an object that is not a list or a plain object
 * - a list or a record below `maxDepth` levels of lists and records
 *
 * The decoder reads only the indexes of a list and the own enumerable keys of a record that are texts. It does not copy
 * the value. Two accepted values lose a part in `JSON.stringify`: it writes `-0` as `0`, and it writes a list with no
 * field of another name.
 *
 * A `maxDepth` that is not an integer of 0 or more, and not `Infinity`, throws a `RangeError` when the decoder is made.
 * With `Infinity`, the stack of the program is the limit. A deeper value, and a value with a cycle, give an error at the root.
 */
export declare function jsonDecoder(options?: JsonOptions): Decoder<JsonValue>;
/** This decoder gives a JSON value of `DEFAULT_JSON_DEPTH` levels or less (`jsonDecoder`). */
export declare const decodeJson: Decoder<JsonValue>;
/**
 * The keys that code which writes a record by name must not use. A write of `__proto__` changes the prototype of a
 * record. Each record gets `constructor` from its prototype, and each function has a `prototype`.
 */
export declare const UNSAFE_KEYS: readonly string[];
/** This function tells if a value is one of `UNSAFE_KEYS`. A value that is not a text gives `false`. */
export declare function isUnsafeKey(value: unknown): boolean;
//# sourceMappingURL=read.d.ts.map