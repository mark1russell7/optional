// The edges of the entry /read: a leap second, a year of two digits, shared records, bad limits and the words of an error.
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import { err, isOk, ok, type Result } from "./index.ts";
import {
  checkFields,
  decodeJson,
  decodeNumber,
  decodeNumberIn,
  decodePattern,
  decodeString,
  decodeText,
  decodeUniqueList,
  httpTimeReader,
  jsonDecoder,
  readHttpTime,
  readPointer,
  readTime,
  type DecodeError,
  type DecodeErrors,
} from "./read.ts";
import { schemaChecker } from "./schema.ts";

fc.configureGlobal({ ...fc.readConfigureGlobal(), seed: seedOf("optional/read-edges") | 0 });

const utc = (text: string): number => Date.parse(text);

describe("a leap second", () => {
  const NEXT = utc("2017-01-01T00:00:00Z");

  it("is the first instant of the next month", () => {
    for (const text of ["2016-12-31T23:59:60Z", "2016-12-31T23:59:60.9Z", "2016-12-31T18:59:60-05:00", "2017-01-01T05:29:60+05:30"]) expect(readTime(text), text).toBe(NEXT);
    for (const text of ["Sat, 31 Dec 2016 23:59:60 GMT", "Saturday, 31-Dec-16 23:59:60 GMT", "Sat Dec 31 23:59:60 2016", "31 Dec 2016 18:59:60 EST"]) expect(readHttpTime(text), text).toBe(NEXT);
    expect(readTime("2015-06-30T23:59:60Z")).toBe(utc("2015-07-01T00:00:00Z"));
  });

  it("is not at a different time, and no second comes after it", () => {
    for (const text of ["2016-12-31T22:59:60Z", "2016-12-30T23:59:60Z", "2016-12-31T23:59:60+01:00", "2016-12-31T23:59:61Z"]) expect(readTime(text), text).toBeUndefined();
    expect(readHttpTime("Sat, 31 Dec 2016 12:00:60 GMT")).toBeUndefined();
  });
});

describe("the year of two digits of RFC 850", () => {
  const text = (year: number): string => `Monday, 01-Mar-${String(year % 100).padStart(2, "0")} 00:00:00 GMT`;

  it("is never more than 50 years after now, and never more than 50 years before it", () => {
    fc.assert(
      fc.property(fc.integer({ min: utc("1994-01-01T00:00:00Z"), max: utc("2400-01-01T00:00:00Z") }), fc.nat(99), (now, digits) => {
        const time = httpTimeReader({ now })(text(digits));
        const limit = new Date(now);
        limit.setUTCFullYear(limit.getUTCFullYear() + 50);
        const before = new Date(limit);
        before.setUTCFullYear(before.getUTCFullYear() - 100);
        expect(time).toBeLessThanOrEqual(limit.getTime());
        // One day for the day 29 of February.
        expect(time).toBeGreaterThan(before.getTime() - 86_400_000);
        expect(new Date(time as number).getUTCFullYear() % 100).toBe(digits);
      }),
    );
  });

  it("has the fixed rule with no now", () => {
    const now = utc("2026-06-01T00:00:00Z");
    expect(readHttpTime(text(70))).toBe(utc("1970-03-01T00:00:00Z"));
    expect(httpTimeReader({ now })(text(70))).toBe(utc("2070-03-01T00:00:00Z"));
    expect(httpTimeReader({ now })(text(76))).toBe(utc("2076-03-01T00:00:00Z"));
    expect(httpTimeReader({ now: utc("2026-01-01T00:00:00Z") })(text(76))).toBe(utc("1976-03-01T00:00:00Z"));
    // The year 2100 has no day 29 of February.
    expect(httpTimeReader({ now: utc("2090-01-01T00:00:00Z") })("Tuesday, 29-Feb-00 00:00:00 GMT")).toBe(utc("2000-02-29T00:00:00Z"));
    expect(httpTimeReader({ now })("Tuesday, 31-Feb-00 00:00:00 GMT")).toBeUndefined();
  });

  it("does not change the other forms, and refuses a now that is not a time", () => {
    const now = utc("2126-06-01T00:00:00Z");
    for (const other of ["Wed, 18 Nov 2026 10:30:00 GMT", "Wed Nov 18 10:30:00 2026", "18 Nov 26 10:30 GMT", "no time"]) expect(httpTimeReader({ now })(other)).toBe(readHttpTime(other));
    for (const bad of [Number.NaN, Infinity]) expect(() => httpTimeReader({ now: bad })).toThrow(RangeError);
  });
});

describe("the words of an error", () => {
  const errorOf = (result: Result<unknown, DecodeError>): string => (isOk(result) ? "ok" : `${result.error.expected}, found ${result.error.found}`);

  it("do not name the found kind as the expected value", () => {
    for (const number of [Number.NaN, Infinity]) {
      expect(errorOf(decodeNumber(number))).toBe("a finite number, found number");
      expect(errorOf(decodeNumberIn({})(number))).toBe("a finite number, found number");
    }
    expect(errorOf(decodeNumber("1"))).toBe("number, found string");
    expect(errorOf(decodeText(" "))).toBe("a text that is not empty, found string");
    expect(errorOf(decodeText(1))).toBe("text, found number");
  });

  it("have the word of a count of 1", () => {
    expect(errorOf(jsonDecoder({ maxDepth: 1 })([[]]))).toBe("1 level or less of lists and records, found array");
    expect(errorOf(jsonDecoder({ maxDepth: 2 })([[[]]]))).toBe("2 levels or less of lists and records, found array");
  });

  it("name the kind of the value that the list has, and not of the decoded item", () => {
    const decode = decodeUniqueList((value) => (typeof value === "string" ? ok(Number(value)) : err({ path: [], expected: "string", found: "number" })), "a list", (n) => n);
    expect(decode(["1", "01"])).toEqual(err({ path: [1], expected: "an item that the list has one time", found: "string" }));
  });

  it("are in a list that is not empty, for the types too", () => {
    const check = checkFields({ id: decodeString });
    expectTypeOf(check).returns.toEqualTypeOf<Result<{ readonly id: string }, DecodeErrors>>();
    const result = check(1);
    if (isOk(result)) throw new Error("the check accepts a number");
    expectTypeOf(result.error[0]).toEqualTypeOf<DecodeError>();
    expect(result.error).toEqual([{ path: [], expected: "record", found: "number" }]);
  });
});

describe("decodePattern", () => {
  it("accepts the same patterns and the same texts as the keyword pattern", () => {
    for (const [pattern, good, bad] of [["^[\\w\\-]+$", "a-b", "a b"], ["^a\\-b$", "a-b", "ab"], ["^\\u{1F600}$", "\u{1F600}", "u"]] as const) {
      const checker = schemaChecker({ pattern });
      if (!isOk(checker)) throw new Error(pattern);
      for (const text of [good, bad]) expect(isOk(decodePattern(pattern, "a name")(text)), text).toBe(isOk(checker.value(text)));
      expect(isOk(decodePattern(pattern, "a name")(good))).toBe(true);
    }
    expect(() => decodePattern("(", "a name")).toThrow(SyntaxError);
  });
});

describe("jsonDecoder", () => {
  it("refuses a limit that is not an integer of 0 or more and not Infinity", () => {
    for (const maxDepth of [Number.NaN, -Infinity, -1, 1.5]) expect(() => jsonDecoder({ maxDepth }), String(maxDepth)).toThrow(RangeError);
    expect(isOk(jsonDecoder({ maxDepth: 0 })(1))).toBe(true);
    expect(isOk(jsonDecoder({ maxDepth: 0 })([]))).toBe(false);
  });

  it("has no limit with Infinity, and the end of the stack is an error and no exception", () => {
    const decode = jsonDecoder({ maxDepth: Infinity });
    let deep: unknown = 1;
    for (let level = 0; level < 200; level++) deep = [deep];
    expect(isOk(decode(deep))).toBe(true);
    const loop: unknown[] = [];
    loop.push(loop);
    for (const maxDepth of [Infinity, 1e9]) expect(jsonDecoder({ maxDepth })(loop)).toMatchObject({ tag: "err", error: { path: [], found: "array" } });
    const reason = new RangeError("a bad value");
    expect(() => decode({ get a(): never { throw reason; } })).toThrow(reason);
  });

  it("reads a shared record a small number of times, and finds the same problems", () => {
    // Each level holds the level below it two times, so the value has 2 ** 60 places.
    let reads = 0;
    const doubled = (leaf: unknown, levels: number): unknown => {
      let value = leaf;
      for (let level = 0; level < levels; level++) value = [value, value];
      return value;
    };
    const leaf = {
      get a() {
        reads++;
        return 1;
      },
    };
    const value = doubled(leaf, 60);
    expect(isOk(decodeJson(value))).toBe(true);
    expect(reads).toBeLessThan(5_000);
    // The same record passes at a small depth and fails at a large depth.
    let deep = value;
    for (let level = 0; level < 10; level++) deep = [deep];
    expect(isOk(decodeJson([value]))).toBe(true);
    expect(isOk(decodeJson([value, deep]))).toBe(false);
  });

  it("accepts -0 and a list with one more field, and JSON.stringify writes them in a different way", () => {
    expect(isOk(decodeJson(-0))).toBe(true);
    expect(JSON.stringify(-0)).toBe("0");
    const list = Object.assign([1], { index: 0 });
    expect(isOk(decodeJson(list))).toBe(true);
    expect(JSON.stringify(list)).toBe("[1]");
  });
});

describe("readPointer", () => {
  it("throws only what a program throws", () => {
    const document = {
      get a(): never {
        throw new Error("no value");
      },
    };
    expect(() => readPointer(document, "/a")).toThrow("no value");
  });
});
