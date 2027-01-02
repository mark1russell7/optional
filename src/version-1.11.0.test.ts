// With no options, the checker gives the results of version 1.11.0, but for the differences that `sameForm` and the
// generators name. schema-edges.test.ts has a test of each difference. test/version-1.11.0/README.md tells where that
// build is from.
import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { schemaChecker, type SchemaOptions } from "./schema.ts";

type Read = typeof schemaChecker;
const { schemaChecker: last } = (await import(new URL("../test/version-1.11.0/schema.js", import.meta.url).href)) as { readonly schemaChecker: Read };

/** The problems of a schema, or the result of each value. */
function resultsOf(read: Read, schema: unknown, values: readonly unknown[], options: SchemaOptions = {}): unknown {
  const checker = read(schema, options);
  return checker.tag === "err" ? checker : values.map((value) => checker.value(value));
}

interface Entry {
  readonly keyword: string;
  readonly expected?: string;
  readonly problem?: string;
}
const isLoop = (entry: Entry): boolean => entry.problem?.startsWith("the schema refers to itself") === true;

/** The errors or the problems in the form that the two versions share. Version 1.11.0 wrote `1 items` for one item. */
function entriesOf(entries: readonly Entry[]): readonly Entry[] {
  // Version 1.11.0 looked for a loop only in a schema with no other problem, and it gave the place where the loop starts.
  const loops = entries.every(isLoop) ? entries.length : 0;
  const others = entries.filter((entry) => !isLoop(entry)).map((entry) => {
    if (entry.expected === undefined) return entry;
    const words = entry.expected.replace(/^a field name: /, "").replace(/\b1 (item|field|character)s?\b/, "1 $1").replace("one of the 1 values", "the one value");
    return { ...entry, expected: words === "one of " ? "no value" : words };
  });
  return loops === 0 ? others : [{ keyword: "$ref", problem: `${loops} loops` }];
}

/** The results of `resultsOf` in the form that the two versions share. */
function sameForm(results: unknown): unknown {
  if (Array.isArray(results)) return results.map(sameForm);
  const result = results as { readonly tag: "ok" } | { readonly tag: "err"; readonly error: readonly Entry[] };
  return result.tag === "ok" ? result : { tag: "err", error: entriesOf(result.error) };
}

const SUITE = new URL("../test/json-schema-suite/tests/", import.meta.url);
interface SuiteCase {
  readonly description: string;
  readonly schema: unknown;
  readonly externalSchemas?: Readonly<Record<string, unknown>>;
  readonly tests: readonly { readonly data: unknown }[];
}

// The comparisons read many schemas, and each run counts, not its time. A slow computer thus needs a longer clock.
const CLOCK_MS = 120_000;

describe("the results of version 1.11.0", () => {
  const files = readdirSync(SUITE, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".json"));

  it("have a suite to read", () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it.each(files)("hold for the official suite: %s", (file) => {
    for (const { description, schema, externalSchemas, tests } of (JSON.parse(readFileSync(new URL(file, SUITE), "utf8")) as { tests: SuiteCase[] }).tests) {
      const options = externalSchemas === undefined ? {} : { schemas: externalSchemas };
      const values = tests.map((test) => test.data);
      expect(sameForm(resultsOf(schemaChecker, schema, values, options)), description).toEqual(sameForm(resultsOf(last, schema, values, options)));
    }
  });

  it("hold for random schemas and values, with each error and each problem", () => {
    const count = fc.integer({ min: -1, max: 3 });
    const name = fc.constantFrom("a", "b", "c/d");
    const { schema, value } = fc.letrec<{ schema: unknown; value: unknown }>((tie) => {
      const list = fc.array(tie("schema"), { maxLength: 3 });
      const fields = fc.dictionary(name, tie("schema"), { maxKeys: 2 });
      return {
        value: fc.oneof({ depthSize: "small" }, fc.constantFrom(0, 1, 2.5, 4, "", "a", "bb", "ccc", null, true, false), fc.array(tie("value"), { maxLength: 4 }), fc.dictionary(name, tie("value"), { maxKeys: 3 })),
        schema: fc.oneof(
          { depthSize: "small", withCrossShrink: true },
          fc.boolean(),
          fc.record(
            {
              type: fc.oneof(fc.constantFrom("null", "boolean", "object", "array", "number", "string", "integer", "text"), fc.uniqueArray(fc.constantFrom("null", "object", "array", "string", "integer"), { maxLength: 3 })),
              enum: fc.array(tie("value"), { maxLength: 3 }), const: tie("value"),
              minLength: count, maxLength: count, pattern: fc.constantFrom("a", "^b+$", "("),
              minimum: count, maximum: count, exclusiveMinimum: count, exclusiveMaximum: count, multipleOf: fc.constantFrom(0, 0.5, 2),
            },
            { requiredKeys: [] },
          ),
          fc.record(
            {
              prefixItems: list, items: tie("schema"), contains: tie("schema"), minContains: count, maxContains: count, unevaluatedItems: tie("schema"),
              minItems: count, maxItems: count, uniqueItems: fc.boolean(), allOf: list,
            },
            { requiredKeys: [] },
          ),
          fc.record(
            {
              properties: fields, patternProperties: fc.dictionary(fc.constantFrom("^a", "b", "("), tie("schema"), { maxKeys: 2 }), additionalProperties: tie("schema"), unevaluatedProperties: tie("schema"),
              propertyNames: tie("schema"), minProperties: count, maxProperties: count, required: fc.uniqueArray(name, { maxLength: 2 }), dependentRequired: fc.dictionary(name, fc.uniqueArray(name, { maxLength: 2 }), { maxKeys: 2 }), dependentSchemas: fields,
            },
            { requiredKeys: [] },
          ),
          fc.record(
            {
              $defs: fields, $ref: fc.constantFrom("#", "#/$defs/a", "#/$defs/c~1d", "#x"), $anchor: fc.constantFrom("x", "1"),
              anyOf: list, oneOf: list, not: tie("schema"), if: tie("schema"), then: tie("schema"), else: tie("schema"), unevaluatedProperties: tie("schema"), properties: fields,
            },
            { requiredKeys: [] },
          ).map((one) => ("if" in one ? one : { ...one, ...("then" in one ? { then: true } : {}), ...("else" in one ? { else: true } : {}) })), // Version 1.11.0 found a loop also through a `then` with no `if`.
        ),
      };
    });
    const seen = { problems: 0, ok: 0, err: 0 };
    fc.assert(
      fc.property(schema, fc.array(value, { minLength: 1, maxLength: 6 }), (one, values) => {
        const results = resultsOf(schemaChecker, one, values);
        expect(sameForm(results)).toEqual(sameForm(resultsOf(last, one, values)));
        if (!Array.isArray(results)) seen.problems++;
        else for (const result of results as readonly { readonly tag: "ok" | "err" }[]) seen[result.tag]++;
      }),
      { numRuns: 3_000, seed: seedOf("optional/version-1.11.0") | 0 },
    );
    // The comparison reads each kind of result many times.
    expect(Math.min(seen.problems, seen.ok, seen.err)).toBeGreaterThan(500);
  }, CLOCK_MS);

  it("hold for random references that make loops, with the count of the loops", () => {
    const target = fc.constantFrom("#", "#/$defs/a", "#/$defs/b", "#/$defs/c");
    const refers = target.map(($ref) => ({ $ref }));
    const one = fc.oneof(refers, fc.record({ allOf: fc.array(refers, { minLength: 1, maxLength: 2 }), not: refers }, { requiredKeys: ["allOf"] }), refers.map((a) => ({ properties: { a }, items: a })), fc.constant({ type: "object" }));
    const seen = { loops: 0, none: 0 };
    fc.assert(
      fc.property(fc.record({ $defs: fc.record({ a: one, b: one, c: one }), properties: fc.record({ a: refers }) }), (schema) => {
        const results = resultsOf(schemaChecker, schema, [{ a: 1 }]);
        expect(sameForm(results)).toEqual(sameForm(resultsOf(last, schema, [{ a: 1 }])));
        seen[Array.isArray(results) ? "none" : "loops"]++;
      }),
      { numRuns: 1_000, seed: seedOf("optional/version-1.11.0/loops") | 0 },
    );
    expect(Math.min(seen.loops, seen.none)).toBeGreaterThan(100);
  }, CLOCK_MS);

  it.each([
    ["20,000 errors", { items: { type: "string" } }, Array.from({ length: 20_000 }, () => 1)],
    ["20,000 errors of a schema of anyOf", { anyOf: [{ items: { type: "string" } }, { type: "null" }] }, Array.from({ length: 20_000 }, () => 1)],
    ["more than 10,000,000 steps", { items: { allOf: Array.from({ length: 110 }, () => true) } }, Array.from({ length: 100_000 }, (_, index) => index)],
    ["2,000 different records", { uniqueItems: true }, Array.from({ length: 2_000 }, (_, index) => ({ a: { b: index } }))],
  ])("hold for %s", (_, schema, value) => {
    // `toEqual` is slow for a list of 20,000 records, so the test compares the texts.
    expect(JSON.stringify(resultsOf(schemaChecker, schema, [value])) === JSON.stringify(resultsOf(last, schema, [value]))).toBe(true);
  }, CLOCK_MS);

  it("hold for a schema of 20,000 problems", () => {
    const schema = { allOf: Array.from({ length: 20_000 }, () => 1) };
    expect(JSON.stringify(resultsOf(schemaChecker, schema, [])) === JSON.stringify(resultsOf(last, schema, []))).toBe(true);
  });

  it("hold for the deepest input of each kind that version 1.11.0 accepts", () => {
    // With the interpreter only, each run finds the same depth. The first releases of Node.js 22 need the flag for the types.
    const text = execFileSync(process.execPath, ["--no-opt", "--no-sparkplug", "--no-maglev", "--experimental-strip-types", fileURLToPath(new URL("../test/version-1.11.0/deepest.ts", import.meta.url))], { encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } });
    const depths = Object.entries(JSON.parse(text) as Readonly<Record<string, { readonly levels: number; readonly accepted: boolean }>>);
    expect(depths.length).toBeGreaterThan(20);
    expect(depths.filter(([, { accepted }]) => !accepted)).toEqual([]);
    // The search found a limit of each case: more than 100 levels, and less than its last try.
    expect(depths.filter(([, { levels }]) => levels < 100 || levels > 19_000)).toEqual([]);
  }, CLOCK_MS);
});
