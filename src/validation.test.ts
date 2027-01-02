import { seedOf } from "@mark1russell7/rigor-generators";
import { checkRelations, equivariant } from "@mark1russell7/rigor-testkit/metamorphic";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  collectResults,
  err,
  flatMapResult,
  fromResult,
  invalid,
  invalidOf,
  isValid,
  joinOptionals,
  joinValidations,
  mapResult,
  mapValidation,
  none,
  ok,
  some,
  toResult,
  valid,
  type Result,
  type Validation,
} from "./index.ts";

type R = Result<number, string>;
type V = Validation<number, string>;
type Collected = Validation<readonly number[], string>;

const seed = seedOf("optional/validation") | 0;
const result: fc.Arbitrary<R> = fc.oneof(
  fc.integer().map((n) => ok(n)),
  fc.string().map((e) => err(e)),
);
const results: fc.Arbitrary<readonly R[]> = fc.array(result, { maxLength: 8 });
const validation: fc.Arbitrary<V> = fc.oneof(
  fc.integer().map((n) => valid(n)),
  fc.array(fc.string(), { minLength: 1, maxLength: 3 }).map(([first, ...rest]) => invalid(first as string, ...rest)),
);
const add = (a: number, b: number): number => a + b;

describe("joinOptionals", () => {
  it("joins two present values, and keeps the one present value", () => {
    const one = some(1);
    expect(joinOptionals(one, some(2), add)).toEqual(some(3));
    expect(joinOptionals(one, none, add)).toBe(one);
    expect(joinOptionals(none, one, add)).toBe(one);
    expect(joinOptionals<number>(none, none, add)).toBe(none);
  });

  it("gives the values to the join in their order", () => {
    expect(joinOptionals(some("a"), some("b"), (a, b) => a + b)).toEqual(some("ab"));
  });
});

describe("Validation", () => {
  it("valid and invalid, and the test", () => {
    expect(valid(4)).toEqual({ tag: "valid", value: 4 });
    expect(invalid("a", "b")).toEqual({ tag: "invalid", errors: ["a", "b"] });
    expect(isValid(valid(0))).toBe(true);
    expect(isValid(invalid("a"))).toBe(false);
  });

  it("mapValidation changes a value, and it does not touch the errors", () => {
    expect(mapValidation(valid(4), (x) => x * 2)).toEqual(valid(8));
    const failed: V = invalid("a", "b");
    expect(mapValidation(failed, () => 1)).toBe(failed);
  });

  it("joinValidations gives all errors, the errors of the first one first", () => {
    const join = (a: string, b: string): string => a + b;
    expect(joinValidations(valid("a"), valid("b"), join)).toEqual(valid("ab"));
    expect(joinValidations(invalid(1), valid("b"), join)).toEqual(invalid(1));
    expect(joinValidations(valid("a"), invalid(2), join)).toEqual(invalid(2));
    expect(joinValidations(invalid(1, 2), invalid(3), join)).toEqual(invalid(1, 2, 3));
  });

  it("invalidOf takes a list that is too long for the arguments of a function", () => {
    const errors = Array.from({ length: 300_000 }, (_, i) => i);
    const [first = 0, ...rest] = errors;
    const wrapped = invalidOf([first, ...rest]);
    expect(wrapped.errors.length).toBe(300_000);
    expect(collectResults(errors.map((e) => err(e)))).toEqual(wrapped);
    expect(invalidOf(["a", "b"])).toEqual(invalid("a", "b"));
  });

  it("collectResults gives all values, or all errors", () => {
    expect(collectResults([ok(1), ok(2)])).toEqual(valid([1, 2]));
    expect(collectResults([ok(1), err("a"), ok(2), err("b")])).toEqual(invalid("a", "b"));
    expect(collectResults([])).toEqual(valid([]));
    expect(collectResults([err(undefined)])).toEqual(invalid(undefined));
    expect(collectResults(new Set<R>([ok(1), err("a")]))).toEqual(invalid("a"));
  });

  it("collectResults: one more result at the front changes only the front of the result", async () => {
    const oneError = equivariant<readonly R[], Collected, string>("one more error", {
      param: fc.string(),
      change: (list, e) => [err(e), ...list],
      map: (output, e) => (isValid(output) ? invalid(e) : invalid(e, ...output.errors)),
    });
    const oneValue = equivariant<readonly R[], Collected, number>("one more value", {
      param: fc.integer(),
      change: (list, n) => [ok(n), ...list],
      map: (output, n) => mapValidation(output, (values) => [n, ...values]),
    });
    const collect = (list: readonly R[]): Collected => collectResults(list);
    await checkRelations(collect, [oneError, oneValue], results, { parameters: { seed } });
    // A check that stops at the first error breaks the first relation.
    const first = (list: readonly R[]): Collected => {
      const output = collect(list);
      return isValid(output) ? output : invalid(output.errors[0]);
    };
    await expect((async () => checkRelations(first, [oneError, oneValue], results, { parameters: { seed } }))()).rejects.toThrow("one more error");
  });

  it("collectResults is the fold of joinValidations", async () => {
    const start: Collected = valid([]);
    await fc.assert(
      fc.property(results, (list) => {
        const fold = list.reduce<Collected>((all, r) => joinValidations(all, fromResult(r), (values, n) => [...values, n]), start);
        expect(collectResults(list)).toEqual(fold);
      }),
      { seed },
    );
  });

  it("fromResult and toResult: a result comes back, with its error in a list", async () => {
    expect(toResult(invalid("a", "b"))).toEqual(err(["a", "b"]));
    await fc.assert(
      fc.property(result, (r) => {
        expect(toResult(fromResult(r))).toEqual(r.tag === "ok" ? r : err([r.error]));
      }),
      { seed },
    );
  });
});

describe("a validation is not a monad", () => {
  /** The `flatMap` that keeps the monad laws. An invalid value has no value for `f`, so its errors stay as they are. */
  const flatMap = (v: V, f: (x: number) => V): V => (isValid(v) ? f(v.value) : v);
  /** The join that each monad has: `flatMap` over the first value, and `map` over the second one. */
  const monadJoin = (a: V, b: V): V => flatMap(a, (x) => mapValidation(b, (y) => add(x, y)));

  it("the counterexample: the join of the monad loses the errors of the second one", () => {
    const [a, b] = [invalid("1"), invalid("2")];
    expect(monadJoin(a, b)).toEqual(invalid("1"));
    expect(joinValidations(a, b, add)).toEqual(invalid("1", "2"));
  });

  it("the two joins agree, except when both have errors", async () => {
    await fc.assert(
      fc.property(validation, validation, (a, b) => {
        const agree = JSON.stringify(monadJoin(a, b)) === JSON.stringify(joinValidations(a, b, add));
        expect(agree).toBe(isValid(a) || isValid(b));
      }),
      { seed },
    );
  });

  it("a result has the law, because its join stops at the first error", () => {
    const join = (a: R, b: R): R => flatMapResult(a, (x) => mapResult(b, (y) => add(x, y)));
    expect(join(err("1"), err("2"))).toEqual(err("1"));
    expect(join(ok(1), ok(2))).toEqual(ok(3));
  });
});
