import { seedOf } from "@mark1russell7/rigor-generators";
import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import { filter, flatMap, fromNullable, fromSentinel, getOr, isNone, isSome, map, none, some, toSentinel, unwrap, type Optional } from "./index.ts";

fc.configureGlobal({ ...fc.readConfigureGlobal(), seed: seedOf("optional/index") | 0 });

const optional = <T>(value: fc.Arbitrary<T>): fc.Arbitrary<Optional<T>> => fc.oneof(fc.constant(none), value.map((v) => some(v)));
const NotFound: unique symbol = Symbol("NotFound");

describe("Optional", () => {
  it("some and none, and the tests", () => {
    expect(some(1)).toEqual({ tag: "some", value: 1 });
    expect(none).toEqual({ tag: "none" });
    expect(Object.isFrozen(none)).toBe(true);
    expect(isSome(some(0))).toBe(true);
    expect(isNone(none)).toBe(true);
    expect(isSome(none)).toBe(false);
  });

  it("unwrap, getOr and fromNullable", () => {
    expect(unwrap(some(2))).toBe(2);
    expect(unwrap(none)).toBeUndefined();
    expect(getOr(some(2), 9)).toBe(2);
    expect(getOr(none, 9)).toBe(9);
    expect(fromNullable(0)).toEqual(some(0));
    expect(fromNullable(null)).toBe(none);
    expect(fromNullable(undefined)).toBe(none);
  });

  it("the functor laws: map with the identity, and map of a composition", () => {
    fc.assert(
      fc.property(optional(fc.integer()), (o) => {
        expect(map(o, (x) => x)).toEqual(o);
        const f = (x: number): number => x * 2;
        const g = (x: number): string => `${x}`;
        expect(map(o, (x) => g(f(x)))).toEqual(map(map(o, f), g));
      }),
    );
  });

  it("the monad laws: left identity, right identity and associativity", () => {
    const f = (x: number): Optional<number> => (x % 3 === 0 ? none : some(x + 1));
    const g = (x: number): Optional<number> => (x > 5 ? some(x * 2) : none);
    fc.assert(
      fc.property(fc.integer({ min: -20, max: 20 }), optional(fc.integer({ min: -20, max: 20 })), (x, o) => {
        expect(flatMap(some(x), f)).toEqual(f(x));
        expect(flatMap(o, some)).toEqual(o);
        expect(flatMap(flatMap(o, f), g)).toEqual(flatMap(o, (y) => flatMap(f(y), g)));
      }),
    );
  });

  it("filter keeps a present value when p is true, and gives none otherwise", () => {
    const o = some(4);
    expect(filter(o, (x) => x % 2 === 0)).toBe(o);
    expect(filter(some(3), (x) => x % 2 === 0)).toBe(none);
    let calls = 0;
    expect(
      filter(none as Optional<number>, () => {
        calls += 1;
        return true;
      }),
    ).toBe(none);
    expect(calls).toBe(0);
  });

  it("filter narrows the type with a type guard", () => {
    const o: Optional<string | number> = some("a");
    const s: Optional<string> = filter(o, (v): v is string => typeof v === "string");
    expect(s).toEqual(some("a"));
  });

  it("the filter laws: identity and composition", () => {
    const p = (x: number): boolean => x % 2 === 0;
    const q = (x: number): boolean => x > 0;
    fc.assert(
      fc.property(optional(fc.integer({ min: -20, max: 20 })), (o) => {
        expect(filter(o, () => true)).toEqual(o);
        expect(filter(filter(o, p), q)).toEqual(filter(o, (y) => p(y) && q(y)));
      }),
    );
  });

  it("the sentinel form round-trips", () => {
    fc.assert(
      fc.property(fc.oneof(fc.integer(), fc.constant(NotFound)), (value) => {
        const o = fromSentinel(value, NotFound);
        expect(isNone(o)).toBe(value === NotFound);
        expect(toSentinel(o, NotFound)).toBe(value);
      }),
    );
  });

  it("the sentinel form finds the sentinels NaN, 0, -0, false and an empty text", () => {
    const sentinels = fc.constantFrom<number | boolean | string>(Number.NaN, 0, -0, false, "");
    fc.assert(
      fc.property(fc.oneof(fc.integer(), fc.boolean(), fc.string(), sentinels), sentinels, (value, sentinel) => {
        const o = fromSentinel(value, sentinel);
        expect(isNone(o)).toBe(value === sentinel || (Number.isNaN(value) && Number.isNaN(sentinel)));
        if (isSome(o)) expect(toSentinel(o, sentinel)).toBe(value);
      }),
    );
    expect(fromSentinel(Number.NaN, Number.NaN)).toBe(none);
    expect(fromSentinel(-0, 0)).toBe(none);
    expectTypeOf(fromSentinel<number, typeof NotFound>(1, NotFound)).toEqualTypeOf<Optional<number>>();
  });
});
