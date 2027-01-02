/**
 * The cases of the growth check: the functions of this package whose time can grow faster than their input. Each case gives the call
 * for an input of `size` items. The cases load `dist/` of this checkout, because the check compares two sizes and not two commits.
 */
import { collectResults, err, ok, type Result } from "../dist/index.js";
import { decodeFields, decodeNumber, decodeText, decodeUniqueList, jsonDecoder } from "../dist/read.js";
import { schemaChecker } from "../dist/schema.js";

/** The call of one case for an input of `size` items. */
export type GrowthCase = (size: number) => () => unknown;

/** This function gives the check of a schema. A schema of a case with a problem is a fault of the case. */
function checkerOf(schema: unknown): (value: unknown) => Result<unknown, unknown> {
  const checker = schemaChecker(schema);
  if (checker.tag === "err") throw new Error(`the schema of the case has a problem: ${checker.error[0].problem}`);
  return checker.value;
}

const listOf = <T>(size: number, item: (at: number) => T): T[] => Array.from({ length: size }, (_, at) => item(at));

/** The cases by id. */
export const GROWTH_CASES: Readonly<Record<string, GrowthCase>> = {
  "check that the records of a list are all different": (size) => {
    const check = checkerOf({ uniqueItems: true });
    const records = listOf(size, (at) => ({ id: `event-${at}`, tags: ["a", at] }));
    return () => check(records);
  },
  "find the two equal records at the end of a list": (size) => {
    const check = checkerOf({ uniqueItems: true });
    const records = listOf(size, (at) => ({ id: `event-${Math.min(at, size - 2)}` }));
    return () => check(records);
  },
  "check a list of texts against a long enum": (size) => {
    const check = checkerOf({ type: "array", items: { enum: listOf(size, (at) => `name-${at}`) } });
    const texts = listOf(size, (at) => `name-${size - 1 - at}`);
    return () => check(texts);
  },
  "check a list against an anyOf that fails for each item": (size) => {
    const check = checkerOf({ type: "array", items: { anyOf: [{ type: "string" }, { type: "object", required: ["id"] }] } });
    const values = listOf(size, (at) => at);
    return () => check(values);
  },
  "decode a list with one key for each item": (size) => {
    const decode = decodeUniqueList(decodeFields({ id: decodeText, count: decodeNumber }), "events", ({ id }) => id);
    const records = listOf(size, (at) => ({ id: `event-${at}`, count: at }));
    return () => decode(records);
  },
  "collect the errors of a list of results": (size) => {
    const results = listOf(size, (at): Result<number, string> => (at % 2 === 0 ? ok(at) : err(`error ${at}`)));
    return () => collectResults(results);
  },
  "decode a JSON value with many records": (size) => {
    const decode = jsonDecoder();
    const value = listOf(size, (at) => ({ id: at, place: { name: `p${at}` } }));
    return () => decode(value);
  },
};

/** The planted case: it compares each item with each other item, so the check must read it as `beyond`. */
export const PLANTED_ID = "planted: compare each item with each other item";

/** This case has a time that grows as the square of the size. It shows that the check finds such a growth. */
export const planted: GrowthCase = (size) => {
  const items = listOf(size, (at) => at);
  return () => items.reduce((count, item) => items.reduce((sum, other) => (other === item ? sum + 1 : sum), count), 0);
};
