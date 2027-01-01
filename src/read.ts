/**
 * The typed reads of unknown values, for example the value of a parsed JSON text. A reader gives a value of one type,
 * or `undefined` for a value of a different type. A decoder gives a `Result`: the value, or the path of the first bad
 * field. This entry has no dependency, and the root entry does not change.
 */

import { err, ok, type Result } from "./index.js";
import { counted, isStackEnd, regexOf } from "./internal.js";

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
 * of only spaces also gives `undefined`, because an empty text is an absent text in most records. `readString` gives a
 * text with no change, for example a password or an edited text.
 */
export function readText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text === "" ? undefined : text;
}

/** This function gives a string with no change, also an empty string. A value that is not a string gives `undefined`. */
export function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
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
 *
 * A leap second has the second 60, and it comes only at the end of a month in UTC, for example `2016-12-31T23:59:60Z`. Its
 * time is the first instant of the next month, because the time of JavaScript has no leap seconds.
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
// of its range, for example the day 31 of a month of 30 days, gives `undefined`. The second 60 is a leap second.
function instantOf(year: number, month: number, day: number, hour: number, minute: number, second: number, milliseconds: number, offset: number): number | undefined {
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month) || hour > 23 || minute > 59 || second > 60) return undefined;
  // `Date.UTC` adds 1900 to a year below 100, so the year goes in with `setUTCFullYear`.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  // With the second 60, the date is the start of the next minute.
  date.setUTCHours(hour, minute, second, second === 60 ? 0 : milliseconds);
  const time = date.getTime() - offset * 60_000;
  return second === 60 && !isStartOfMonth(time) ? undefined : time;
}

function isStartOfMonth(time: number): boolean {
  const date = new Date(time);
  return date.getUTCDate() === 1 && time % 86_400_000 === 0;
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
 * military zones other than `Z` give `undefined`, because RFC 822 gave them the wrong sign.
 *
 * An ISO 8601 text, a space at
 * an end and a day that its month does not have also give `undefined`. A leap second has the same rule as in `readTime`.
 *
 * RFC 9110 has a different rule for the year of two digits of its RFC 850 form, and that rule needs the present time.
 * `httpTimeReader` applies it.
 */
export function readHttpTime(value: unknown): number | undefined {
  return httpTimeOfText(value, undefined);
}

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
export function httpTimeReader({ now }: HttpTimeOptions): Reader<number> {
  const last = new Date(now);
  last.setUTCFullYear(last.getUTCFullYear() + 50);
  if (Number.isNaN(last.getTime())) throw new RangeError("the option now is a time in milliseconds");
  return (value) => httpTimeOfText(value, last);
}

// This function reads the forms of `readHttpTime`. With `last`, the RFC 850 form has no time after `last`.
function httpTimeOfText(value: unknown, last: Date | undefined): number | undefined {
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
    const timeIn = (full: number): number | undefined => instantOf(full, monthOf(month), Number(day), Number(hour), Number(minute), Number(second), 0, 0);
    if (last === undefined) return timeIn(fullYear(year));
    // The latest year with these two digits, then the year of the century before it. The day 29 of February is not in each of them.
    const latest = last.getUTCFullYear() - ((last.getUTCFullYear() - Number(year)) % 100);
    return [latest, latest - 100].map(timeIn).find((time) => time !== undefined && time <= last.getTime());
  }
  const asctime = ASCTIME.exec(value);
  if (asctime === null) return undefined;
  const [, month = "", day = "", hour = "", minute = "", second = "", year = ""] = asctime;
  return instantOf(Number(year), monthOf(month), Number(day), Number(hour), Number(minute), Number(second), 0, 0);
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

/** This function gives the string of an own field of a record with no change (`readString`), or `undefined`. */
export function stringOf(value: unknown, key: string): string | undefined {
  return readString(fieldOf(value, key));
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
export function decoderOf<T>(reader: Reader<T>, expected: string): Decoder<T> {
  return (value) => {
    const read = reader(value);
    return read === undefined ? err({ path: [], expected, found: kindOf(value) }) : ok(read);
  };
}

/** This decoder gives a text with no space at its two ends (`readText`). It refuses a blank text. */
export const decodeText: Decoder<string> = (value) => {
  const text = readText(value);
  return text === undefined ? err(decodeError([], typeof value === "string" ? "a text that is not empty" : "text", value)) : ok(text);
};

/** This decoder gives a string with no change (`readString`), also an empty string and the spaces at its two ends. */
export const decodeString: Decoder<string> = decoderOf(readString, "string");

/** This decoder gives a finite number (`readNumber`). */
export const decodeNumber: Decoder<number> = (value) => {
  const number = readNumber(value);
  return number === undefined ? err(decodeError([], typeof value === "number" ? "a finite number" : "number", value)) : ok(number);
};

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
export function decodeInteger(range: IntegerRange = {}): Decoder<number> {
  const { least = Number.MIN_SAFE_INTEGER, most = Number.MAX_SAFE_INTEGER } = range;
  // A `NumberRange` is an `IntegerRange` for TypeScript, so a call can have a limit that this decoder does not apply.
  if (fieldOf(range, "above") !== undefined || fieldOf(range, "below") !== undefined) throw new RangeError("a range of integers has only the limits least and most");
  if (!Number.isSafeInteger(least) || !Number.isSafeInteger(most) || least > most) throw new RangeError("a range of integers has safe integers as its limits, and least is not more than most");
  return decoderOf((value) => (typeof value === "number" && Number.isSafeInteger(value) && value >= least && value <= most ? value : undefined), `an integer${rangeWords(range)}`);
}

/**
 * This function makes a decoder of a finite number in a range, for example `decodeNumberIn({ above: 0 })` for a price.
 * The expected name gives the range, for example `a number of 0 or more and less than 1`. A range
 * with no number throws a `RangeError` when the decoder is made. A limit that is not a finite number does too, and so do two
 * limits for one side.
 */
export function decodeNumberIn(range: NumberRange): Decoder<number> {
  const { least, most, above, below } = range;
  const low = least ?? above;
  const high = most ?? below;
  if ([least, most, above, below].some((limit) => limit !== undefined && !Number.isFinite(limit))) throw new RangeError("each limit of a range is a finite number");
  if ((least !== undefined && above !== undefined) || (most !== undefined && below !== undefined)) throw new RangeError("a range has one limit for each side");
  if (low !== undefined && high !== undefined && (low > high || (low === high && (above !== undefined || below !== undefined)))) throw new RangeError("no number is in the range");
  const isIn = (value: number): boolean => (least === undefined || value >= least) && (most === undefined || value <= most) && (above === undefined || value > above) && (below === undefined || value < below);
  const words = rangeWords(range);
  if (words === "") return decodeNumber;
  return decoderOf((value) => (typeof value === "number" && Number.isFinite(value) && isIn(value) ? value : undefined), `a number${words}`);
}

// This function gives the words of a range after the name of the value, for example ` of 0 or more`. No limit gives no words.
function rangeWords({ least, most, above, below }: NumberRange): string {
  if (least !== undefined && most !== undefined) return ` from ${least} to ${most}`;
  const low = least !== undefined ? ` of ${least} or more` : above !== undefined ? ` more than ${above}` : "";
  const high = most !== undefined ? ` of ${most} or less` : below !== undefined ? ` less than ${below}` : "";
  return low !== "" && high !== "" ? `${low} and${high}` : low + high;
}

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

/** This function makes a decoder that also gives `null` for `null`. Each other value goes to `decoder`, also `undefined`. */
export function decodeNullable<T>(decoder: Decoder<T>): Decoder<T | null> {
  return (value) => (value === null ? ok(null) : decoder(value));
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
function fieldsReader<S extends Shape>(shape: S, options: FieldsOptions, most: number): (value: unknown) => Result<DecodedFields<S>, DecodeErrors> {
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
      else if (errors.push(below(key, result.error)) >= most) break;
    }
    if (refuse && errors.length < most) {
      for (const key of Object.keys(value)) {
        if (!keys.has(key) && errors.push({ path: [key], expected, found: kindOf(fieldOf(value, key)) }) >= most) break;
      }
    }
    const [first, ...others] = errors;
    if (first !== undefined) return err([first, ...others]);
    // `Object.fromEntries` makes an own field also for the key `__proto__`.
    return ok(Object.fromEntries(fields) as DecodedFields<S>);
  };
}

/**
 * This function makes a decoder of a record. Each key of `shape` reads its own field with its decoder, in the order of
 * the keys of `shape`. The first bad field gives the error, with its key in the path. The decoder ignores the other
 * fields. With the option `unknown: "refuse"`, the first other own field gives an error after the fields of `shape`.
 * The expected value of that error names the keys of `shape`.
 *
 * The record has each key of `shape`. Thus a decoder that gives `undefined` for an absent field makes a key with the
 * value `undefined`. `decodePresentFields` leaves such a key out. `checkFields` gives the error of each bad field.
 */
export function decodeFields<S extends Shape>(shape: S, options: FieldsOptions = {}): Decoder<DecodedFields<S>> {
  const read = fieldsReader(shape, options, 1);
  return (value) => {
    const result = read(value);
    return result.tag === "ok" ? result : err(result.error[0]);
  };
}

/**
 * The type of a record with no field that is `undefined`. A field of `T` that can be `undefined` becomes an optional key
 * with no `undefined`, as the setting `exactOptionalPropertyTypes` of TypeScript needs it.
 */
export type Present<T> = { readonly [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  readonly [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

/**
 * This function gives a copy of a record with no field that has the value `undefined`. Each other field stays, also a
 * field with the value `null`. It reads the own fields with a text as their key.
 */
export function present<T extends object>(fields: T): Present<T> {
  // `Object.fromEntries` makes an own field also for the key `__proto__`.
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Present<T>;
}

/**
 * This function makes a decoder of a record, as `decodeFields` does, and leaves out each field that its decoder gives as
 * `undefined`. With `decodeAbsentOr` or `decodeOptional`, an absent field thus has no key in the record, and an
 * optional key in the type. The record of a JSON value is then a JSON value too.
 *
 * For the errors of all fields, use `mapResult(check(value), present)` with a check of `checkFields`.
 */
export function decodePresentFields<S extends Shape>(shape: S, options: FieldsOptions = {}): Decoder<Present<DecodedFields<S>>> {
  const decode = decodeFields(shape, options);
  return (value) => {
    const result = decode(value);
    return result.tag === "ok" ? ok(present(result.value)) : result;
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
export function checkFields<S extends Shape>(shape: S, options: FieldsOptions = {}): (value: unknown) => Result<DecodedFields<S>, DecodeErrors> {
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
  // Each error of a checker makes two pointers. Two calls with fixed texts take less time than one pattern with a function.
  return path.map((step) => `/${String(step).replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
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
 * (`parsePointer`). A value of `null` in the document gives `null`. This function does not read a field of the prototype, for
 * example `/__proto__` or `/constructor`.
 *
 * For a value of JSON, this function does not throw. A getter of a program that throws, and a revoked `Proxy`, throw
 * through it.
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
 * `pattern` of JSON Schema: a regular expression of ECMA-262 with the flag `u`. A pattern that only the mode with no flag
 * reads, for example `\-`, gets that mode, as in the entry `/schema`. As in JSON Schema, the pattern is not anchored: use
 * `^` and `$` to examine the full text. The decoder does not change the text. A bad pattern throws a `SyntaxError` when
 * the decoder is made, not when it decodes.
 */
export function decodePattern(pattern: string, expected: string): Decoder<string> {
  const test = regexOf(pattern);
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
      if (seen.has(key)) return err(decodeError([index], "an item that the list has one time", (value as readonly unknown[])[index]));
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
   * first list or record below the limit. The limit also stops a value with a cycle. It is an integer of 0 or more, or `Infinity`.
   */
  readonly maxDepth?: number;
}

/** The default limit of the levels of lists and records of `jsonDecoder`: 64. */
export const DEFAULT_JSON_DEPTH: number = 64;

// The state of one call of a JSON decoder. A value that a program made can hold one record at many places. `visits` is the
// count of the lists and the records that the walk entered. After `VISITS_WITH_NO_LIST`, `passed` keeps each one that has
// no problem, with its depth. At the same depth or a smaller depth, it then has no problem again.
interface JsonWalk {
  readonly maxDepth: number;
  readonly path: (string | number)[];
  visits: number;
  passed: Map<object, number> | undefined;
}

// A value with fewer lists and records needs no list of the passed ones, so its check stays fast.
const VISITS_WITH_NO_LIST = 1000;

// This function finds the first node of a value that is not a JSON value. The path of the walk is the path of `value`, and
// `depth` is the count of the lists and the records around it. The function changes the path only during its own call.
function jsonProblem(value: unknown, walk: JsonWalk, depth: number): DecodeError | undefined {
  const { path, maxDepth } = walk;
  if (value === null || typeof value === "boolean") return undefined;
  if (typeof value === "string") return value.isWellFormed() ? undefined : decodeError([...path], "a text with no lone surrogate", value);
  if (typeof value === "number") return Number.isFinite(value) ? undefined : decodeError([...path], "a finite number", value);
  if (!Array.isArray(value) && !isPlainObject(value)) return decodeError([...path], "a JSON value", value);
  if (depth >= maxDepth) return decodeError([...path], `${counted(maxDepth, "level")} or less of lists and records`, value);
  if (++walk.visits > VISITS_WITH_NO_LIST && (walk.passed?.get(value) ?? -1) >= depth) return undefined;
  // A list gives each index, also the index of a hole. A record gives its own keys. The cast reads the two in the same way.
  const fields = value as Readonly<Record<string | number, unknown>>;
  const keys: readonly (string | number)[] = Array.isArray(value) ? Array.from(value.keys()) : Object.keys(fields);
  for (const key of keys) {
    path.push(key);
    const bad = typeof key === "string" && !key.isWellFormed() ? decodeError([...path], "a key with no lone surrogate", key) : jsonProblem(fields[key], walk, depth + 1);
    path.pop();
    if (bad !== undefined) return bad;
  }
  if (walk.visits > VISITS_WITH_NO_LIST) (walk.passed ??= new Map()).set(value, depth);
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
 * The decoder reads only the indexes of a list and the own enumerable keys of a record that are texts. It does not copy
 * the value. Two accepted values lose a part in `JSON.stringify`: it writes `-0` as `0`, and it writes a list with no
 * field of another name.
 *
 * A `maxDepth` that is not an integer of 0 or more, and not `Infinity`, throws a `RangeError` when the decoder is made.
 * With `Infinity`, the stack of the program is the limit. A deeper value, and a value with a cycle, give an error at the root.
 */
export function jsonDecoder(options: JsonOptions = {}): Decoder<JsonValue> {
  const maxDepth = options.maxDepth ?? DEFAULT_JSON_DEPTH;
  if (!(Number.isInteger(maxDepth) || maxDepth === Infinity) || maxDepth < 0) throw new RangeError("the option maxDepth is an integer of 0 or more, or Infinity");
  return (value) => {
    try {
      const bad = jsonProblem(value, { maxDepth, path: [], visits: 0, passed: undefined }, 0);
      return bad === undefined ? ok(value as JsonValue) : err(bad);
    } catch (reason) {
      if (!isStackEnd(reason)) throw reason;
      return err(decodeError([], "fewer levels of lists and records, because the stack of the program is full", value));
    }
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
