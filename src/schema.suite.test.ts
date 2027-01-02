// The official JSON Schema Test Suite for draft 2020-12. test/json-schema-suite/README.md tells the source and the commit.
// Each test case of the dialect runs, or it is skipped with a reason of SKIP_FILES, SKIP_TAGS or SKIP_CASES.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatPointer } from "./read.ts";
import { schemaChecker } from "./schema.ts";

interface SuiteTest {
  readonly description: string;
  readonly data: unknown;
  readonly valid: boolean;
}

interface SuiteCase {
  readonly description: string;
  readonly compatibility?: string;
  readonly tags?: readonly string[];
  readonly schema: unknown;
  readonly externalSchemas?: Readonly<Record<string, unknown>>;
  readonly tests: readonly SuiteTest[];
}

const ROOT = new URL("../test/json-schema-suite/tests/", import.meta.url);

// The release of draft 2020-12 in the compatibility field of the suite.
const DIALECT = 2020;

/** The files of the suite that do not run, each with the reason. The folder does not hold them. */
const SKIP_FILES: Readonly<Record<string, string>> = {
  "vocabulary.json": "The checker has one dialect. A meta-schema with $vocabulary cannot change it (UNSUPPORTED_KEYWORDS).",
  "optional/cross-draft.json": "The checker has one dialect. A $ref to a schema of a different draft is a problem of the schema.",
  "optional/format-assertion.json": "The checker has one dialect. The format-assertion vocabulary needs $vocabulary (UNSUPPORTED_KEYWORDS).",
  "optional/format-regex.json": "Each case has the tag format-assertion. Draft 2020-12 makes format an annotation.",
  "optional/format-time.json": "Each case has the tag format-assertion. Draft 2020-12 makes format an annotation.",
};

/** The tags of a case that does not run, each with the reason. */
const SKIP_TAGS: Readonly<Record<string, string>> = {
  "format-assertion": "Draft 2020-12 makes format an annotation. The checker gives format no check.",
};

/** The cases that do not run, as `file: description`, each with the reason. */
const BIGNUM = "JSON.parse reads each number as an IEEE 754 double. The numbers of the case have more digits than a double holds.";

const SKIP_CASES: Readonly<Record<string, string>> = {
  "optional/bignum.json: maximum integer comparison": BIGNUM,
  "optional/bignum.json: minimum integer comparison": BIGNUM,
  "optional/bignum.json: float comparison with high precision": BIGNUM,
  "optional/bignum.json: float comparison with high precision on negative numbers": BIGNUM,
  "optional/bignum.json: enum comparison with high precision": BIGNUM,
  "optional/bignum.json: const comparison with high precision": BIGNUM,
  "optional/bignum.json: uniqueItems comparison with high precision": BIGNUM,
  "optional/dependencies-compatibility.json: single dependency": "dependencies is not a keyword of draft 2020-12. Use dependentRequired.",
  "optional/dependencies-compatibility.json: empty dependents": "dependencies is not a keyword of draft 2020-12. Use dependentRequired.",
  "optional/dependencies-compatibility.json: multiple dependents required": "dependencies is not a keyword of draft 2020-12. Use dependentRequired.",
  "optional/dependencies-compatibility.json: dependencies with escaped characters": "dependencies is not a keyword of draft 2020-12. Use dependentRequired and dependentSchemas.",
  "optional/dependencies-compatibility.json: single schema dependency": "dependencies is not a keyword of draft 2020-12. Use dependentSchemas.",
  "optional/dependencies-compatibility.json: boolean subschemas": "dependencies is not a keyword of draft 2020-12. Use dependentSchemas.",
  "optional/dependencies-compatibility.json: schema dependencies with escaped characters": "dependencies is not a keyword of draft 2020-12. Use dependentSchemas.",
};

// This function tells if a case applies to a release, with the algorithm of the README of the suite.
function compatible(compatibility: string | undefined, release: number): boolean {
  if (compatibility === undefined) return true;
  let valid = true;
  for (const part of compatibility.split(",")) {
    const match = /^(<=|=)?(\d+)$/.exec(part.trim());
    if (match === null) throw new Error(`a compatibility of the suite has the unknown form ${compatibility}`);
    const version = Number(match[2]);
    valid = match[1] === "<=" ? release <= version : match[1] === "=" ? release === version : release >= version;
    if (release <= version) break;
  }
  return valid;
}

function filesIn(folder: URL, prefix = ""): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? filesIn(new URL(`${entry.name}/`, folder), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]))
    .filter((name) => name.endsWith(".json"))
    .sort();
}

const files = filesIn(ROOT);

describe("the folder of the suite", () => {
  it("holds no file of SKIP_FILES", () => {
    expect(files.filter((file) => Object.hasOwn(SKIP_FILES, file))).toEqual([]);
  });

  it("has each case of SKIP_CASES", () => {
    const names = new Set(files.flatMap((file) => (JSON.parse(readFileSync(new URL(file, ROOT), "utf8")) as { tests: SuiteCase[] }).tests.map((c) => `${file}: ${c.description}`)));
    expect(Object.keys(SKIP_CASES).filter((name) => !names.has(name))).toEqual([]);
  });
});

for (const file of Object.keys(SKIP_FILES)) describe.skip(`${file} (skip: ${SKIP_FILES[file]})`, () => it("does not run", () => undefined));

for (const file of files) {
  const cases = (JSON.parse(readFileSync(new URL(file, ROOT), "utf8")) as { tests: SuiteCase[] }).tests.filter((c) => compatible(c.compatibility, DIALECT));
  describe(file, () => {
    for (const suiteCase of cases) {
      const reason = SKIP_CASES[`${file}: ${suiteCase.description}`] ?? suiteCase.tags?.map((tag) => SKIP_TAGS[tag]).find((text) => text !== undefined);
      if (reason !== undefined) {
        describe.skip(`${suiteCase.description} (skip: ${reason})`, () => it("does not run", () => undefined));
        continue;
      }
      describe(suiteCase.description, () => {
        const checker = schemaChecker(suiteCase.schema, suiteCase.externalSchemas === undefined ? {} : { schemas: suiteCase.externalSchemas });
        it("reads the schema with no problem", () => {
          expect(checker.tag === "err" ? checker.error : []).toEqual([]);
        });
        it("gives the first of all errors in the mode first", () => {
          const first = schemaChecker(suiteCase.schema, { errors: "first", ...(suiteCase.externalSchemas === undefined ? {} : { schemas: suiteCase.externalSchemas }) });
          if (checker.tag === "err" || first.tag === "err") throw new Error("the schema has a problem");
          for (const { data } of suiteCase.tests) {
            const [all, one] = [checker.value(data), first.value(data)];
            expect(one).toEqual(all.tag === "ok" ? all : { tag: "err", error: all.error.slice(0, 1) });
          }
        });
        for (const test of suiteCase.tests) {
          it(test.description, () => {
            if (checker.tag === "err") throw new Error("the schema has a problem");
            const result = checker.value(test.data);
            expect(result.tag).toBe(test.valid ? "ok" : "err");
            if (result.tag === "err") {
              expect(result.error.length).toBeGreaterThan(0);
              for (const error of result.error) expect(error.pointer).toBe(formatPointer(error.path));
            }
          });
        }
      });
    }
  });
}
