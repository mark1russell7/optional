import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { err, ok } from "./index.ts";
import {
  DEFAULT_JSON_DEPTH,
  UNSAFE_KEYS,
  checkFields,
  decodeAbsentOr,
  decodeError,
  decodeJson,
  decodeNumber,
  decodeOptional,
  decodePattern,
  decodeText,
  decodeUniqueList,
  decodeFields,
  isUnsafeKey,
  jsonDecoder,
  type DecodeError,
  type JsonValue,
} from "./read.ts";

// The property tests use one fixed seed, so that a failure in CI repeats on each run.
const SEED = seedOf("optional/read-checks") | 0;

const failure = (path: DecodeError["path"], expected: string, found: DecodeError["found"]): ReturnType<typeof err<DecodeError>> => err({ path, expected, found });

describe("decodeError", () => {
  it("gives the path, the expected value and the kind of the value, not the value", () => {
    expect(decodeError(["a", 0], "a text", 4)).toEqual({ path: ["a", 0], expected: "a text", found: "number" });
    expect(decodeError([], "a record", null)).toEqual({ path: [], expected: "a record", found: "null" });
    expect(Object.keys(decodeError([], "x", "secret"))).toEqual(["path", "expected", "found"]);
  });
});

describe("checkFields", () => {
  const shape = { id: decodeText, size: decodeNumber, note: decodeAbsentOr(decodeText) };

  it("gives one error for each bad field, in the order of the shape", () => {
    expect(checkFields(shape)({ note: 1, size: "4" })).toEqual(
      err([
        { path: ["id"], expected: "text", found: "undefined" },
        { path: ["size"], expected: "number", found: "string" },
        { path: ["note"], expected: "text", found: "number" },
      ]),
    );
  });

  it("gives the record of a good value, and ignores the other fields", () => {
    expect(checkFields(shape)({ id: "a", size: 4, other: true })).toEqual(ok({ id: "a", size: 4, note: undefined }));
  });

  it("gives an error for each other field after the bad fields with the option unknown: refuse", () => {
    const expected = "one of the fields id, size, note";
    expect(checkFields(shape, { unknown: "refuse" })({ x: 1, id: 2, size: 4, y: null })).toEqual(
      err([
        { path: ["id"], expected: "text", found: "number" },
        { path: ["x"], expected, found: "number" },
        { path: ["y"], expected, found: "null" },
      ]),
    );
  });

  it("gives one error for a value that is not a record", () => {
    expect(checkFields(shape)([])).toEqual(err([{ path: [], expected: "record", found: "array" }]));
  });

  it("agrees with decodeFields on each value: the same record, or the same first error", () => {
    const field = fc.constantFrom<unknown>("a", "", 1, null, true, []);
    const value = fc.oneof(fc.record({ id: field, size: field, note: field, other: field }, { requiredKeys: [] }), fc.jsonValue({ maxDepth: 1 }));
    fc.assert(
      fc.property(value, fc.constantFrom("ignore" as const, "refuse" as const), (input, unknown) => {
        const all = checkFields(shape, { unknown })(input);
        const first = decodeFields(shape, { unknown })(input);
        expect(first).toEqual(all.tag === "ok" ? all : err(all.error[0]));
        if (all.tag === "err") expect(new Set(all.error.map((error) => JSON.stringify(error.path))).size).toBe(all.error.length);
      }),
      { seed: SEED, numRuns: 500 },
    );
  });
});

describe("decodePattern", () => {
  const id = decodePattern("^e1-[0-9a-f]{4}$", "an id");

  it("gives a text of the pattern as it is", () => {
    expect(id("e1-00af")).toEqual(ok("e1-00af"));
  });

  it("refuses a text outside the pattern and a value that is not a text", () => {
    expect(id("e1-00AF")).toEqual(failure([], "an id", "string"));
    expect(id(" e1-00af")).toEqual(failure([], "an id", "string"));
    expect(id(4)).toEqual(failure([], "an id", "number"));
    expect(id(undefined)).toEqual(failure([], "an id", "undefined"));
  });

  it("does not anchor the pattern, as the keyword pattern of JSON Schema", () => {
    expect(decodePattern("b", "a b")("abc")).toEqual(ok("abc"));
  });

  it("reads the pattern with the flag u", () => {
    // With the flag u, `.` is one code point, and `\u{1F600}` is one escape.
    expect(decodePattern("^.$", "one code point")("😀")).toEqual(ok("😀"));
    expect(decodePattern("^\\u{1F600}$", "a face")("😀")).toEqual(ok("😀"));
  });

  it("throws for a bad pattern when the decoder is made", () => {
    expect(() => decodePattern("(", "x")).toThrow(SyntaxError);
  });

  it("gives the same result each time for one text", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const first = id(text);
        return JSON.stringify(id(text)) === JSON.stringify(first) && (first.tag === "err" || first.value === text);
      }),
      { seed: SEED },
    );
  });
});

describe("decodeAbsentOr", () => {
  const maybe = decodeAbsentOr(decodeNumber);

  it("gives undefined for undefined only", () => {
    expect(maybe(undefined)).toEqual(ok(undefined));
    expect(maybe(2)).toEqual(ok(2));
  });

  it("sends null to the decoder, which refuses it", () => {
    expect(maybe(null)).toEqual(failure([], "number", "null"));
    expect(decodeOptional(decodeNumber)(null)).toEqual(ok(undefined));
  });

  it("refuses an absent field in a record only when the value is null", () => {
    const shape = decodeFields({ name: decodeAbsentOr(decodeText) });
    expect(shape({})).toEqual(ok({ name: undefined }));
    expect(shape({ name: null })).toEqual(failure(["name"], "text", "null"));
  });

  it("agrees with the decoder for each value that is not undefined", () => {
    fc.assert(
      fc.property(fc.anything().filter((value) => value !== undefined), (value) => JSON.stringify(maybe(value)) === JSON.stringify(decodeNumber(value))),
      { seed: SEED },
    );
  });
});

describe("decodeUniqueList", () => {
  const names = decodeUniqueList(decodeText, "one name or more", (name) => name);

  it("gives a list of one item or more with no repeated key", () => {
    expect(names(["a", "b"])).toEqual(ok(["a", "b"]));
  });

  it("refuses an empty list with the name of the caller", () => {
    expect(names([])).toEqual(failure([], "one name or more", "array"));
  });

  it("refuses the second item with a key, at its index", () => {
    expect(names(["a", "b", "a"])).toEqual(failure([2], "an item that the list has one time", "string"));
  });

  it("compares the keys of the decoded items", () => {
    // `decodeText` trims the text, so " a" and "a" have one key.
    expect(names(["a", " a"])).toEqual(failure([1], "an item that the list has one time", "string"));
    const byId = decodeUniqueList(decodeFields({ id: decodeNumber }), "one item or more", (item) => item.id);
    expect(byId([{ id: 1 }, { id: 2, x: 1 }, { id: 1 }])).toEqual(failure([2], "an item that the list has one time", "object"));
  });

  it("gives the error of a bad item, and of a value that is not a list", () => {
    expect(names(["a", 4])).toEqual(failure([1], "text", "number"));
    expect(names("a")).toEqual(failure([], "array", "string"));
  });

  it("accepts a list exactly when it is not empty and its keys are unique", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 })), (list) => {
        const result = decodeUniqueList(decodeNumber, "one or more", (n) => n)(list);
        const good = list.length > 0 && new Set(list).size === list.length;
        return good ? result.tag === "ok" && result.value.length === list.length : result.tag === "err";
      }),
      { seed: SEED },
    );
  });
});

/** This function makes a list of lists `levels` deep around `inner`. */
function nested(levels: number, inner: JsonValue = 0): JsonValue {
  let value: JsonValue = inner;
  for (let level = 0; level < levels; level++) value = [value];
  return value;
}

describe("decodeJson", () => {
  it("gives each value of JSON.parse as it is", () => {
    fc.assert(
      fc.property(fc.json(), (text) => {
        const value: unknown = JSON.parse(text);
        const result = decodeJson(value);
        return result.tag === "ok" && result.value === value;
      }),
      { seed: SEED },
    );
  });

  it("accepts null, the scalars, an empty list and a record with a key __proto__", () => {
    for (const value of [null, true, 0, -1.5, "", [], {}, Object.create(null) as object]) expect(decodeJson(value)).toEqual(ok(value));
    const parsed: unknown = JSON.parse('{"__proto__":{"a":1}}');
    expect(decodeJson(parsed)).toEqual(ok(parsed));
  });

  it("names the path of the first node that is not JSON", () => {
    expect(decodeJson({ a: [1, Number.NaN] })).toEqual(failure(["a", 1], "a finite number", "number"));
    expect(decodeJson({ a: Infinity })).toEqual(failure(["a"], "a finite number", "number"));
    expect(decodeJson({ a: undefined })).toEqual(failure(["a"], "a JSON value", "undefined"));
    expect(decodeJson([1n])).toEqual(failure([0], "a JSON value", "bigint"));
    expect(decodeJson({ when: new Date(0) })).toEqual(failure(["when"], "a JSON value", "object"));
    expect(decodeJson(new Map())).toEqual(failure([], "a JSON value", "object"));
    expect(decodeJson(() => 1)).toEqual(failure([], "a JSON value", "function"));
    expect(decodeJson(Symbol("s"))).toEqual(failure([], "a JSON value", "symbol"));
  });

  it("refuses a hole of a list", () => {
    expect(decodeJson([1, , 3])).toEqual(failure([1], "a JSON value", "undefined"));
  });

  it("refuses a lone surrogate in a text and in a key", () => {
    expect(decodeJson(["ok", "\ud800"])).toEqual(failure([1], "a text with no lone surrogate", "string"));
    expect(decodeJson({ "\udc00": 1 })).toEqual(failure(["\udc00"], "a key with no lone surrogate", "string"));
    expect(decodeJson("😀")).toEqual(ok("😀"));
  });

  it("accepts DEFAULT_JSON_DEPTH levels and refuses one level more", () => {
    expect(DEFAULT_JSON_DEPTH).toBe(64);
    expect(decodeJson(nested(64)).tag).toBe("ok");
    const deep = decodeJson(nested(65));
    expect(deep.tag === "err" && deep.error.path.length).toBe(64);
    expect(deep.tag === "err" && deep.error.expected).toBe("64 levels or less of lists and records");
  });

  it("applies the option maxDepth", () => {
    const flat = jsonDecoder({ maxDepth: 1 });
    expect(flat([1, "a", null])).toEqual(ok([1, "a", null]));
    expect(flat({ a: [] })).toEqual(failure(["a"], "1 level or less of lists and records", "array"));
    expect(jsonDecoder({ maxDepth: 0 })([])).toEqual(failure([], "0 levels or less of lists and records", "array"));
    expect(jsonDecoder({ maxDepth: 0 })("a")).toEqual(ok("a"));
  });

  it("stops at the depth limit for a value with a cycle", () => {
    const loop: Record<string, unknown> = {};
    loop["self"] = loop;
    const result = decodeJson(loop);
    expect(result.tag === "err" && result.error.path.length).toBe(DEFAULT_JSON_DEPTH);
  });

  it("refuses a value exactly when a node is not JSON, for each depth limit", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8 }), fc.integer({ min: 0, max: 8 }), (levels, maxDepth) => {
        const result = jsonDecoder({ maxDepth })(nested(levels));
        return (result.tag === "ok") === levels <= maxDepth;
      }),
      { seed: SEED },
    );
  });

  it("does not throw for any value", () => {
    fc.assert(
      fc.property(fc.anything({ withBigInt: true, withDate: true, withMap: true, withSet: true, withTypedArray: true, withSparseArray: true, withNullPrototype: true }), (value) => {
        const result = decodeJson(value);
        return result.tag === "err" || JSON.stringify(JSON.parse(JSON.stringify(result.value))) === JSON.stringify(result.value);
      }),
      { seed: SEED },
    );
  });
});

describe("isUnsafeKey", () => {
  it("is true for the three unsafe keys only", () => {
    expect(UNSAFE_KEYS).toEqual(["__proto__", "constructor", "prototype"]);
    for (const key of UNSAFE_KEYS) expect(isUnsafeKey(key)).toBe(true);
    for (const key of ["", "proto", "Constructor", "__proto", "toString", "hasOwnProperty"]) expect(isUnsafeKey(key)).toBe(false);
  });

  it("is false for a value that is not a text", () => {
    expect(isUnsafeKey(undefined)).toBe(false);
    expect(isUnsafeKey(["__proto__"])).toBe(false);
    expect(isUnsafeKey({ toString: () => "__proto__" })).toBe(false);
  });

  it("cannot change the list", () => {
    expect(Object.isFrozen(UNSAFE_KEYS)).toBe(true);
  });

  it("is false for each other text", () => {
    fc.assert(
      fc.property(
        fc.string().filter((text) => !UNSAFE_KEYS.includes(text)),
        (text) => !isUnsafeKey(text),
      ),
      { seed: SEED },
    );
  });
});
