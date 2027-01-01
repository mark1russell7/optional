// The edges of the entry /schema: loops, addresses, equal names, the words of an error, the work of a check and exact values.
import { div, fromNumber, isInteger } from "@mark1russell7/rational";
import { canonicalJson, seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import { formatPointer } from "./read.ts";
import {
  ANNOTATION_KEYWORDS,
  cachedSchemaChecker,
  checkSchema,
  pointerText,
  schemaChecker,
  schemaDecoder,
  SUPPORTED_KEYWORDS,
  UNSUPPORTED_KEYWORDS,
  UNTRUSTED_OPTIONS,
  type SchemaChecker,
  type SchemaError,
  type SchemaErrors,
  type SchemaOptions,
  type SchemaProblem,
} from "./schema.ts";

fc.configureGlobal({ ...fc.readConfigureGlobal(), seed: seedOf("optional/schema-edges") | 0 });

function checkerOf(schema: unknown, options: SchemaOptions = {}): SchemaChecker {
  const result = schemaChecker(schema, options);
  if (result.tag === "err") throw new Error(`the schema has problems: ${JSON.stringify(result.error)}`);
  return result.value;
}

function errorsOf(schema: unknown, value: unknown, options: SchemaOptions = {}): readonly SchemaError[] {
  const result = checkerOf(schema, options)(value);
  return result.tag === "err" ? result.error : [];
}

function problemsOf(schema: unknown, options: SchemaOptions = {}): readonly SchemaProblem[] {
  const result = schemaChecker(schema, options);
  return result.tag === "err" ? result.error : [];
}

const wordsOf = (schema: unknown, value: unknown, options: SchemaOptions = {}): readonly string[] => errorsOf(schema, value, options).map((error) => error.expected);

describe("the option unknown", () => {
  const placesOf = (schema: unknown): readonly (readonly [string, string])[] => problemsOf(schema, { unknown: "refuse" }).map(({ pointer, keyword }) => [pointer, keyword]);

  it("refuses a misspelled keyword, with its place", () => {
    const schema = { properties: { a: { requird: ["b"] } } };
    expect(problemsOf(schema)).toEqual([]);
    expect(problemsOf(schema, { unknown: "ignore" })).toEqual([]);
    expect(problemsOf(schema, { unknown: "refuse" })).toEqual([
      { document: "", pointer: "/properties/a/requird", keyword: "requird", problem: "draft 2020-12 has no keyword with this name, so the checker does not apply it" },
    ]);
  });

  it("refuses a keyword of an older draft with its reason", () => {
    for (const [keyword, reason] of Object.entries(UNSUPPORTED_KEYWORDS)) {
      expect(problemsOf({ [keyword]: {} }), keyword).toEqual([]);
      expect(problemsOf({ [keyword]: {} }, { unknown: "refuse" }), keyword).toEqual([{ document: "", pointer: `/${keyword}`, keyword, problem: reason }]);
    }
  });

  it("does not refuse the name of a field, or a word in a value", () => {
    expect(placesOf({ properties: { requird: true }, $defs: { foo: true }, const: { foo: 1 }, default: { foo: 1 } })).toEqual([]);
  });

  it("agrees with the lists of keywords: the reader knows each word of them, and no more words", () => {
    // Each value has a type that no keyword accepts, so the reader gives a problem for a keyword that it reads.
    const reads = (word: string): boolean => problemsOf({ [word]: 1n }).length > 0;
    for (const word of SUPPORTED_KEYWORDS.filter((one) => one !== "const")) expect([word, reads(word)]).toEqual([word, true]);
    for (const word of ANNOTATION_KEYWORDS.filter((one) => one !== "contentSchema")) expect([word, reads(word)]).toEqual([word, false]);
    for (const word of [...SUPPORTED_KEYWORDS, ...ANNOTATION_KEYWORDS, "definitions"]) expect(problemsOf({ [word]: 1n }, { unknown: "refuse" }).filter(({ problem }) => problem.includes("no keyword with this name")), word).toEqual([]);
    for (const list of [SUPPORTED_KEYWORDS, ANNOTATION_KEYWORDS, UNSUPPORTED_KEYWORDS]) expect(Object.isFrozen(list)).toBe(true);
    expect(new Set([...SUPPORTED_KEYWORDS, ...ANNOTATION_KEYWORDS, ...Object.keys(UNSUPPORTED_KEYWORDS)]).size).toBe(SUPPORTED_KEYWORDS.length + ANNOTATION_KEYWORDS.length + Object.keys(UNSUPPORTED_KEYWORDS).length);
  });
});

describe("the addresses of a schema", () => {
  const OWN_ID = { $id: "https://example.com/own", $defs: { a: { $anchor: "x", type: "string" } } };

  it("find an anchor through the address of the option schemas and through the $id of the document", () => {
    const schemas = { "https://example.com/given": OWN_ID };
    for (const $ref of ["https://example.com/given#x", "https://example.com/own#x", "https://example.com/given#/$defs/a"]) {
      expect(problemsOf({ $ref }, { schemas }), $ref).toEqual([]);
      expect(errorsOf({ $ref }, 1, { schemas }), $ref).toHaveLength(1);
      expect(errorsOf({ $ref }, "a", { schemas }), $ref).toEqual([]);
    }
    expect(problemsOf({ $ref: "https://example.com/given#y" }, { schemas })).toHaveLength(1);
  });

  it("are equal when only the case of the host or a dot segment is different", () => {
    for (const key of ["HTTPS://Example.COM/a", "https://example.com/b/../a", "https://example.com/./a"]) {
      for (const $ref of ["https://example.com/a", "https://EXAMPLE.com/a", "https://example.com/c/../a"]) expect(errorsOf({ $ref }, 1, { schemas: { [key]: { type: "string" } } }), `${key} ${$ref}`).toHaveLength(1);
    }
    // The case of a path and of a user name counts.
    expect(problemsOf({ $ref: "https://example.com/A" }, { schemas: { "https://example.com/a": true } })).toHaveLength(1);
    expect(problemsOf({ $ref: "https://Me@example.com/a" }, { schemas: { "https://me@example.com/a": true } })).toHaveLength(1);
  });

  it("have a problem for two equal keys, and for a key with a fragment", () => {
    expect(problemsOf(true, { schemas: { "https://example.com/a": {}, "https://EXAMPLE.com/a": {} } })).toMatchObject([{ problem: "two schemas have the address https://example.com/a" }]);
    const problems = problemsOf(true, { schemas: { "https://example.com/a#b": true } });
    expect(problems).toMatchObject([{ document: "https://example.com/a#b", keyword: "schemas" }]);
    expect(problems[0]?.problem).toContain("fragment");
  });

  it("have a problem for a bad escape in a JSON Pointer", () => {
    for (const $ref of ["#/$defs/a~2", "#/$defs/a~"]) expect(problemsOf({ $ref, $defs: { "a~2": true, "a~": true } }), $ref).toMatchObject([{ pointer: "/$ref", keyword: "$ref" }]);
    expect(problemsOf({ $ref: "#/$defs/a~0~1", $defs: { "a~/": true } })).toEqual([]);
  });

  it("have one function for the text of a pointer", () => {
    fc.assert(fc.property(fc.array(fc.oneof(fc.string(), fc.nat())), (path) => pointerText(path) === formatPointer(path)));
  });
});

describe("a loop of the schema", () => {
  it("is not in then or else with no if, because they have no effect there", () => {
    for (const schema of [{ then: { $ref: "#" } }, { else: { $ref: "#" } }]) expect(errorsOf(schema, 1)).toEqual([]);
    expect(problemsOf({ if: true, then: { $ref: "#" } })).toHaveLength(1);
    expect(problemsOf({ if: true, else: { $ref: "#" } })).toHaveLength(1);
    expect(problemsOf({ if: { $ref: "#" } })).toHaveLength(1);
  });

  it("has the place and the name of the keyword that closes it", () => {
    const places = (schema: unknown, options?: SchemaOptions): unknown => problemsOf(schema, options).map(({ document, pointer, keyword }) => [document, pointer, keyword]);
    expect(places({ $ref: "#" })).toEqual([["", "/$ref", "$ref"]]);
    expect(places({ $dynamicRef: "#" })).toEqual([["", "/$dynamicRef", "$dynamicRef"]]);
    expect(places({ properties: { a: { not: { $ref: "#/properties/a" } } } })).toEqual([["", "/properties/a/not/$ref", "$ref"]]);
    expect(places({ dependentSchemas: { "a/b": { $ref: "#" } } })).toEqual([["", "/dependentSchemas/a~1b/$ref", "$ref"]]);
    expect(places({ $ref: "https://example.com/a" }, { schemas: { "https://example.com/a": { $ref: "https://example.com/a" } } })).toEqual([["https://example.com/a", "/$ref", "$ref"]]);
  });

  it("shows next to the other problems of the schema", () => {
    expect(problemsOf({ minLength: -1, allOf: [{ $ref: "#" }] }).map(({ keyword }) => keyword)).toEqual(["minLength", "$ref"]);
  });
});

describe("a loop of the value", () => {
  // A value that holds itself, and schemas that follow it with no end.
  const LOOP: Record<string, unknown> = {};
  LOOP["a"] = LOOP;
  const FOLLOW = { $ref: "#/$defs/follow" };
  const $defs = { follow: { properties: { a: FOLLOW } } };

  it.each([
    ["$ref", { $ref: "#/$defs/follow" }],
    ["not", { not: FOLLOW }],
    ["not of not", { not: { not: FOLLOW } }],
    ["if", { if: FOLLOW, then: true, else: true }],
    ["oneOf", { oneOf: [FOLLOW, true] }],
    ["anyOf", { anyOf: [FOLLOW, false] }],
  ])("refuses the value under %s", (_, schema) => {
    for (const errors of ["all", "first"] as const) {
      const found = errorsOf({ ...schema, $defs }, LOOP, { errors });
      expect(found.some(({ expected }) => expected === "a check that ends, but the schema and the value make a loop")).toBe(true);
    }
  });

  it("refuses a list that contains itself", () => {
    const list: unknown[] = [];
    list.push(list);
    expect(errorsOf({ contains: { $ref: "#/$defs/all" }, minContains: 0, $defs: { all: { items: { $ref: "#/$defs/all" } } } }, list)).not.toEqual([]);
  });

  it("does not refuse a value with no loop in these places", () => {
    const value = { a: { a: {} } };
    expect(errorsOf({ oneOf: [FOLLOW, false], if: FOLLOW, then: true, else: false, not: { not: FOLLOW }, $defs }, value)).toEqual([]);
  });
});

describe("the names of a schema", () => {
  it("count one time when required, dependentRequired or type has one name two times", () => {
    expect(wordsOf({ required: ["a", "a", "b"] }, {})).toEqual(["a value", "a value"]);
    expect(errorsOf({ dependentRequired: { a: ["b", "b"] } }, { a: 1 })).toHaveLength(1);
    expect(wordsOf({ type: ["string", "null", "string"] }, 1)).toEqual(["string or null"]);
  });

  it("give a text when enum has no value", () => {
    expect(wordsOf({ enum: [] }, 1)).toEqual(["no value"]);
  });
});

describe("the words of an error", () => {
  it.each([
    [{ minItems: 1 }, [], "1 item or more"],
    [{ minItems: 2 }, [], "2 items or more"],
    [{ maxItems: 0 }, [1], "0 items or fewer"],
    [{ minProperties: 1 }, {}, "1 field or more"],
    [{ minLength: 1 }, "", "a text of 1 character or more"],
    [{ contains: true }, [], "1 item or more that the schema of contains accepts"],
  ])("have the right form of the noun for %j", (schema, value, words) => {
    expect(wordsOf(schema, value)).toEqual([words]);
  });

  it("have the right form of the noun for each limit", () => {
    expect(wordsOf({ items: { $ref: "#" } }, [[[1]]], { maxDepth: 2 })).toEqual(["a check of 2 levels or fewer"]);
    expect(wordsOf({ items: {} }, [1], { maxSteps: 1 })).toEqual(["a check of 1 step or fewer"]);
    expect(wordsOf({ items: false }, [1, 2], { maxErrors: 1 }).at(-1)).toBe("a check of 1 error or fewer");
    expect(problemsOf({ not: {} }, { maxDepth: 1 })).toMatchObject([{ problem: "the schema has more than 1 level" }]);
  });

  it("show a pattern as the schema writes it, and no long pattern", () => {
    expect(wordsOf({ pattern: "^a/b$" }, "c")).toEqual(["a text that matches ^a/b$"]);
    expect(wordsOf({ pattern: `^${"a".repeat(58)}$` }, "c")).toEqual([`a text that matches ^${"a".repeat(58)}$`]);
    expect(wordsOf({ pattern: `^${"a".repeat(59)}$` }, "c")).toEqual(["a text that matches the pattern of the schema"]);
  });

  it("tell that propertyNames refuses the name of the field, not its value", () => {
    expect(wordsOf({ propertyNames: { pattern: "^a" } }, { b: "a" })).toEqual(["a field name: a text that matches ^a"]);
    expect(wordsOf({ propertyNames: { anyOf: [{ maxLength: 1 }, { const: "abc" }] } }, { ab: 1 })).toEqual([
      "a field name: a text of 1 character or fewer",
      'a field name: "abc"',
      "a field name: a value that a schema of anyOf accepts",
    ]);
  });
});

describe("the decoder of a schema with anyOf or oneOf", () => {
  const decode = (schema: unknown, value: unknown): unknown => {
    const result = schemaDecoder(checkerOf(schema))(value);
    return result.tag === "err" ? [formatPointer(result.error.path), result.error.expected] : result.value;
  };

  it("names each permitted value of one place", () => {
    for (const word of ["anyOf", "oneOf"]) {
      expect(decode({ [word]: [{ type: "string" }, { type: "null" }] }, 1)).toEqual(["", "string or null"]);
      expect(decode({ properties: { a: { [word]: [{ const: "x" }, { const: "y" }, { const: "x" }] } } }, { a: 1 })).toEqual(["/a", '"x" or "y"']);
      expect(decode({ [word]: [false, { type: "null" }] }, 1)).toEqual(["", "null"]);
    }
  });

  it("gives the error of the schema that read the most of the value", () => {
    const shape = (kind: string): unknown => ({ properties: { kind: { const: kind }, at: { properties: { x: { type: "number" } } } }, required: ["kind"] });
    expect(decode({ anyOf: [{ type: "string" }, shape("a")] }, { kind: "a", at: { x: "1" } })).toEqual(["/at/x", "number"]);
  });

  it("gives a short text when the permitted values are too many", () => {
    expect(decode({ anyOf: Array.from({ length: 60 }, (_, index) => ({ const: `value ${index}` })) }, 1)).toEqual(["", "a value that a schema of anyOf accepts"]);
  });

  it("gives the error of oneOf when two schemas accept the value", () => {
    expect(decode({ oneOf: [true, { type: "number" }, { type: "string" }] }, 1)).toEqual(["", "a value that only one schema of oneOf accepts"]);
  });

  it("gives the value when a later schema accepts it", () => {
    expect(decode({ anyOf: [{ type: "string" }, { type: "number" }] }, 1)).toBe(1);
  });
});

describe("the work of a check", () => {
  it("stops a schema of anyOf at its first bad item when a later schema accepts the value", () => {
    const numbers = Array.from({ length: 1_000 }, (_, index) => index);
    for (const word of ["anyOf", "oneOf"]) {
      const schema = { [word]: [{ items: { type: "string" } }, { items: { type: "number" } }] };
      // The good schema needs 1,000 steps. A second full read of the list is above the limit.
      expect(errorsOf(schema, numbers, { maxSteps: 1_200 })).toEqual([]);
    }
  });

  it("finds a text or a number in an enum of 20,000 values in one step", () => {
    const schema = { enum: Array.from({ length: 20_000 }, (_, index) => (index % 2 === 0 ? index : `k${index}`)) };
    for (const value of [19_998, "k19999"]) expect(errorsOf(schema, value, { maxSteps: 2 })).toEqual([]);
    expect(wordsOf(schema, "no", { maxSteps: 2 })).toEqual(["one of the 20000 values of the schema"]);
  });
});

describe("the values of enum and const", () => {
  const sameBy = (schema: unknown, value: unknown): boolean => checkerOf(schema)(value).tag === "ok";

  it("are equal to a value exactly when the canonical JSON of both is equal", () => {
    const json = fc.letrec<{ value: unknown }>((tie) => ({
      value: fc.oneof({ depthSize: "small" }, fc.constantFrom(0, 1, "", "a", null, true), fc.array(tie("value"), { maxLength: 3 }), fc.dictionary(fc.constantFrom("a", "b", "c"), tie("value"), { maxKeys: 3 })),
    })).value;
    const seen = { same: 0, different: 0 };
    fc.assert(
      fc.property(json, json, (a, b) => {
        const same = canonicalJson(a) === canonicalJson(b);
        seen[same ? "same" : "different"]++;
        expect(sameBy({ const: a }, b)).toBe(same);
        expect(sameBy({ enum: [a] }, b)).toBe(same);
        expect(sameBy({ uniqueItems: true }, [a, b])).toBe(!same);
        expect(sameBy({ const: a }, JSON.parse(canonicalJson(a)))).toBe(true);
      }),
      { numRuns: 3_000 },
    );
    expect(Math.min(seen.same, seen.different)).toBeGreaterThan(50);
  }, 60_000);

  it("are not equal when only the length of a list is different", () => {
    for (const [a, b] of [[[1], [1, 2]], [[1, 2], [1]], [[], [1]], [[[1]], [[1, 2]]]] as const) {
      expect(sameBy({ const: a }, b)).toBe(false);
      expect(sameBy({ enum: [a] }, b)).toBe(false);
      expect(sameBy({ uniqueItems: true }, [a, b])).toBe(true);
    }
  });

  it("keep the rules for the numbers that are not in JSON", () => {
    expect(sameBy({ enum: [NaN] }, NaN)).toBe(false);
    expect(sameBy({ const: NaN }, NaN)).toBe(false);
    expect(sameBy({ enum: [0] }, -0)).toBe(true);
    expect(sameBy({ enum: [-0] }, 0)).toBe(true);
  });

  it("have a problem under the rule json for a value that JSON does not have, and no exception", () => {
    for (const [value, pointer] of [[1n, ""], [{ a: [1n] }, " at /a/0"], [NaN, ""], [undefined, ""], [new Date(0), ""], [[Symbol("a")], " at /0"]] as const) {
      const constant = problemsOf({ const: value }, { values: "json" });
      expect(constant).toMatchObject([{ pointer: "/const", keyword: "const" }]);
      expect(constant[0]?.problem).toContain(`JSON does not have the value${pointer}: `);
      expect(problemsOf({ enum: [1, value] }, { values: "json" })).toMatchObject([{ pointer: "/enum", keyword: "enum" }]);
      // With the rule any, the checker compares the value as it is, and the text of its error does not throw.
      expect(checkSchema({ const: value }, "b").tag).toBe("err");
    }
  });

  it("have a problem for a bad value below each limit of the check, and in a deep constant", () => {
    expect(problemsOf({ const: [[[NaN]]] }, { values: "json", maxDepth: 2 })).toMatchObject([{ keyword: "const", problem: "JSON does not have the value at /0/0/0: it is not a finite number" }]);
    let deep: unknown = NaN;
    for (let level = 0; level < 20_000; level++) deep = [deep];
    expect(problemsOf({ enum: [deep] }, UNTRUSTED_OPTIONS)).toMatchObject([{ keyword: "enum" }]);
    // A record at two places has one read, and each bad value has its own place.
    const shared = { a: 1 };
    expect(problemsOf({ const: [shared, shared, { b: undefined }] }, { values: "json" })[0]?.problem).toContain(" at /2/b: ");
  });

  it("do not run without an end when a constant holds itself", () => {
    const loop: unknown[] = [];
    loop.push(loop);
    expect(problemsOf({ const: loop }, { values: "json" })).toEqual([]);
    expect(errorsOf({ const: loop }, [1], UNTRUSTED_OPTIONS)).not.toEqual([]);
  });
});

describe("a value that JSON does not have", () => {
  const TYPES = ["null", "boolean", "object", "array", "number", "string", "integer"] as const;
  // Each kind of value, and the types that accept it under the rule `any`.
  const VALUES: readonly (readonly [name: string, value: unknown, types: readonly string[]])[] = [
    ["undefined", undefined, []],
    ["NaN", NaN, []],
    ["Infinity", Infinity, []],
    ["-Infinity", -Infinity, []],
    ["a bigint", 1n, []],
    ["a symbol", Symbol("a"), []],
    ["a function", () => 1, []],
    ["a Date", new Date(0), ["object"]],
    ["a Map", new Map(), ["object"]],
    ["an instance", new (class Point {})(), ["object"]],
  ];

  it.each(VALUES)("has one row for each type: %s", (_, value, types) => {
    for (const type of TYPES) expect([type, errorsOf({ type }, value).length === 0]).toEqual([type, types.includes(type)]);
  });

  it.each(VALUES)("is refused by each type under the rule json: %s", (_, value) => {
    for (const type of TYPES) expect([type, errorsOf({ type }, value, { values: "json" })]).toMatchObject([type, [{ keyword: "values" }]]);
  });
});

describe("the private copies of arithmetic", () => {
  // The package has no runtime dependency, so it keeps small copies. The home of each one is the oracle here.
  it("multipleOf agrees with exact rationals on the decimal text of each number", () => {
    const decimal = fc.tuple(fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: -12, max: 12 })).map(([digits, exponent]) => Number(`${digits}e${exponent}`));
    const number = fc.oneof(decimal, fc.double({ noNaN: true, noDefaultInfinity: true }), fc.constantFrom(0, -0, Number.MAX_VALUE, Number.MIN_VALUE, Number.MAX_SAFE_INTEGER, 1e21, 1e-7));
    const pair = fc.oneof(
      fc.tuple(number, number),
      // A number that is near a multiple of the step, so the test sees both answers.
      fc.tuple(decimal, fc.integer({ min: -1000, max: 1000 })).map(([step, count]) => [Number((step * count).toPrecision(12)), step] as const),
    );
    const seen = { yes: 0, no: 0 };
    fc.assert(
      fc.property(pair, ([value, signed]) => {
        const step = Math.abs(signed);
        fc.pre(step > 0);
        const exact = isInteger(div(fromNumber(value), fromNumber(step)));
        seen[exact ? "yes" : "no"]++;
        expect(errorsOf({ multipleOf: step }, value)).toHaveLength(exact ? 0 : 1);
      }),
      { numRuns: 2_000 },
    );
    expect(Math.min(seen.yes, seen.no)).toBeGreaterThan(200);
  }, 60_000);

  it("the length of a text is the count of its code points", () => {
    fc.assert(
      fc.property(fc.string({ unit: fc.constantFrom("a", "é", "\u{1f600}", "\ud83d", "\ude00", "中") }), (text) => {
        const { length } = [...text];
        expect(errorsOf({ minLength: length, maxLength: length }, text)).toEqual([]);
        expect(errorsOf({ minLength: length + 1 }, text)).toHaveLength(1);
      }),
    );
  });
});

describe("cachedSchemaChecker", () => {
  it("gives one checker for one schema record and one record of options", () => {
    const schema = { type: "string" };
    const first = cachedSchemaChecker(schema);
    expect(cachedSchemaChecker(schema)).toBe(first);
    expect(cachedSchemaChecker(schema, UNTRUSTED_OPTIONS)).toBe(cachedSchemaChecker(schema, UNTRUSTED_OPTIONS));
    expect(cachedSchemaChecker(schema, UNTRUSTED_OPTIONS)).not.toBe(first);
    expect(cachedSchemaChecker({ type: "string" })).not.toBe(first);
    expect(first.tag === "ok" && first.value("a").tag).toBe("ok");
  });

  it("keeps the problems of a bad schema, and accepts a boolean schema", () => {
    const bad = { type: "text" };
    expect(cachedSchemaChecker(bad)).toBe(cachedSchemaChecker(bad));
    expect(cachedSchemaChecker(bad).tag).toBe("err");
    expect(cachedSchemaChecker(true).tag).toBe("ok");
    expect(cachedSchemaChecker("text").tag).toBe("err");
  });
});

it("gives a list of errors that is not empty, in the type too", () => {
  const result = checkerOf({ type: "string" })(1);
  if (result.tag === "ok") throw new Error("the value is bad");
  expectTypeOf(result.error).toEqualTypeOf<SchemaErrors>();
  expect(result.error[0].keyword).toBe("type");
});

describe("the work and the order of the errors of anyOf and oneOf", () => {
  // A value that counts each read of its field `a`.
  const counter = (): { readonly value: unknown; readonly reads: () => number } => {
    let reads = 0;
    return {
      value: {
        get a(): string {
          reads++;
          return "x";
        },
      },
      reads: () => reads,
    };
  };

  it.each(["anyOf", "oneOf"])("reads a bad value one time for the last schema of %s, and two times for each other schema", (word) => {
    const bad = { properties: { a: { type: "number" } } };
    const readsOf = (schemas: readonly unknown[]): number => {
      const { value, reads } = counter();
      expect(checkerOf({ [word]: schemas })(value).tag).toBe("err");
      return reads();
    };
    expect(readsOf([bad])).toBe(1);
    expect(readsOf([{ type: "string" }, bad])).toBe(1);
    expect(readsOf([bad, bad, bad])).toBe(5);
  });

  it("gives the errors of each schema in the order of the schemas, and then its own error, for each limit", () => {
    const leaf = fc.constantFrom<unknown>({ type: "string" }, false, { type: "array", items: { type: "string" } }, { items: { minimum: 9 } }, { maxItems: 1, items: false });
    const word = fc.constantFrom("anyOf", "oneOf");
    const union = (part: fc.Arbitrary<unknown>): fc.Arbitrary<Readonly<Record<string, readonly unknown[]>>> => fc.tuple(word, fc.array(part, { minLength: 1, maxLength: 3 })).map(([name, parts]) => ({ [name]: parts }));
    fc.assert(
      fc.property(union(fc.oneof(leaf, union(leaf))), fc.integer({ min: 1, max: 12 }), (schema, maxErrors) => {
        const value = [1, 2, 3];
        const [[name, parts]] = Object.entries(schema) as [[string, readonly unknown[]]];
        const each = parts.flatMap((part, index) =>
          errorsOf(part, value).map((error) => `/${name}/${index}${part === false ? "" : error.schemaPointer} ${error.pointer}`),
        );
        const all = [...each, `/${name} `];
        const given = errorsOf(schema, value, { maxErrors }).map((error) => `${error.schemaPointer} ${error.pointer}`);
        expect(given.slice(0, maxErrors)).toEqual(all.slice(0, maxErrors));
        expect(given.length).toBe(Math.min(all.length, maxErrors + 1));
      }),
    );
  });
});

describe("the end of the stack", () => {
  // A getter throws the exception that each engine gives at the end of its stack. V8 and JavaScriptCore have a RangeError,
  // and SpiderMonkey has an InternalError. The checker gives the error of `maxDepth` for both, and it hides no other one.
  const check = checkerOf({ properties: { a: { type: "string" } } });
  const thrown = (reason: Error): unknown => ({
    get a(): string {
      throw reason;
    },
  });

  it.each([new RangeError("Maximum call stack size exceeded"), Object.assign(new Error("too much recursion"), { name: "InternalError" })])("gives the error of maxDepth for %s", (reason) => {
    const result = check(thrown(reason));
    expect(result.tag === "err" && result.error.map((error) => error.keyword)).toEqual(["maxDepth"]);
  });

  it.each([new RangeError("a bad value"), new Error("call stack")])("does not catch %s", (reason) => {
    expect(() => check(thrown(reason))).toThrow(reason);
  });
});
