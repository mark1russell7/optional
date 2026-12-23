/**
 * The typed reads of unknown values, for example the value of a parsed JSON text. A reader gives a value of one type,
 * or `undefined` for a value of a different type. A decoder gives a `Result`: the value, or the path of the first bad
 * field. This entry has no dependency, and the root entry does not change.
 */

import { err, ok, type Result } from "./index.js";

/** A record: an object that is not an array and not `null`, with values of an unknown type. */
export type Fields = Readonly<Record<string, unknown>>;

/** A reader gives a value of the type `T` from an unknown value, or `undefined` when the value has a different type. */
export type Reader<T> = (value: unknown) => T | undefined;

/** This function tells if a value is a record: an object that is not an array and not `null`. */
export function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * This function tells if a value is a plain object: a record whose prototype is `Object.prototype` or `null`. An object
 * literal, a value of `JSON.parse` and `Object.create(null)` are plain objects. An array, a class instance, a `Date` and
 * a `Map` are not. An object of a different realm, for example of `node:vm`, has a different `Object.prototype`. Thus
 * it is not a plain object.
 */
export function isPlainObject(value: unknown): value is Fields {
  if (!isRecord(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * This function gives the value of an own field of a record. A value that is not a record gives `undefined`. A field
 * of the prototype, for example `constructor` or `__proto__`, also gives `undefined`.
 */
export function fieldOf(value: unknown, key: string): unknown {
  return isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

/**
 * This function gives a text with no space at its two ends. A value that is not a string gives `undefined`. A string
 * of only spaces also gives `undefined`, because an empty text is an absent text in most records.
 */
export function readText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text === "" ? undefined : text;
}

/** This function gives a finite number. `NaN`, an infinity and a value that is not a number give `undefined`. */
export function readNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** This function gives a boolean. A value that is not a boolean gives `undefined`, also the text `"true"`. */
export function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/** This function gives a record. An array, `null` and a value that is not an object give `undefined`. */
export function readRecord(value: unknown): Fields | undefined {
  return isRecord(value) ? value : undefined;
}

// A date, or a date and a time with a zone, in the extended format of ISO 8601. The fraction of a second is optional.
const ISO_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?(Z|[+-]\d{2}(?::\d{2})?))?$/;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysIn(year: number, month: number): number {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return month === 2 && leap ? 29 : (DAYS[month - 1] ?? 0);
}

/**
 * This function gives the time of an ISO 8601 text, in milliseconds since 1970-01-01T00:00:00Z. The text is a date, for
 * example `2026-11-18`, or a date and a time with a zone, for example `2026-11-18T10:30:00.5+01:00`.
 *
 * A date with no time is the start of that day in UTC. A time with no zone gives `undefined`, because a local time is
 * not one instant. A text that `Date.parse` reads, but that is not ISO 8601, gives `undefined`, for example
 * `Wed, 18 Nov 2026 10:30:00 GMT`. A day that its month does not have, for example `2026-02-30`, also gives `undefined`.
 */
export function readTime(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = ISO_TIME.exec(value);
  if (match === null) return undefined;
  const [, y, mo, d, h = "00", mi = "00", s = "00", fraction = "", zone = "Z"] = match;
  let offset = 0;
  if (zone !== "Z") {
    const zoneHours = Number(zone.slice(1, 3));
    const zoneMinutes = zone.length > 3 ? Number(zone.slice(4, 6)) : 0;
    if (zoneHours > 23 || zoneMinutes > 59) return undefined;
    offset = (zone.startsWith("-") ? -1 : 1) * (zoneHours * 60 + zoneMinutes);
  }
  return instantOf(Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s), Number(fraction.padEnd(3, "0").slice(0, 3)), offset);
}

// This function gives the instant of a time of the calendar at the offset `offset`, in minutes east of UTC. A field out
// of its range, for example the day 31 of a month of 30 days, gives `undefined`.
function instantOf(year: number, month: number, day: number, hour: number, minute: number, second: number, milliseconds: number, offset: number): number | undefined {
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month) || hour > 23 || minute > 59 || second > 59) return undefined;
  // `Date.UTC` adds 1900 to a year below 100, so the year goes in with `setUTCFullYear`.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, milliseconds);
  return date.getTime() - offset * 60_000;
}

// The three-letter names of the months and of the days. The names of the days start at Monday.
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS_OF_WEEK = "mon|tue|wed|thu|fri|sat|sun";
const MONTH_NAMES = MONTHS.join("|");

// The zones of RFC 5322 with a name, in minutes east of UTC. `UTC` and the military zone `Z` are also UTC.
const NAMED_ZONES: Readonly<Record<string, number>> = { ut: 0, utc: 0, gmt: 0, z: 0, est: -300, edt: -240, cst: -360, cdt: -300, mst: -420, mdt: -360, pst: -480, pdt: -420 };

// The date and time of RFC 5322. The IMF-fixdate of RFC 9110 is one of its forms. A comment can follow the zone.
const MAIL_TIME = new RegExp(String.raw`^(?:(?:${DAYS_OF_WEEK})\s*,\s*)?(\d{1,2})\s+(${MONTH_NAMES})\s+(\d{2,4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s+([+-]\d{4}|[a-z]{1,3})(?:\s*\([^()]*\))?$`, "i");
// The obsolete date of RFC 850, with the full name of the day and a year of two digits. The zone is always GMT.
const RFC_850_TIME = new RegExp(String.raw`^(?:mon|tues|wednes|thurs|fri|satur|sun)day, (\d{2})-(${MONTH_NAMES})-(\d{2}) (\d{2}):(\d{2}):(\d{2}) GMT$`, "i");
// The date of the C function asctime. The day has a space before one digit, and the zone is always GMT.
const ASCTIME = new RegExp(String.raw`^(?:${DAYS_OF_WEEK}) (${MONTH_NAMES}) ( \d|\d{2}) (\d{2}):(\d{2}):(\d{2}) (\d{4})$`, "i");

// This function gives the year of a year of two or three digits, by the rule of RFC 5322: 00 to 49 are 2000 to 2049.
function fullYear(text: string): number {
  const year = Number(text);
  if (text.length === 4) return year;
  return text.length === 2 && year < 50 ? 2000 + year : 1900 + year;
}

const monthOf = (name: string): number => MONTHS.indexOf(name.toLowerCase()) + 1;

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
 * military zones other than `Z` give `undefined`, because RFC 822 gave them the wrong sign. An ISO 8601 text, a space at
 * an end and a day that its month does not have also give `undefined`.
 */
export function readHttpTime(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const mail = MAIL_TIME.exec(value);
  if (mail !== null) {
    const [, day = "", month = "", year = "", hour = "", minute = "", second = "00", zone = ""] = mail;
    const offset = zoneOffset(zone);
    return offset === undefined ? undefined : instantOf(fullYear(year), monthOf(month), Number(day), Number(hour), Number(minute), Number(second), 0, offset);
  }
  const old = RFC_850_TIME.exec(value);
  if (old !== null) {
    const [, day = "", month = "", year = "", hour = "", minute = "", second = ""] = old;
    return instantOf(fullYear(year), monthOf(month), Number(day), Number(hour), Number(minute), Number(second), 0, 0);
  }
  const asctime = ASCTIME.exec(value);
  if (asctime === null) return undefined;
  const [, month = "", day = "", hour = "", minute = "", second = "", year = ""] = asctime;
  return instantOf(Number(year), monthOf(month), Number(day.trim()), Number(hour), Number(minute), Number(second), 0, 0);
}

// This function gives the offset of a zone of RFC 5322, in minutes east of UTC, or `undefined` for an unknown zone.
function zoneOffset(zone: string): number | undefined {
  if (zone.startsWith("+") || zone.startsWith("-")) {
    const hours = Number(zone.slice(1, 3));
    const minutes = Number(zone.slice(3, 5));
    if (hours > 23 || minutes > 59) return undefined;
    return (zone.startsWith("-") ? -1 : 1) * (hours * 60 + minutes);
  }
  const name = zone.toLowerCase();
  return Object.hasOwn(NAMED_ZONES, name) ? NAMED_ZONES[name] : undefined;
}

/**
 * This function gives the items of an array that the reader `item` reads. The reader drops each item of a different
 * type. A value that is not an array gives `undefined`. `decodeArray` refuses an array with a bad item.
 */
export function readArray<T>(value: unknown, item: Reader<T>): readonly T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: T[] = [];
  for (const entry of value) {
    const read = item(entry);
    if (read !== undefined) items.push(read);
  }
  return items;
}

/** This function gives the text of an own field of a record (`readText`), or `undefined`. */
export function textOf(value: unknown, key: string): string | undefined {
  return readText(fieldOf(value, key));
}

/** This function gives the finite number of an own field of a record (`readNumber`), or `undefined`. */
export function numberOf(value: unknown, key: string): number | undefined {
  return readNumber(fieldOf(value, key));
}

/** This function gives the boolean of an own field of a record (`readBoolean`), or `undefined`. */
export function booleanOf(value: unknown, key: string): boolean | undefined {
  return readBoolean(fieldOf(value, key));
}

/** This function gives the time of the ISO 8601 text of an own field of a record (`readTime`), or `undefined`. */
export function timeOf(value: unknown, key: string): number | undefined {
  return readTime(fieldOf(value, key));
}

/** This function gives the time of the HTTP or mail date of an own field of a record (`readHttpTime`), or `undefined`. */
export function httpTimeOf(value: unknown, key: string): number | undefined {
  return readHttpTime(fieldOf(value, key));
}

/** This function gives the record of an own field of a record (`readRecord`), or `undefined`. */
export function recordOf(value: unknown, key: string): Fields | undefined {
  return readRecord(fieldOf(value, key));
}

/** This function gives the items of the array of an own field of a record (`readArray`), or `undefined`. */
export function arrayOf<T>(value: unknown, key: string, item: Reader<T>): readonly T[] | undefined {
  return readArray(fieldOf(value, key), item);
}

/** The path of a field: the key of each record and the index of each array, from the root to the field. */
export type Path = readonly (string | number)[];

/** The kind of a value: the result of `typeof`, with `null` and `array` as two more kinds. */
export type ValueKind = "undefined" | "null" | "array" | "object" | "string" | "number" | "boolean" | "bigint" | "symbol" | "function";

/** This function gives the kind of a value. */
export function kindOf(value: unknown): ValueKind {
  if (value === null) return "null";
  return Array.isArray(value) ? "array" : typeof value;
}

/**
 * The error of a decoder: the path of the first bad field, the expected value and the kind of the found value. The
 * error does not hold the value, so a message of the error does not show the data.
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

/** This function makes a decoder from a reader. A value that the reader does not read gives an error with the name `expected`. */
export function decoderOf<T>(reader: Reader<T>, expected: string): Decoder<T> {
  return (value) => {
    const read = reader(value);
    return read === undefined ? err({ path: [], expected, found: kindOf(value) }) : ok(read);
  };
}

/** This decoder gives a text with no space at its two ends (`readText`). */
export const decodeText: Decoder<string> = decoderOf(readText, "text");

/** This decoder gives a finite number (`readNumber`). */
export const decodeNumber: Decoder<number> = decoderOf(readNumber, "number");

/** This decoder gives a boolean (`readBoolean`). */
export const decodeBoolean: Decoder<boolean> = decoderOf(readBoolean, "boolean");

/** This decoder gives the time of an ISO 8601 text (`readTime`). */
export const decodeTime: Decoder<number> = decoderOf(readTime, "time");

/** This decoder gives the time of a date of HTTP or of mail (`readHttpTime`). */
export const decodeHttpTime: Decoder<number> = decoderOf(readHttpTime, "HTTP time");

/** This decoder gives a record (`readRecord`). It does not examine the fields. */
export const decodeRecord: Decoder<Fields> = decoderOf(readRecord, "record");

/**
 * This function makes a decoder of a text that is one of `values`, for example the ids of a table. The comparison is
 * exact: it does not trim the text and it does not change the case. Another value gives an error with the name `expected`.
 */
export function decodeOneOf<const T extends string>(values: readonly T[], expected: string): Decoder<T> {
  const known: ReadonlySet<string> = new Set(values);
  return (value) => (typeof value === "string" && known.has(value) ? ok(value as T) : err({ path: [], expected, found: kindOf(value) }));
}

/** This function makes a decoder that gives `undefined` for an absent value: `undefined` or `null`. Other values go to `decoder`. */
export function decodeOptional<T>(decoder: Decoder<T>): Decoder<T | undefined> {
  return (value) => (value === undefined || value === null ? ok(undefined) : decoder(value));
}

const below = (key: string | number, error: DecodeError): DecodeError => ({ ...error, path: [key, ...error.path] });

/** This function makes a decoder of an array. Each item goes to `item`. The first bad item gives the error, with its index in the path. */
export function decodeArray<T>(item: Decoder<T>): Decoder<readonly T[]> {
  return (value) => {
    if (!Array.isArray(value)) return err({ path: [], expected: "array", found: kindOf(value) });
    const items: T[] = [];
    for (let index = 0; index < value.length; index++) {
      const result = item(value[index]);
      if (result.tag === "err") return err(below(index, result.error));
      items.push(result.value);
    }
    return ok(items);
  };
}

/** The options of `decodeFields`. */
export interface FieldsOptions {
  /**
   * The action for an own field that `shape` does not name. With `"ignore"`, the default, the decoder drops the field.
   * With `"refuse"`, the field gives an error, so a misspelled key of a file does not go unseen.
   */
  readonly unknown?: "ignore" | "refuse";
}

/** The value that the decoders of a shape give: a record with the decoded value of each key. */
export type DecodedFields<S extends Shape> = { readonly [K in keyof S]: Decoded<S[K]> };

// This function makes the one reader of `decodeFields` and `checkFields`. It stops when it has `most` errors.
function fieldsReader<S extends Shape>(shape: S, options: FieldsOptions, most: number): (value: unknown) => Result<DecodedFields<S>, readonly DecodeError[]> {
  const entries = Object.entries(shape);
  const keys = new Set(Object.keys(shape));
  const refuse = options.unknown === "refuse";
  const expected = keys.size === 0 ? "no field" : `one of the fields ${[...keys].join(", ")}`;
  return (value) => {
    if (!isRecord(value)) return err([{ path: [], expected: "record", found: kindOf(value) }]);
    const fields: [string, unknown][] = [];
    const errors: DecodeError[] = [];
    for (const [key, decoder] of entries) {
      const result = decoder(fieldOf(value, key));
      if (result.tag === "ok") fields.push([key, result.value]);
      else if (errors.push(below(key, result.error)) >= most) return err(errors);
    }
    if (refuse) {
      for (const key of Object.keys(value)) {
        if (!keys.has(key) && errors.push({ path: [key], expected, found: kindOf(fieldOf(value, key)) }) >= most) return err(errors);
      }
    }
    // `Object.fromEntries` makes an own field also for the key `__proto__`.
    return errors.length > 0 ? err(errors) : ok(Object.fromEntries(fields) as DecodedFields<S>);
  };
}

/**
 * This function makes a decoder of a record. Each key of `shape` reads its own field with its decoder, in the order of
 * the keys of `shape`. The first bad field gives the error, with its key in the path. The decoder ignores the other
 * fields. With the option `unknown: "refuse"`, the first other own field gives an error after the fields of `shape`.
 * The expected value of that error names the keys of `shape`.
 *
 * `checkFields` gives the error of each bad field.
 */
export function decodeFields<S extends Shape>(shape: S, options: FieldsOptions = {}): Decoder<DecodedFields<S>> {
  const read = fieldsReader(shape, options, 1);
  return (value) => {
    const result = read(value);
    return result.tag === "ok" ? result : err(result.error[0] as DecodeError);
  };
}

/**
 * This function makes a check of a record that gives one error for each bad field. Use it for a form or for a file that
 * a person corrects. The errors are in the order of the keys of `shape`. With the option `unknown: "refuse"`, each
 * other own field gives an error after them. A field with more than one fault gives the first error of its decoder.
 *
 * The check accepts the same values as `decodeFields` and gives the same record. Its first error is the error of
 * `decodeFields`.
 */
export function checkFields<S extends Shape>(shape: S, options: FieldsOptions = {}): (value: unknown) => Result<DecodedFields<S>, readonly DecodeError[]> {
  return fieldsReader(shape, options, Infinity);
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** This function gives the text of a path for a message, for example `$.items[0].id`. A key that is not a name goes in brackets. */
export function pathText(path: Path): string {
  return path.reduce<string>((text, part) => {
    if (typeof part === "number") return `${text}[${part}]`;
    return IDENTIFIER.test(part) ? `${text}.${part}` : `${text}[${JSON.stringify(part)}]`;
  }, "$");
}

const ARRAY_INDEX = /^(?:0|[1-9]\d*)$/;

/**
 * This function gives the steps of a JSON Pointer (RFC 6901): the reference tokens with the escapes undone. The escape
 * `~1` is a `/` and the escape `~0` is a `~`. The empty pointer gives no step: it names the whole document.
 *
 * A text that is not a pointer gives `undefined`. Three cases exist. The text does not start with `/`. A `~` has no `0`
 * or `1` after it. The value is not a string. For example, `/a~1b/m~0n` gives `["a/b", "m~n"]`.
 */
export function parsePointer(pointer: unknown): readonly string[] | undefined {
  if (typeof pointer !== "string") return undefined;
  if (pointer === "") return [];
  if (!pointer.startsWith("/") || /~(?![01])/.test(pointer)) return undefined;
  // One pass decodes both escapes, so the text `~01` gives `~1` and not `/`.
  return pointer.slice(1).split("/").map((step) => step.replace(/~([01])/g, (_, code: string) => (code === "0" ? "~" : "/")));
}

/**
 * This function gives the JSON Pointer of a path (RFC 6901). It escapes `~` as `~0` and `/` as `~1` in each key, and it
 * writes an index as its digits. An empty path gives the empty pointer. `parsePointer` reads the text back to the keys.
 */
export function formatPointer(path: Path): string {
  return path.map((step) => `/${String(step).replace(/[~/]/g, (character) => (character === "~" ? "~0" : "~1"))}`).join("");
}

/**
 * This function reads one step of a JSON Pointer from a value. A record gives its own field with that key. An array gives
 * the item at an index of decimal digits with no leading zero, for example `0` or `12`. The step `-` names the end of an
 * array, so it gives `undefined`. A missing key or index, a field of the prototype and a value that is not a record or
 * an array also give `undefined`.
 */
export function readStep(value: unknown, step: string): unknown {
  if (Array.isArray(value)) return ARRAY_INDEX.test(step) ? (value as readonly unknown[])[Number(step)] : undefined;
  return fieldOf(value, step);
}

/**
 * This function reads the value that a JSON Pointer (RFC 6901) names in a document, for example a parsed JSON text. The
 * empty pointer gives the document. A missing value gives `undefined`, and so does a text that is not a pointer
 * (`parsePointer`). A value of `null` in the document gives `null`. This function does not throw, and it does not read a
 * field of the prototype, for example `/__proto__` or `/constructor`.
 */
export function readPointer(document: unknown, pointer: unknown): unknown {
  const steps = parsePointer(pointer);
  if (steps === undefined) return undefined;
  let value = document;
  for (const step of steps) {
    value = readStep(value, step);
    if (value === undefined) return undefined;
  }
  return value;
}

/**
 * This function makes the error of a bad field: its path, the expected value and the kind of the found value. The
 * error does not hold the value. A decoder that examines a rule between fields gives its error with this function.
 */
export function decodeError(path: Path, expected: string, value: unknown): DecodeError {
  return { path, expected, found: kindOf(value) };
}

/**
 * This function makes a decoder of a text that agrees with `pattern`. The pattern has the form of the keyword
 * `pattern` of JSON Schema: a regular expression of ECMA-262 with the flag `u`. As in JSON Schema, the pattern is not
 * anchored: use `^` and `$` to examine the full text. The decoder does not change the text. A bad pattern throws a
 * `SyntaxError` when the decoder is made, not when it decodes.
 */
export function decodePattern(pattern: string, expected: string): Decoder<string> {
  const test = new RegExp(pattern, "u");
  return (value) => (typeof value === "string" && test.test(value) ? ok(value) : err(decodeError([], expected, value)));
}

/**
 * This function makes a decoder of a field that can be absent. Only `undefined` is absent and gives `undefined`. The
 * value `null` goes to `decoder`, which can refuse it. Thus an absent field has one form. `decodeOptional` also reads
 * `null` as absent.
 */
export function decodeAbsentOr<T>(decoder: Decoder<T>): Decoder<T | undefined> {
  return (value) => (value === undefined ? ok(undefined) : decoder(value));
}

/**
 * This function makes a decoder of a list with one item or more, and no two items with the same key. Each item goes to
 * `item`, and `keyOf` gives the key of a decoded item. An empty list gives an error with the name `expected`. The
 * second item with a key gives an error with its index in the path.
 */
export function decodeUniqueList<T>(item: Decoder<T>, expected: string, keyOf: (item: T) => string | number): Decoder<readonly T[]> {
  const list = decodeArray(item);
  return (value) => {
    const items = list(value);
    if (items.tag === "err") return items;
    if (items.value.length === 0) return err(decodeError([], expected, value));
    const seen = new Set<string | number>();
    for (const [index, entry] of items.value.entries()) {
      const key = keyOf(entry);
      if (seen.has(key)) return err(decodeError([index], "an item that the list has one time", entry));
      seen.add(key);
    }
    return items;
  };
}

/** A value of JSON: `null`, a boolean, a finite number, a text, a list or a record of such values. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** The options of `jsonDecoder`. */
export interface JsonOptions {
  /**
   * The most levels of lists and records. The default is `DEFAULT_JSON_DEPTH`. A deeper value gives an error at the
   * first list or record below the limit. The limit also stops a value with a cycle.
   */
  readonly maxDepth?: number;
}

/** The default limit of the levels of lists and records of `jsonDecoder`: 64. */
export const DEFAULT_JSON_DEPTH: number = 64;

// This function finds the first node of a value that is not a JSON value. `path` is the path of `value`, and `depth` is
// the count of the lists and the records around it. The function changes `path` only during its own call.
function jsonProblem(value: unknown, path: (string | number)[], depth: number, maxDepth: number): DecodeError | undefined {
  if (value === null || typeof value === "boolean") return undefined;
  if (typeof value === "string") return value.isWellFormed() ? undefined : decodeError([...path], "a text with no lone surrogate", value);
  if (typeof value === "number") return Number.isFinite(value) ? undefined : decodeError([...path], "a finite number", value);
  if (!Array.isArray(value) && !isPlainObject(value)) return decodeError([...path], "a JSON value", value);
  if (depth >= maxDepth) return decodeError([...path], `${maxDepth} levels or less of lists and records`, value);
  // A list gives each index, also the index of a hole. A record gives its own keys. The cast reads the two in the same way.
  const fields = value as Readonly<Record<string | number, unknown>>;
  const keys: readonly (string | number)[] = Array.isArray(value) ? Array.from(value.keys()) : Object.keys(fields);
  for (const key of keys) {
    path.push(key);
    const bad = typeof key === "string" && !key.isWellFormed() ? decodeError([...path], "a key with no lone surrogate", key) : jsonProblem(fields[key], path, depth + 1, maxDepth);
    path.pop();
    if (bad !== undefined) return bad;
  }
  return undefined;
}

/**
 * This function makes a decoder of a JSON value. The decoder gives the value as it is, or the path of its first node
 * that `JSON.stringify` does not write back as the same value:
 *
 * - a number that is not finite, a text or a key with a lone surrogate
 * - `undefined`, a function, a symbol, a `bigint`, a hole of a list, and an object that is not a list or a plain object
 * - a list or a record below `maxDepth` levels of lists and records
 *
 * The decoder reads only own keys that are texts. It does not copy the value.
 */
export function jsonDecoder(options: JsonOptions = {}): Decoder<JsonValue> {
  const maxDepth = options.maxDepth ?? DEFAULT_JSON_DEPTH;
  return (value) => {
    const bad = jsonProblem(value, [], 0, maxDepth);
    return bad === undefined ? ok(value as JsonValue) : err(bad);
  };
}

/** This decoder gives a JSON value of `DEFAULT_JSON_DEPTH` levels or less (`jsonDecoder`). */
export const decodeJson: Decoder<JsonValue> = jsonDecoder();

/**
 * The keys that code which writes a record by name must not use. A write of `__proto__` changes the prototype of a
 * record. Each record gets `constructor` from its prototype, and each function has a `prototype`.
 */
export const UNSAFE_KEYS: readonly string[] = Object.freeze(["__proto__", "constructor", "prototype"]);

const UNSAFE_KEY_SET: ReadonlySet<string> = new Set(UNSAFE_KEYS);

/** This function tells if a value is one of `UNSAFE_KEYS`. A value that is not a text gives `false`. */
export function isUnsafeKey(value: unknown): boolean {
  return typeof value === "string" && UNSAFE_KEY_SET.has(value);
}
