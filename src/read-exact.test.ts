// The decoders that do not change a value: an exact text, a number in a range, a nullable value and a record with no absent field.
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { err, mapResult, ok } from "./index.ts";
import {
  checkFields,
  decodeAbsentOr,
  decodeArray,
  decodeFields,
  decodeInteger,
  decodeJson,
  decodeNullable,
  decodeNumber,
  decodeNumberIn,
  decodeOptional,
  decodePresentFields,
  decodeString,
  decodeText,
  present,
  readString,
  stringOf,
  type DecodeError,
  type Decoder,
  type IntegerRange,
  type NumberRange,
  type Present,
} from "./read.ts";

const refusal = (expected: string, found: DecodeError["found"], path: DecodeError["path"] = []): ReturnType<typeof err<DecodeError>> => err({ path, expected, found });
const seed = (name: string): number => seedOf(`optional/read-exact/${name}`) | 0;

describe("an exact text", () => {
  it("does not change, also when it is empty or blank", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: "binary" }), fc.constantFrom("", "  ", " a ", "\n")), (text) => {
        expect(readString(text)).toBe(text);
        expect(decodeString(text)).toEqual(ok(text));
        expect(stringOf({ text }, "text")).toBe(text);
      }),
      { seed: seed("text") },
    );
  });

  it("is only a string", () => {
    for (const value of [undefined, null, 1, true, ["a"], { length: 1 }, new String("a")]) expect(readString(value)).toBeUndefined();
    expect(decodeString(1)).toEqual(refusal("string", "number"));
    expect(decodeString(undefined)).toEqual(refusal("string", "undefined"));
  });

  it("comes only from an own field", () => {
    expect(stringOf({ a: 1 }, "a")).toBeUndefined();
    expect(stringOf(Object.create({ a: "b" }), "a")).toBeUndefined();
    expect(stringOf(null, "a")).toBeUndefined();
  });
});

describe("decodeInteger", () => {
  it.each<readonly [IntegerRange, string, readonly number[], readonly number[]]>([
    [{}, "an integer", [0, -4, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER], [0.5, NaN, Infinity, 2 ** 53]],
    [{ least: 0 }, "an integer of 0 or more", [0, 7], [-1, 0.5]],
    [{ most: 9 }, "an integer of 9 or less", [9, -7], [10, 8.5]],
    [{ least: 1, most: 3 }, "an integer from 1 to 3", [1, 2, 3], [0, 4, 1.5]],
    [{ least: 2, most: 2 }, "an integer from 2 to 2", [2], [1, 3]],
  ])("with the range %j expects %s", (range, expected, good, wrong) => {
    const decode = decodeInteger(range);
    for (const value of good) expect(decode(value)).toEqual(ok(value));
    for (const value of wrong) expect([value, decode(value)]).toEqual([value, refusal(expected, "number")]);
    expect(decode("2")).toEqual(refusal(expected, "string"));
    expect(decode(2n)).toEqual(refusal(expected, "bigint"));
  });

  it("has no range by default", () => {
    expect(decodeInteger()(-4)).toEqual(ok(-4));
  });

  it("refuses the limits above and below when it is made, so it never drops one", () => {
    const ranges: NumberRange[] = [{ least: 1, below: 5 }, { above: 0 }];
    for (const range of ranges) expect(() => decodeInteger(range)).toThrow("a range of integers has only the limits least and most");
    expect(decodeInteger({ least: 1, below: undefined } as IntegerRange)(1)).toEqual(ok(1));
  });

  it("refuses a bad range when it is made", () => {
    for (const range of [{ least: 0.5 }, { most: NaN }, { least: Infinity }, { most: 2 ** 53 }, { least: 2, most: 1 }]) expect(() => decodeInteger(range)).toThrow(RangeError);
    expect(() => decodeInteger({ least: "1" } as unknown as IntegerRange)).toThrow(RangeError);
  });
});

describe("decodeNumberIn", () => {
  it.each<readonly [NumberRange, string, readonly number[], readonly number[]]>([
    [{ least: 0 }, "a number of 0 or more", [0, 0.5], [-0.1]],
    [{ above: 0 }, "a number more than 0", [Number.MIN_VALUE, 5], [0, -0, -1]],
    [{ most: 1 }, "a number of 1 or less", [1, -5], [1.1]],
    [{ below: 1 }, "a number less than 1", [0.9], [1, 2]],
    [{ least: 0, most: 1 }, "a number from 0 to 1", [0, 0.5, 1], [-0.1, 1.1]],
    [{ least: 0, below: 1 }, "a number of 0 or more and less than 1", [0, 0.9], [-0.1, 1]],
    [{ above: 0, most: 1 }, "a number more than 0 and of 1 or less", [0.1, 1], [0, 1.1]],
    [{ above: 0, below: 1 }, "a number more than 0 and less than 1", [0.5], [0, 1]],
    [{}, "number", [0, -1.5], []],
  ])("with the range %j expects %s", (range, expected, good, wrong) => {
    const decode = decodeNumberIn(range);
    for (const value of good) expect(decode(value)).toEqual(ok(value));
    // With no range, the error of NaN does not say "expected number, found number".
    for (const value of [...wrong, NaN, Infinity, -Infinity]) expect([value, decode(value)]).toEqual([value, refusal(expected === "number" ? "a finite number" : expected, "number")]);
    expect(decode("0.5")).toEqual(refusal(expected, "string"));
    expect(decode(undefined)).toEqual(refusal(expected, "undefined"));
  });

  it("refuses a bad range when it is made", () => {
    const wrong: readonly NumberRange[] = [{ least: NaN }, { above: -Infinity }, { below: Infinity }, { least: 1, above: 1 }, { most: 1, below: 1 }, { least: 2, most: 1 }, { least: 1, below: 1 }, { above: 1, most: 1 }, { above: 1, below: 1 }];
    for (const range of wrong) expect(() => decodeNumberIn(range), JSON.stringify(range)).toThrow(RangeError);
    expect(decodeNumberIn({ least: 1, most: 1 })(1)).toEqual(ok(1));
  });

  it("accepts each number of its range, and no other number", () => {
    const bound = fc.integer({ min: -5, max: 5 });
    fc.assert(
      fc.property(bound, fc.integer({ min: 1, max: 5 }), fc.double({ min: -12, max: 12, noNaN: true }), (low, size, value) => {
        expect(decodeNumberIn({ least: low, most: low + size })(value).tag).toBe(value >= low && value <= low + size ? "ok" : "err");
        expect(decodeNumberIn({ above: low, below: low + size })(value).tag).toBe(value > low && value < low + size ? "ok" : "err");
      }),
      { seed: seed("range") },
    );
  });
});

describe("decodeNullable", () => {
  it("gives null for null, and the result of the decoder for each other value", () => {
    const decode = decodeNullable(decodeString);
    expect(decode(null)).toEqual(ok(null));
    expect(decode("a")).toEqual(ok("a"));
    // An absent field is not `null`.
    expect(decode(undefined)).toEqual(refusal("string", "undefined"));
    expect(decodeArray(decode)(["a", null, 1])).toEqual(refusal("string", "number", [2]));
  });
});

describe("present", () => {
  it("leaves out each field with the value undefined, and keeps the others in their order", () => {
    const fields = { b: 1, a: undefined, c: null, d: "", e: false, f: 0 };
    expect(Object.entries(present(fields))).toEqual([["b", 1], ["c", null], ["d", ""], ["e", false], ["f", 0]]);
    expect(Object.hasOwn(fields, "a")).toBe(true);
  });

  it("keeps the key __proto__ as an own field", () => {
    const fields = present(JSON.parse('{"__proto__":{"a":1}}') as Record<string, unknown>);
    expect(Object.getPrototypeOf(fields)).toBe(Object.prototype);
    expect(Object.keys(fields)).toEqual(["__proto__"]);
  });

  it("makes a field that can be undefined an optional key of the type", () => {
    const fields: { readonly id: string; readonly note?: string } = present({ id: "a", note: undefined as string | undefined });
    const same: Present<{ readonly id: string; readonly note?: string; readonly none: null }> = { id: "a", none: null };
    // @ts-expect-error The key `id` has no `undefined`, so it stays a needed key.
    const none: Present<{ readonly id: string }> = {};
    expect([fields, same, none]).toEqual([{ id: "a" }, { id: "a", none: null }, {}]);
  });
});

describe("decodePresentFields", () => {
  const shape = { id: decodeText, note: decodeAbsentOr(decodeText), size: decodeOptional(decodeNumber) };
  interface Item {
    readonly id: string;
    readonly note?: string;
    readonly size?: number;
  }

  it("leaves an absent field out, so the record is JSON and has the type with optional keys", () => {
    const decode: Decoder<Item> = decodePresentFields(shape);
    const result = decode({ id: "a", size: null });
    expect(result).toStrictEqual(ok({ id: "a" }));
    expect(result.tag === "ok" && Object.keys(result.value)).toEqual(["id"]);
    expect(decodeJson(result.tag === "ok" ? result.value : undefined).tag).toBe("ok");
    expect(decode({ id: "a", note: "b", size: 2 })).toStrictEqual(ok({ id: "a", note: "b", size: 2 }));
  });

  it("does not change decodeFields, which has a key for each absent field", () => {
    // @ts-expect-error With `exactOptionalPropertyTypes`, a key with the value `undefined` is not an optional key.
    const decode: Decoder<Item> = decodeFields(shape);
    expect(decode({ id: "a" })).toStrictEqual(ok({ id: "a", note: undefined, size: undefined }));
  });

  it("gives the errors of decodeFields, also with the option unknown", () => {
    const wrong = [null, {}, { id: 1 }, { id: "a", note: null }, { id: "a", other: 1 }];
    for (const value of wrong) {
      expect(decodePresentFields(shape)(value)).toEqual(mapResult(decodeFields(shape)(value), present));
      expect(decodePresentFields(shape, { unknown: "refuse" })(value).tag).toBe("err");
      expect(decodePresentFields(shape, { unknown: "refuse" })(value)).toEqual(decodeFields(shape, { unknown: "refuse" })(value));
    }
  });

  it("has the same record as checkFields with present", () => {
    expect(mapResult(checkFields(shape)({ id: "a" }), present)).toStrictEqual(ok({ id: "a" }));
  });
});
