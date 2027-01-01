import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { checkSchema, schemaChecker, schemaDecoder, UNTRUSTED_OPTIONS, type SchemaChecker, type SchemaError, type SchemaOptions, type SchemaProblem } from "./schema.ts";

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

/** A list in a list, `levels` times. */
function nested(levels: number): unknown[] {
  let value: unknown[] = [];
  for (let level = 1; level < levels; level++) value = [value];
  return value;
}

/** A schema with `levels` references, where each one refers two times to the next one. The last one is `last`. */
function doubled(levels: number, last: unknown): unknown {
  const defs: Record<string, unknown> = { [`a${levels}`]: last };
  for (let level = 0; level < levels; level++) defs[`a${level}`] = { allOf: [{ $ref: `#/$defs/a${level + 1}` }, { $ref: `#/$defs/a${level + 1}` }] };
  return { $defs: defs, $ref: "#/$defs/a0" };
}

const LISTS = { type: "array", items: { $ref: "#" } };
const keywords = (errors: readonly SchemaError[]): readonly string[] => errors.map((error) => error.keyword);

describe("the rule for patterns", () => {
  const slow = "^(a+)+$";

  it("refuses a slow pattern when it reads the schema, with the place and the reason", () => {
    const problems = problemsOf({ properties: { a: { pattern: slow } }, patternProperties: { [slow]: true } }, { patterns: "linear" });
    expect(problems.map((problem) => [problem.pointer, problem.keyword])).toEqual([
      ["/properties/a/pattern", "pattern"],
      ["/patternProperties", "patternProperties"],
    ]);
    for (const { problem } of problems) expect(problem).toContain("a pattern with a linear time, but a repeat holds a part that can end at more than one character");
  });

  it("accepts each pattern when the options do not name the rule", () => {
    for (const options of [{}, { patterns: "any" }] as const) expect(checkerOf({ pattern: slow }, options)("aaa").tag).toBe("ok");
  });

  it("gives a checker for a fast pattern, also for a pattern of the old mode", () => {
    const check = checkerOf({ pattern: "^\\d+\\-\\d+$", patternProperties: { "^x-": { type: "string" } } }, { patterns: "linear" });
    expect(check("12-34").tag).toBe("ok");
    expect(check("12-").tag).toBe("err");
    expect(check({ "x-a": 1 }).tag).toBe("err");
  });

  it("applies to the documents of the option schemas", () => {
    expect(problemsOf({ $ref: "https://example.com/a" }, { patterns: "linear", schemas: { "https://example.com/a": { pattern: slow } } })).toMatchObject([{ document: "https://example.com/a", keyword: "pattern" }]);
  });
});

it("refuses the value null of each option, because JSON text can hold it and null is not a limit", () => {
  const names = ["maxDepth", "maxSteps", "maxErrors", "patterns", "values", "errors", "unknown"];
  for (const name of names) expect(problemsOf(true, JSON.parse(`{"${name}":null}`) as SchemaOptions)).toMatchObject([{ document: "", pointer: "", keyword: name }]);
  // An option with the value undefined is an absent option.
  expect(problemsOf(true, Object.fromEntries(names.map((name) => [name, undefined])) as SchemaOptions)).toEqual([]);
});

it("names the limit of a comparison of two values that hold themselves, also with no options", () => {
  const [constant, value]: [unknown[], unknown[]] = [[], []];
  constant.push(constant);
  value.push(value);
  expect(errorsOf({ const: constant }, value)).toMatchObject([{ keyword: "maxDepth", expected: "a check of 100000 levels or fewer" }]);
  expect(errorsOf({ const: constant }, value, { maxDepth: 50 })).toMatchObject([{ keyword: "maxDepth", expected: "a check of 50 levels or fewer" }]);
});

describe("the limit of steps", () => {
  it("stops a schema that doubles its work at each reference", () => {
    const errors = errorsOf(doubled(18, true), "x", { maxSteps: 10_000 });
    expect(errors).toEqual([{ path: [], pointer: "", schemaPointer: "", keyword: "maxSteps", expected: "a check of 10000 steps or fewer", found: "string" }]);
  });

  /** A schema that a program made from shared records. Each level has the next one two times, below two relative addresses. */
  function shared(levels: number): Record<string, unknown> {
    let schema: Record<string, unknown> = { type: "string" };
    for (let level = 0; level < levels; level++) schema = { allOf: [{ $id: `p${level}/`, allOf: [schema] }, { $id: `q${level}/`, allOf: [schema] }] };
    return { $id: "https://example.com/", ...schema };
  }

  it("counts 1000 steps for each new read of a shared record, so the read of a schema ends too", () => {
    const problems = problemsOf(shared(14), UNTRUSTED_OPTIONS);
    expect(problems).toMatchObject([{ document: "", keyword: "maxSteps", problem: "the read of the schema has more than 10000000 steps, because it has shared records at too many addresses" }]);
    // The first read of a record is free, so a schema from JSON text never comes to the limit.
    expect(problemsOf(JSON.parse(JSON.stringify(shared(8))), { maxSteps: 1 })).toEqual([]);
  });

  it("reads a shared record again until the limit, and not one time more", () => {
    // One level: the record is at two addresses, so there is one new read.
    expect(problemsOf(shared(1), { maxSteps: 1000 })).toEqual([]);
    expect(problemsOf(shared(1), { maxSteps: 999 })).toMatchObject([{ pointer: "/allOf/1/allOf/0", keyword: "maxSteps" }]);
    // With no options, there is no limit.
    expect(checkerOf(shared(6))("a").tag).toBe("ok");
    expect(checkerOf(shared(6))(1).tag).toBe("err");
  });

  it("is 10,000,000 for untrusted input, which stops the same schema", () => {
    expect(UNTRUSTED_OPTIONS.maxSteps).toBe(10_000_000);
    expect(keywords(errorsOf(doubled(24, true), "x", UNTRUSTED_OPTIONS))).toEqual(["maxSteps"]);
  });

  it("gives the errors that the check found before the limit", () => {
    const errors = errorsOf({ $defs: (doubled(18, true) as { $defs: unknown }).$defs, prefixItems: [{ type: "number" }, { $ref: "#/$defs/a0" }] }, ["x", "x"], { maxSteps: 10_000 });
    expect(keywords(errors)).toEqual(["type", "maxSteps"]);
  });

  it("refuses the value, also when the check stops in a schema of not", () => {
    expect(keywords(errorsOf({ $defs: { a: true }, not: { not: { items: true } } }, Array.from({ length: 100 }, () => 1), { maxSteps: 50 }))).toEqual(["maxSteps"]);
  });

  it.each([
    ["the lists and the records of enum", { enum: Array.from({ length: 2_000 }, (_, index) => [index]) }, [-1]],
    ["the names of required", { required: Array.from({ length: 20_000 }, (_, index) => `k${index}`) }, { a: 1 }],
    ["the names of dependentRequired", { dependentRequired: { a: Array.from({ length: 20_000 }, (_, index) => `k${index}`) } }, { a: 1 }],
    ["the fields of a record", {}, Object.fromEntries(Array.from({ length: 20_000 }, (_, index) => [`k${index}`, 1]))],
    ["the characters that a pattern reads", { pattern: "a" }, "b".repeat(20_000)],
    ["the characters of minLength", { minLength: 15_000 }, "b".repeat(20_000)],
    ["the characters of maxLength", { maxLength: 15_000 }, "b".repeat(20_000)],
    ["the patterns of patternProperties", { patternProperties: Object.fromEntries(Array.from({ length: 1_500 }, (_, index) => [`^k${index}$`, true])) }, { b: 1 }],
    ["the fields that unevaluatedProperties reads", { properties: { a: true }, unevaluatedProperties: true }, Object.fromEntries(Array.from({ length: 5_000 }, (_, index) => [`k${index}`, 1]))],
    ["the items that unevaluatedItems reads", { unevaluatedItems: true }, Array.from({ length: 2_000 }, () => 1)],
    ["the parts of const", { const: Array.from({ length: 2_000 }, () => [1]) }, Array.from({ length: 2_000 }, () => [1])],
  ])("counts %s", (_, schema, value) => {
    expect(keywords(errorsOf(schema, value, { maxSteps: 1_000 }))).toContain("maxSteps");
  });

  it("counts the bound of a pattern with the rule linear", () => {
    // The bound of the pattern is larger than one read of the text, so the same limit stops the check before.
    const schema = { allOf: Array.from({ length: 10 }, () => ({ pattern: "a{0,20}b|a" })), patternProperties: { "a{0,20}b|a": true } };
    const text = "a".repeat(16_000);
    for (const value of [text, { [text]: 1 }]) {
      const rounds = typeof value === "string" ? schema : { allOf: Array.from({ length: 10 }, () => ({ patternProperties: schema.patternProperties })) };
      expect(errorsOf(rounds, value, { maxSteps: 15_000 })).toEqual([]);
      expect(keywords(errorsOf(rounds, value, { maxSteps: 15_000, patterns: "linear" }))).toEqual(["maxSteps"]);
    }
  });

  it("permits a list of 1,000,000 items of untrusted input", () => {
    expect(checkerOf({ type: "array", items: { type: "integer", minimum: 0 } }, UNTRUSTED_OPTIONS)(Array.from({ length: 1_000_000 }, (_, index) => index)).tag).toBe("ok");
  });
});

describe("the limit of levels", () => {
  it("gives a Result for a deep value, not an exception", () => {
    for (const levels of [2_000, 100_000]) {
      const errors = errorsOf(LISTS, nested(levels), UNTRUSTED_OPTIONS);
      expect(errors).toEqual([{ path: [], pointer: "", schemaPointer: "", keyword: "maxDepth", expected: "a check of 1000 levels or fewer", found: "array" }]);
    }
  });

  it("is exact: the last level passes, and one more does not", () => {
    // The first list is one level. Each list below it is two levels: the step into the item, and the reference.
    const check = checkerOf(LISTS, { maxDepth: 21 });
    expect(check(nested(11)).tag).toBe("ok");
    expect(check(nested(12))).toMatchObject({ error: [{ keyword: "maxDepth" }] });
  });

  it("permits 400 lists in a list of untrusted input", () => {
    expect(checkerOf(LISTS, UNTRUSTED_OPTIONS)(nested(400)).tag).toBe("ok");
  });

  it.each([
    ["const", { const: nested(20_000) }],
    ["enum", { enum: [1, nested(20_000)] }],
  ])("gives a Result for a deep value of %s", (_, schema) => {
    expect(errorsOf(schema, nested(20_000), UNTRUSTED_OPTIONS)).toMatchObject([{ keyword: "maxDepth", expected: "a check of 1000 levels or fewer" }]);
    // The text of an error does not read the deep value either.
    expect(errorsOf(schema, 2)).toHaveLength(1);
    // With no options, the comparison reads each level.
    expect(errorsOf(schema, nested(20_000))).toEqual([]);
    expect(errorsOf(schema, nested(20_001))).toHaveLength(1);
  });

  it("gives a Result for the items of uniqueItems that hold themselves", () => {
    const loop = (): unknown[] => {
      const list: unknown[] = [];
      list.push(list);
      return list;
    };
    expect(errorsOf({ uniqueItems: true }, [loop(), loop()], UNTRUSTED_OPTIONS)).toMatchObject([{ keyword: "maxDepth", expected: "a check of 1000 levels or fewer" }]);
    expect(errorsOf({ uniqueItems: true }, [loop(), loop()])).toMatchObject([{ keyword: "maxDepth" }]);
  });

  it("gives a problem for a deep schema", () => {
    let schema: unknown = true;
    for (let level = 0; level < 20_000; level++) schema = { not: schema };
    const [problem, ...more] = problemsOf(schema, UNTRUSTED_OPTIONS);
    expect(problem).toMatchObject({ keyword: "maxDepth", problem: "the schema has more than 1000 levels" });
    expect(more).toEqual([]);
    expect(problemsOf({ not: { not: { not: true } } }, { maxDepth: 3 })).toEqual([]);
    expect(problemsOf({ not: { not: { not: {} } } }, { maxDepth: 3 })).toMatchObject([{ keyword: "maxDepth", pointer: "/not/not/not" }]);
  });

  it("gives a Result for a long chain of references", () => {
    const count = 20_000;
    const defs = Object.fromEntries(Array.from({ length: count }, (_, index) => [`a${index}`, index === count - 1 ? true : { $ref: `#/$defs/a${index + 1}` }]));
    expect(keywords(errorsOf({ $defs: defs, $ref: "#/$defs/a0" }, 1, UNTRUSTED_OPTIONS))).toEqual(["maxDepth"]);
  });

  it.each([
    ["no option", {}],
    ["a limit that the stack does not hold", { maxDepth: 1_000_000 }],
  ])("gives a Result when the stack of the program is full, with %s", (_, options) => {
    const full = [{ keyword: "maxDepth", expected: "a check with fewer levels, because the stack of the program is full" }];
    expect(errorsOf(LISTS, nested(200_000), options)).toMatchObject(full);
    // The read of a schema does not use the stack, so it gives a checker. The check then finds the full stack.
    let schema: unknown = true;
    for (let level = 0; level < 200_000; level++) schema = { not: schema };
    expect(errorsOf(schema, 1, options)).toMatchObject(full);
    expect(errorsOf({ $defs: { a: schema } }, 1, options)).toEqual([]);
  });

  it("gives a problem when a getter of the schema fills the stack", () => {
    const again = (): unknown => again();
    expect(problemsOf(Object.defineProperty({}, "type", { enumerable: true, get: again }))).toMatchObject([{ keyword: "maxDepth", pointer: "" }]);
  });

  it("does not hide an exception of the value", () => {
    const value = Object.defineProperty({}, "a", { enumerable: true, get: () => { throw new RangeError("the date is out of range"); } });
    expect(() => checkerOf({ properties: { a: true } })(value)).toThrow("the date is out of range");
  });
});

describe("the limit of errors", () => {
  const texts = { type: "array", items: { type: "string" } };
  const numbers = (length: number): number[] => Array.from({ length }, () => 1);

  it("ends the list of errors with the name of the limit", () => {
    const errors = errorsOf(texts, numbers(100), { maxErrors: 3 });
    expect(errors.map((error) => [error.pointer, error.keyword])).toEqual([["/0", "type"], ["/1", "type"], ["/2", "type"], ["", "maxErrors"]]);
    expect(errors.at(-1)).toMatchObject({ path: [], schemaPointer: "", expected: "a check of 3 errors or fewer", found: "array" });
    // A list with as many errors as the limit is complete, so it has no error of the limit.
    expect(keywords(errorsOf(texts, numbers(3), { maxErrors: 3 }))).toEqual(["type", "type", "type"]);
    expect(keywords(errorsOf(texts, numbers(4), { maxErrors: 3 }))).toEqual(["type", "type", "type", "maxErrors"]);
  });

  it("is 10,000 for untrusted input", () => {
    expect(UNTRUSTED_OPTIONS.maxErrors).toBe(10_000);
    expect(errorsOf(texts, numbers(20_000), UNTRUSTED_OPTIONS)).toHaveLength(10_001);
    expect(errorsOf(doubled(16, { type: "number" }), "x", UNTRUSTED_OPTIONS)).toHaveLength(10_001);
  });

  it.each(["anyOf", "oneOf"])("gives a Result for the 300,000 errors of a schema of %s", (word) => {
    const errors = errorsOf({ [word]: [texts, { type: "null" }] }, numbers(300_000));
    expect(errors).toHaveLength(300_002);
    expect(errors.at(-1)?.keyword).toBe(word);
    expect(errorsOf({ [word]: [texts, { type: "null" }] }, numbers(300_000), UNTRUSTED_OPTIONS)).toHaveLength(10_001);
  });

  it("counts the errors of anyOf only when no schema accepts the value", () => {
    // Each item makes one error in the first schema, and the second schema accepts it. Then the last item is bad.
    const schema = { items: { anyOf: [{ type: "string" }, { type: "number" }] } };
    expect(checkerOf(schema, { maxErrors: 2 })(numbers(50)).tag).toBe("ok");
    expect(errorsOf(schema, [...numbers(50), null], { maxErrors: 5 }).map((error) => [error.pointer, error.keyword])).toEqual([["/50", "type"], ["/50", "type"], ["/50", "anyOf"]]);
    expect(errorsOf({ items: { oneOf: [{ type: "string" }, { type: "number" }] } }, [...numbers(50), null], { maxErrors: 5 })).toHaveLength(3);
  });

  it("gives the verdict of a schema after a full list", () => {
    const schema = { anyOf: [texts, { type: "array" }] };
    expect(checkerOf(schema, { maxErrors: 2 })(numbers(50)).tag).toBe("ok");
    expect(keywords(errorsOf({ anyOf: [texts, { type: "null" }] }, numbers(50), { maxErrors: 2 }))).toEqual(["type", "type", "maxErrors"]);
  });

  it("limits the problems of a schema", () => {
    const schema = { allOf: Array.from({ length: 50 }, () => 1) };
    const problems = problemsOf(schema, { maxErrors: 3 });
    expect(problems).toHaveLength(4);
    expect(problems[3]).toEqual({ document: "", pointer: "", keyword: "maxErrors", problem: "the schema has more than 3 problems" });
    expect(problemsOf(schema, { maxErrors: 50 })).toHaveLength(50);
  });
});

describe("the mode of the errors", () => {
  /** Records with a bad field `a`. The function counts the reads of the field. */
  const counted = (length: number): { readonly items: readonly unknown[]; readonly reads: () => number } => {
    let reads = 0;
    const items = Array.from({ length }, () => Object.defineProperty({}, "a", { enumerable: true, get: () => { reads++; return 1; } }));
    return { items, reads: () => reads };
  };
  const schema = { items: { properties: { a: { type: "string" } } } };

  it("stops at the first bad field", () => {
    const { items, reads } = counted(1_000);
    const errors = errorsOf(schema, items, { errors: "first" });
    expect(errors.map((error) => [error.pointer, error.keyword])).toEqual([["/0/a", "type"]]);
    expect(reads()).toBe(1);
  });

  it("gives each error by default", () => {
    const { items, reads } = counted(1_000);
    expect(errorsOf(schema, items)).toHaveLength(1_000);
    expect(reads()).toBe(1_000);
  });

  it("is the mode of a decoder, also of a checker that gives all errors", () => {
    const { items, reads } = counted(1_000);
    expect(schemaDecoder(checkerOf(schema))(items)).toEqual({ tag: "err", error: { path: [0, "a"], expected: "string", found: "number" } });
    expect(reads()).toBe(1);
    // A checker that a caller makes has no second mode, so the decoder uses it.
    const own: SchemaChecker = (value) => checkerOf(schema)(value);
    expect(schemaDecoder(own)([{ a: 2 }])).toMatchObject({ error: { path: [0, "a"] } });
  });
});

describe("the options", () => {
  it("have no limit by default, and the value Infinity is no limit", () => {
    for (const options of [{}, { maxDepth: Infinity, maxSteps: Infinity, maxErrors: Infinity }]) expect(errorsOf({ items: { type: "string" } }, Array.from({ length: 10_001 }, () => 1), options)).toHaveLength(10_001);
  });

  it("for untrusted input turn on the rule for patterns and each limit", () => {
    expect(UNTRUSTED_OPTIONS).toEqual({ values: "json", patterns: "linear", maxDepth: 1000, maxSteps: 10_000_000, maxErrors: 10_000 });
    expect(Object.isFrozen(UNTRUSTED_OPTIONS)).toBe(true);
    expect(problemsOf({ pattern: "^(a+)+$" }, UNTRUSTED_OPTIONS)).toMatchObject([{ keyword: "pattern" }]);
  });

  it.each([
    ["maxDepth", 0],
    ["maxSteps", 1.5],
    ["maxErrors", Number.NaN],
    ["maxErrors", "4"],
    ["patterns", "fast"],
    ["errors", "one"],
    ["values", "dates"],
    ["unknown", "refused"],
  ])("gives a problem for the option %s with the value %s", (name, value) => {
    const options = { [name]: value } as SchemaOptions;
    expect(problemsOf({}, options)).toMatchObject([{ document: "", pointer: "", keyword: name }]);
    expect(checkSchema({}, 1, options)).toMatchObject({ error: { tag: "schema", problems: [{ keyword: name }] } });
  });

  it("are data for checkSchema", () => {
    expect(checkSchema(LISTS, nested(5), { maxDepth: 3, maxSteps: 100, maxErrors: 1, errors: "first", patterns: "linear" })).toMatchObject({ error: { tag: "value", errors: [{ keyword: "maxDepth" }] } });
  });
});

describe("uniqueItems", () => {
  it("reads each of 10,000 records a small count of times", () => {
    // The gate counts reads, not time. A comparison of each record with each other record reads 50,000,000 times or more.
    let reads = 0;
    const items = Array.from({ length: 10_000 }, (_, index) => Object.defineProperty({}, "a", { enumerable: true, get: () => { reads++; return index; } }));
    expect(checkerOf({ uniqueItems: true })(items).tag).toBe("ok");
    expect(reads).toBeLessThanOrEqual(2 * items.length);
  });

  it("reads each of 10,000 texts a small count of times", () => {
    let reads = 0;
    const items = new Proxy(Array.from({ length: 10_000 }, (_, index) => `t${index}`), { get: (target, key, self) => { reads++; return Reflect.get(target, key, self) as unknown; } });
    expect(checkerOf({ uniqueItems: true }, { maxSteps: 1_000 })(items).tag).toBe("ok");
    expect(reads).toBeLessThanOrEqual(3 * items.length);
  });

  it("reads a value that holds one record many times a small count of times", () => {
    // Each level holds the level below two times, so a text of each part doubles at each level.
    let twice: unknown = [1];
    for (let level = 0; level < 50; level++) twice = [twice, twice];
    expect(checkerOf({ uniqueItems: true }, { maxSteps: 50_000 })([twice, [twice]]).tag).toBe("ok");
  });

  it("finds two equal items, and two different ones, below the parts that the text of an item holds", () => {
    const deep = (last: unknown): unknown => { let value = last; for (let level = 0; level < 200; level++) value = { a: value }; return value; };
    const wide = (last: unknown): unknown => [...Array.from({ length: 20_000 }, () => 1), last];
    for (const make of [deep, wide]) {
      expect(checkerOf({ uniqueItems: true })([make(1), make(2)]).tag).toBe("ok");
      expect(checkerOf({ uniqueItems: true })([make(1), make(2), make(1)]).tag).toBe("err");
    }
  });

  it("compares no two of 2,000 lists that have the same characters in a different division", () => {
    const items = Array.from({ length: 2_000 }, (_, index) => [",".repeat(index), ",".repeat(2_000 - index)]);
    expect(checkerOf({ uniqueItems: true }, { maxSteps: 400_000 })(items).tag).toBe("ok");
  });

  it("finds two equal records with a different order of the fields", () => {
    const check = checkerOf({ uniqueItems: true });
    expect(check([{ a: 1, b: [{ c: 1, d: 2 }] }, { b: [{ d: 2, c: 1 }], a: 1 }])).toMatchObject({ error: [{ keyword: "uniqueItems" }] });
    expect(check([{ a: 1, b: 2 }, { b: 1, a: 2 }]).tag).toBe("ok");
  });

  it("agrees with the comparison of each item with each other item", () => {
    const { value } = fc.letrec<{ value: unknown }>((tie) => ({
      value: fc.oneof({ depthSize: "small" }, fc.constantFrom(0, 1, "1", "", "a", "1:a", null, true), fc.array(tie("value"), { maxLength: 2 }), fc.dictionary(fc.constantFrom("a", "b", "1:a"), tie("value"), { maxKeys: 2, noNullPrototype: true })),
    }));
    const check = checkerOf({ uniqueItems: true });
    fc.assert(
      fc.property(fc.array(value, { maxLength: 5 }), (items) => {
        const same = items.some((item, index) => items.slice(0, index).some((other) => isDeepStrictEqual(other, item)));
        expect(check(items).tag).toBe(same ? "err" : "ok");
      }),
      { numRuns: 2_000, seed: seedOf("optional/unique-items") | 0 },
    );
  });

  it("keeps its verdict for values that JSON does not have", () => {
    const check = checkerOf({ uniqueItems: true });
    expect(check([[1], [1n]]).tag).toBe("ok");
    expect(check([[() => 1], [() => 2]]).tag).toBe("ok");
    expect(check([[Number.NaN], [Number.NaN]]).tag).toBe("ok");
    expect(check([[0], [-0]]).tag).toBe("err");
    expect(check([[undefined], [undefined]]).tag).toBe("err");
  });
});

describe("the words of an error", () => {
  it("do not hold a long value of the schema", () => {
    expect(errorsOf({ const: 1n }, 2)).toMatchObject([{ keyword: "const", expected: "the constant of the schema" }]);
    expect(errorsOf({ const: "a".repeat(61) }, 2)).toMatchObject([{ expected: "the constant of the schema" }]);
    expect(errorsOf({ enum: Array.from({ length: 70 }, () => 1) }, 2)).toMatchObject([{ expected: "one of the 70 values of the schema" }]);
    expect(errorsOf({ enum: [1, { a: [null] }] }, 2)).toMatchObject([{ expected: 'one of 1,{"a":[null]}' }]);
  });
});

describe("the root entry", () => {
  it("loads no other file, so the checker does not make it larger", () => {
    expect(readFileSync(new URL("../dist/index.js", import.meta.url), "utf8")).not.toMatch(/\bimport\b|\bfrom\s*"/);
  });
});
