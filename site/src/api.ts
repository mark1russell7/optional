// The API table of the root entry, with one live example for each export. The page calls each example with the functions of
// the package and shows the result. entries.ts has the tables of the other entries.
import {
  collectResults,
  err,
  filter,
  flatMap,
  flatMapResult,
  fromNullable,
  fromOptional,
  fromResult,
  fromSentinel,
  getOkOr,
  getOr,
  invalid,
  invalidOf,
  isErr,
  isNone,
  isOk,
  isSome,
  isValid,
  joinOptionals,
  joinValidations,
  map,
  mapErr,
  mapResult,
  mapValidation,
  none,
  ok,
  some,
  toOptional,
  toResult,
  toSentinel,
  tryCatch,
  tryCatchAsync,
  unwrap,
  valid,
  type Optional,
  type Result,
} from "@mark1russell7/optional";
import { showOptional, showValue } from "./pipeline.ts";

/** One example of an export: its code and the call that gives its result. */
export interface Example {
  readonly code: string;
  readonly run: () => unknown;
}

/** One row of the API table. */
export interface ApiRow {
  readonly names: readonly string[];
  readonly what: string;
  readonly examples: readonly Example[];
}

/** The rows of the API table, in the order of the README. */
export const API: readonly ApiRow[] = [
  {
    names: ["Optional<T>", "Some<T>", "None"],
    what: "The types: { tag: \"some\", value } or { tag: \"none\" }.",
    examples: [{ code: "JSON.stringify(some(4))", run: () => JSON.stringify(some(4)) }],
  },
  {
    names: ["some(value)", "none"],
    what: "The two kinds of value. The value none is one frozen object.",
    examples: [
      { code: "some(4)", run: () => some(4) },
      { code: "Object.isFrozen(none)", run: () => Object.isFrozen(none) },
    ],
  },
  {
    names: ["isSome(o)", "isNone(o)"],
    what: "The type guards.",
    examples: [
      { code: "isSome(some(0))", run: () => isSome(some(0)) },
      { code: "isNone(none)", run: () => isNone(none) },
    ],
  },
  {
    names: ["map(o, f)", "flatMap(o, f)"],
    what: "The function f applies to a present value. An absent value stays absent.",
    examples: [
      { code: "map(some(4), (w) => w * 2)", run: () => map(some(4), (w) => w * 2) },
      { code: "flatMap(some(3), (x) => (x > 5 ? some(x) : none))", run: () => flatMap(some(3), (x) => (x > 5 ? some(x) : none)) },
    ],
  },
  {
    names: ["joinOptionals(a, b, join)"],
    what: "Two present values join. With one present value, the result is that value.",
    examples: [
      { code: "joinOptionals(some(3), some(9), Math.max)", run: () => joinOptionals(some(3), some(9), Math.max) },
      { code: "joinOptionals(none, some(9), Math.max)", run: () => joinOptionals(none, some(9), Math.max) },
    ],
  },
  {
    names: ["filter(o, p)"],
    what: "The present value stays when p is true for it. Otherwise, the result is none.",
    examples: [
      { code: "filter(some(4), (x) => x % 2 === 0)", run: () => filter(some(4), (x) => x % 2 === 0) },
      { code: "filter(some(3), (x) => x % 2 === 0)", run: () => filter(some(3), (x) => x % 2 === 0) },
    ],
  },
  {
    names: ["unwrap(o)", "getOr(o, fallback)"],
    what: "The present value, or undefined, or the fallback.",
    examples: [
      { code: "unwrap(none)", run: () => unwrap(none) },
      { code: "getOr(none, 9)", run: () => getOr(none, 9) },
    ],
  },
  {
    names: ["fromNullable(value)"],
    what: "The value none for null and undefined, else some(value).",
    examples: [
      { code: "fromNullable(undefined)", run: () => fromNullable(undefined) },
      { code: "fromNullable(0)", run: () => fromNullable(0) },
    ],
  },
  {
    names: ["fromSentinel(value, sentinel)", "toSentinel(o, sentinel)"],
    what: "The change between this form and a sentinel form.",
    examples: [
      { code: "fromSentinel(-1, -1)", run: () => fromSentinel(-1, -1) },
      { code: "toSentinel(none, -1)", run: () => toSentinel(none, -1) },
    ],
  },
  {
    names: ["Result<T, E>", "Ok<T>", "Err<E>"],
    what: "The types: { tag: \"ok\", value } or { tag: \"err\", error }.",
    examples: [{ code: "JSON.stringify(err(\"no key\"))", run: () => JSON.stringify(err("no key")) }],
  },
  {
    names: ["ok(value)", "err(error)", "isOk(r)", "isErr(r)"],
    what: "The two kinds of result, and their type guards.",
    examples: [
      { code: "ok(4)", run: () => ok(4) },
      { code: "isErr(err(1))", run: () => isErr(err(1)) },
      { code: "isOk(err(1))", run: () => isOk(err(1)) },
    ],
  },
  {
    names: ["mapResult(r, f)", "flatMapResult(r, f)", "mapErr(r, f)"],
    what: "The function f applies to a value, or to an error for mapErr. The other kind stays the same.",
    examples: [
      { code: "mapResult(ok(4), (w) => w * 2)", run: () => mapResult(ok(4), (w: number) => w * 2) },
      { code: "flatMapResult(ok(3), (x) => (x > 5 ? ok(x) : err(\"small\")))", run: () => flatMapResult(ok(3), (x: number) => (x > 5 ? ok(x) : err("small"))) },
      { code: "mapErr(err(404), (code) => `HTTP ${code}`)", run: () => mapErr(err(404), (code: number) => `HTTP ${String(code)}`) },
    ],
  },
  {
    names: ["getOkOr(r, fallback)"],
    what: "The value, or the fallback for an error.",
    examples: [{ code: "getOkOr(err(\"no key\"), 0)", run: () => getOkOr(err("no key"), 0) }],
  },
  {
    names: ["tryCatch(f, onError?)", "tryCatchAsync(f, onError?)"],
    what: "ok of the value of f, or err of the thrown value or the rejection.",
    examples: [
      { code: "tryCatch(() => JSON.parse(\"{\"), (e) => e.name)", run: () => tryCatch(() => JSON.parse("{") as unknown, (e) => (e as Error).name) },
      { code: "tryCatch(() => JSON.parse(\"2\"))", run: () => tryCatch(() => JSON.parse("2") as unknown) },
      { code: "typeof tryCatchAsync(async () => 1).then", run: () => typeof tryCatchAsync(async () => 1).then },
    ],
  },
  {
    names: ["fromOptional(o, error)", "toOptional(r)"],
    what: "The change between an optional and a result.",
    examples: [
      { code: "fromOptional(none, \"absent\")", run: () => fromOptional(none, "absent") },
      { code: "toOptional(err(1))", run: () => toOptional(err(1)) },
    ],
  },
  {
    names: ["Validation<T, E>", "Valid<T>", "Invalid<E>", "valid(value)", "invalid(...errors)", "invalidOf(errors)", "isValid(v)"],
    what: "A value or all errors: { tag: \"valid\", value } or { tag: \"invalid\", errors }.",
    examples: [
      { code: "JSON.stringify(valid(4))", run: () => JSON.stringify(valid(4)) },
      { code: "JSON.stringify(invalidOf([\"no key\", \"no name\"]))", run: () => JSON.stringify(invalidOf(["no key", "no name"])) },
      { code: "isValid(invalid(\"no key\"))", run: () => isValid(invalid("no key")) },
    ],
  },
  {
    names: ["collectResults(results)", "joinValidations(a, b, join)", "mapValidation(v, f)"],
    what: "All values of a list of results or all errors, the join of two validations, and a function on the value.",
    examples: [
      { code: "JSON.stringify(collectResults([ok(1), err(\"a\"), err(\"b\")]))", run: () => JSON.stringify(collectResults([ok(1), err("a"), err("b")])) },
      { code: "JSON.stringify(joinValidations(invalid(\"a\"), invalid(\"b\"), Math.max))", run: () => JSON.stringify(joinValidations<number, number, number, string>(invalid("a"), invalid("b"), Math.max)) },
      { code: "JSON.stringify(mapValidation(valid(4), (w) => w * 2))", run: () => JSON.stringify(mapValidation(valid(4), (w) => w * 2)) },
    ],
  },
  {
    names: ["fromResult(r)", "toResult(v)"],
    what: "The change between a result and a validation. The result has the list of all errors.",
    examples: [
      { code: "JSON.stringify(fromResult(err(\"a\")))", run: () => JSON.stringify(fromResult(err("a"))) },
      { code: "toResult(invalid(\"a\", \"b\"))", run: () => toResult(invalid("a", "b")) },
    ],
  },
];

function isResult(value: unknown): value is Result<unknown, unknown> {
  if (typeof value !== "object" || value === null || !("tag" in value)) return false;
  return (value.tag === "ok" && "value" in value) || (value.tag === "err" && "error" in value);
}

/** This function gives the text of a result: `ok(x)` or `err(x)`. */
export function showResult(r: Result<unknown, unknown>): string {
  return isOk(r) ? `ok(${showValue(r.value)})` : `err(${showValue(r.error)})`;
}

function isOptional(value: unknown): value is Optional<unknown> {
  if (typeof value !== "object" || value === null || !("tag" in value)) return false;
  return value.tag === "none" || (value.tag === "some" && "value" in value);
}

/** This function gives the result of an example as text. An optional shows as `some(x)` or `none`, a result as `ok(x)` or `err(x)`, and a string as it is. */
export function result(example: Example): string {
  const value = example.run();
  if (typeof value === "string") return value;
  if (isResult(value)) return showResult(value);
  return isOptional(value) ? showOptional(value) : showValue(value);
}
