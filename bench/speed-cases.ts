/**
 * The cases of the speed gate of this package: the typed reads of unknown values. Each case loads the code from a checkout, so one
 * script times the base commit and the head. The inputs have seeds, so each child gets the same values.
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { SpeedArm, SpeedCase } from "@mark1russell7/rigor-bench/speed-gate";
import { canonicalJson, random, sha256Hex } from "@mark1russell7/rigor-generators";

type Root = typeof import("../src/index.ts");
type Read = typeof import("../src/read.ts");
type Schema = typeof import("../src/schema.ts");

/** This function loads a built module of the package from the root of a checkout. Git keeps `dist/`, and CI examines that it is the build of `src/`. */
async function load<T>(root: string, file: string): Promise<T> {
  return (await import(pathToFileURL(join(root, "dist", file)).href)) as T;
}

/** This function gives the arm of a call. The hash is the hash of the result, so two children of one arm must give the same result. */
const armOf = (run: () => unknown): SpeedArm => ({ run, hash: sha256Hex(canonicalJson(run())) });

/** The values that are not records: a reader of unknown values gets them too. */
const OTHERS: readonly unknown[] = [null, "a text", 7, true, [1, 2], []];

/** This function gives `count` seeded values. Three of four are records with the fields of an event, and the rest are other values. */
export function valuesOf(count: number): unknown[] {
  const r = random("optional/speed/values");
  return Array.from({ length: count }, (_, at) =>
    at % 4 === 3 ? r.pick(OTHERS) : { id: `event-${at}`, count: r.int(0, 1000), open: r.int(0, 1) === 1, at: "2026-12-29T10:30:00Z", tags: ["a", `t${r.int(0, 9)}`], place: { name: `p${at}`, lat: r.int(-90, 90) } },
  );
}

/** This function gives seeded records with no other value, for the decoders. */
const recordsOf = (count: number): unknown[] => valuesOf(count).filter((_, at) => at % 4 !== 3);

/** The cases by id. Each case takes the root of a checkout of the repository. */
export const CASES: Readonly<Record<string, SpeedCase>> = {
  "keep the records of 100000 values": async (root) => {
    const { isRecord } = await load<Read>(root, "read.js");
    const values = valuesOf(100_000);
    // The filter is the form of the callers. The list is long, because on a short list the engine has two speeds for the same code.
    return armOf(() => values.filter((value) => isRecord(value)));
  },
  "read four fields of 2000 values": async (root) => {
    const { textOf, numberOf, booleanOf, recordOf } = await load<Read>(root, "read.js");
    const values = valuesOf(2000);
    return armOf(() => values.map((value) => [textOf(value, "id") ?? "", numberOf(value, "count") ?? -1, booleanOf(value, "open") ?? false, recordOf(value, "place") !== undefined]));
  },
  "read a list of texts of 2000 values": async (root) => {
    const { arrayOf, readText } = await load<Read>(root, "read.js");
    const values = valuesOf(2000);
    return armOf(() => values.map((value) => arrayOf(value, "tags", readText) ?? []));
  },
  "decode the fields of 1500 records": async (root) => {
    const { decodeArray, decodeBoolean, decodeFields, decodeNumber, decodeText, decodeTime } = await load<Read>(root, "read.js");
    const decode = decodeFields({ id: decodeText, count: decodeNumber, open: decodeBoolean, at: decodeTime, tags: decodeArray(decodeText), place: decodeFields({ name: decodeText, lat: decodeNumber }) });
    const records = recordsOf(2000);
    return armOf(() => records.map((record) => decode(record)));
  },
  "check 750 records against a JSON Schema": async (root) => {
    const { schemaChecker } = await load<Schema>(root, "schema.js");
    const text = { type: "string", minLength: 1 };
    const checker = schemaChecker({
      type: "object",
      properties: { id: text, count: { type: "integer", minimum: 0 }, open: { type: "boolean" }, tags: { type: "array", items: text }, place: { type: "object", properties: { name: text, lat: { type: "number", maximum: 80 } }, required: ["name"] } },
      required: ["id", "count"],
    });
    if (checker.tag === "err") throw new Error(`the schema of the case has a problem: ${canonicalJson(checker.error)}`);
    const records = recordsOf(1000);
    return armOf(() => records.map((record) => checker.value(record)));
  },
  "check that 1500 records are all different": async (root) => {
    const { schemaChecker } = await load<Schema>(root, "schema.js");
    const checker = schemaChecker({ uniqueItems: true });
    if (checker.tag === "err") throw new Error(`the schema of the case has a problem: ${canonicalJson(checker.error)}`);
    const records = recordsOf(2000);
    return armOf(() => checker.value(records).tag);
  },
  "check 2000 texts against an enum of 2000 names": async (root) => {
    const { schemaChecker } = await load<Schema>(root, "schema.js");
    const names = Array.from({ length: 2000 }, (_, at) => `name-${at}`);
    const checker = schemaChecker({ type: "array", items: { enum: names } });
    if (checker.tag === "err") throw new Error(`the schema of the case has a problem: ${canonicalJson(checker.error)}`);
    const texts = names.toReversed();
    return armOf(() => checker.value(texts).tag);
  },
  "check 1500 records against an anyOf that refuses each": async (root) => {
    const { schemaChecker } = await load<Schema>(root, "schema.js");
    const checker = schemaChecker({ anyOf: [{ type: "string" }, { type: "object", required: ["absent"] }] });
    if (checker.tag === "err") throw new Error(`the schema of the case has a problem: ${canonicalJson(checker.error)}`);
    const records = recordsOf(2000);
    return armOf(() => records.map((record) => checker.value(record).tag));
  },
  "decode a list of 1500 records with one key for each": async (root) => {
    const { decodeFields, decodeText, decodeUniqueList } = await load<Read>(root, "read.js");
    const decode = decodeUniqueList(decodeFields({ id: decodeText }), "events", ({ id }) => id);
    const records = recordsOf(2000);
    return armOf(() => decode(records).tag);
  },
  "collect 20000 results with 10000 errors": async (root) => {
    const { collectResults, err, ok } = await load<Root>(root, "index.js");
    const results = Array.from({ length: 20_000 }, (_, at) => (at % 2 === 0 ? ok(at) : err(at)));
    return armOf(() => collectResults(results).tag);
  },
};
