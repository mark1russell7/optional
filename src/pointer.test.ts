import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatPointer, parsePointer, readPointer, readStep } from "./read.ts";

fc.configureGlobal({ ...fc.readConfigureGlobal(), seed: seedOf("optional/pointer") | 0 });

// The document of section 5 of RFC 6901.
const RFC_DOCUMENT: unknown = JSON.parse(`{
  "foo": ["bar", "baz"],
  "": 0,
  "a/b": 1,
  "c%d": 2,
  "e^f": 3,
  "g|h": 4,
  "i\\\\j": 5,
  "k\\"l": 6,
  " ": 7,
  "m~n": 8
}`);

// The pointers and the values of section 5 of RFC 6901.
const RFC_EXAMPLES: readonly [string, unknown][] = [
  ["", RFC_DOCUMENT],
  ["/foo", ["bar", "baz"]],
  ["/foo/0", "bar"],
  ["/", 0],
  ["/a~1b", 1],
  ["/c%d", 2],
  ["/e^f", 3],
  ["/g|h", 4],
  ["/i\\j", 5],
  ['/k"l', 6],
  ["/ ", 7],
  ["/m~0n", 8],
];

// A JSON value of a bounded depth, with keys that hold the characters of the escapes.
const KEY = fc.string({ unit: fc.constantFrom("a", "b", "~", "/", "0", "1", " ", "%") });
const JSON_VALUE: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  value: fc.oneof({ depthSize: "small", maxDepth: 3 }, fc.constant(null), fc.boolean(), fc.integer(), KEY, tie("list"), tie("map")),
  list: fc.array(tie("value"), { maxLength: 4 }),
  map: fc.dictionary(KEY, tie("value"), { maxKeys: 4 }),
})).value;

// The paths of a document: each step is a key of a record or an index of an array, down to a leaf or a branch.
function pathsOf(value: unknown, prefix: readonly (string | number)[] = []): (string | number)[][] {
  const paths: (string | number)[][] = [[...prefix]];
  if (Array.isArray(value)) value.forEach((item, index) => paths.push(...pathsOf(item, [...prefix, index])));
  else if (typeof value === "object" && value !== null) for (const [key, item] of Object.entries(value)) paths.push(...pathsOf(item, [...prefix, key]));
  return paths;
}

function walk(value: unknown, path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>((current, step) => (current as Record<string | number, unknown>)[step], value);
}

describe("readPointer", () => {
  it("gives each value of the examples of RFC 6901", () => {
    for (const [pointer, expected] of RFC_EXAMPLES) expect(readPointer(RFC_DOCUMENT, pointer), pointer).toEqual(expected);
  });

  it("gives the value at each path of a document, by the pointer that formatPointer writes (property)", () => {
    fc.assert(
      fc.property(JSON_VALUE, (document) => {
        for (const path of pathsOf(document)) expect(readPointer(document, formatPointer(path))).toEqual(walk(document, path));
      }),
    );
  });

  it("gives undefined for a pointer that names no value", () => {
    for (const pointer of ["/missing", "/foo/2", "/foo/-", "/foo/01", "/foo/+1", "/foo/1.0", "/foo/ 1", "/foo/bar", "/foo/0/x", "/m~0n/x", "//", "/a~1b/"]) {
      expect(readPointer(RFC_DOCUMENT, pointer), pointer).toBeUndefined();
    }
  });

  it("gives undefined for a text that is not a pointer, and for a value that is not a string", () => {
    for (const pointer of ["foo", "foo/0", "/a~", "/a~2", "/~", "~0", "/~x", " /foo", 0, null, undefined, ["foo"], {}]) {
      expect(readPointer(RFC_DOCUMENT, pointer)).toBeUndefined();
    }
  });

  it("gives null for a null value, and the document for the empty pointer", () => {
    expect(readPointer({ a: null }, "/a")).toBeNull();
    expect(readPointer(null, "")).toBeNull();
    expect(readPointer(undefined, "")).toBeUndefined();
    expect(readPointer(5, "/a")).toBeUndefined();
    expect(readPointer("text", "/0")).toBeUndefined();
    expect(readPointer("text", "/length")).toBeUndefined();
  });

  it("does not read a field of the prototype or the length of an array", () => {
    expect(readPointer({}, "/__proto__")).toBeUndefined();
    expect(readPointer({}, "/constructor")).toBeUndefined();
    expect(readPointer({}, "/toString")).toBeUndefined();
    expect(readPointer([1], "/length")).toBeUndefined();
    expect(readPointer(JSON.parse('{"__proto__": {"x": 1}}'), "/__proto__/x")).toBe(1);
  });

  it("never throws, for any document and any text (property)", () => {
    fc.assert(
      fc.property(fc.anything(), fc.oneof(fc.string(), fc.anything()), (document, pointer) => {
        readPointer(document, pointer);
      }),
    );
  });
});

describe("parsePointer", () => {
  it("undoes the two escapes in the right order", () => {
    expect(parsePointer("")).toEqual([]);
    expect(parsePointer("/")).toEqual([""]);
    expect(parsePointer("/a~1b/m~0n")).toEqual(["a/b", "m~n"]);
    // `~01` is the text `~1`, and not the text `/`.
    expect(parsePointer("/~01")).toEqual(["~1"]);
    expect(parsePointer("/~10")).toEqual(["/0"]);
    expect(parsePointer("/~0~1/~1~0")).toEqual(["~/", "/~"]);
  });

  it("refuses a text with a bad escape or with no first slash", () => {
    for (const pointer of ["a", "/a~", "/a~2", "/~ ", "//~"]) expect(parsePointer(pointer), pointer).toBeUndefined();
    expect(parsePointer(1)).toBeUndefined();
  });

  it("reads back the steps that formatPointer writes (property)", () => {
    fc.assert(
      fc.property(fc.array(KEY, { maxLength: 6 }), (steps) => {
        expect(parsePointer(formatPointer(steps))).toEqual(steps);
      }),
    );
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 6 }), (steps) => {
        expect(parsePointer(formatPointer(steps))).toEqual(steps);
      }),
    );
  });

  it("writes again the text of a pointer that it reads (property)", () => {
    const text = fc.string({ unit: fc.constantFrom("a", "~0", "~1", "/", "~") });
    fc.assert(
      fc.property(text, (pointer) => {
        const steps = parsePointer(pointer);
        if (steps !== undefined) expect(formatPointer(steps)).toBe(pointer);
      }),
    );
  });
});

describe("formatPointer", () => {
  it("escapes the tilde and the slash of each key", () => {
    expect(formatPointer([])).toBe("");
    expect(formatPointer([""])).toBe("/");
    expect(formatPointer(["a/b", "m~n"])).toBe("/a~1b/m~0n");
    expect(formatPointer(["~1", "/0"])).toBe("/~01/~10");
    expect(formatPointer(["foo", 0])).toBe("/foo/0");
  });
});

describe("readStep", () => {
  it("reads a key of a record and a decimal index of an array", () => {
    expect(readStep({ a: 1 }, "a")).toBe(1);
    expect(readStep(["x", "y"], "1")).toBe("y");
    expect(readStep(["x"], "-")).toBeUndefined();
    expect(readStep(["x"], "00")).toBeUndefined();
    expect(readStep(["x"], "constructor")).toBeUndefined();
    expect(readStep(null, "a")).toBeUndefined();
  });
});
