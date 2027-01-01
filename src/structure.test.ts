import { random, seedOf } from "@mark1russell7/rigor-generators";
import { assertPackage, checkClaims, checkPackage, LAWS, type AnyLaw, type LawName, type LawReport, type TypeForm } from "@mark1russell7/structures/catalog";
import * as fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import packageJson from "../package.json" with { type: "json" };
import * as api from "./index.ts";
import { decodeJson, type JsonValue } from "./read.ts";
import * as entry from "./structure.ts";
import type { Carrier, Semigroup } from "./structure.ts";

const { none, some } = api;
const { NUMBER_MAX, OPTIONAL_NUMBER_MAX, OPTIONAL_NUMBERS, OPTIONAL_TEXT_JOIN, optionalMonoid, TEXT_JOIN, TYPES, WHOLE_NUMBERS } = entry;

/** A structure of any level. The wrong operations below change its fields by name. */
type Any = any;

const RUNS = 300;

const seeds = fc.integer({ min: 0, max: 2 ** 31 - 1 });

/** The options of each law test. The runner makes the seed of a law from this seed, the name of the structure and the name of the law. */
const OPTIONS = { seed: seedOf("optional/structure"), samples: RUNS };

/** This function gives the report of one claim of a structure. The parts of the structure have their own reports. */
const reportOf = (s: Any, law: string): LawReport => {
  const report = checkClaims(s, OPTIONS).find((entry) => entry.path === s.name && entry.law === law);
  if (report === undefined) throw new Error(`no report of the law ${law}`);
  return report;
};

/** This function gives two different members of a domain. */
const twoOf = (carrier: Carrier<Any>): readonly [Any, Any] => {
  const r = random("optional/structure/two");
  const x = carrier.sample(r);
  let y = carrier.sample(r);
  while (carrier.equals(x, y)) y = carrier.sample(r);
  return [x, y];
};

/** The operation that gives a different member for each member. It is not associative, and it does not keep a value. */
const other = (carrier: Carrier<Any>) => {
  const [x, y] = twoOf(carrier);
  return (a: Any): Any => (carrier.equals(a, x) ? y : x);
};

const change = (s: Any, field: string, apply: Any): Any => ({ ...s, [field]: { ...s[field], apply } });
const LOST = { tag: "lost" };

/** One wrong operation for each law. */
const FAULTS: Readonly<Record<string, (s: Any) => Any>> = {
  closed: (s) => change(s, "op", () => LOST),
  associative: (s) => change(s, "op", other(s.carrier)),
  commutative: (s) => change(s, "op", (a: Any) => a),
  idempotent: (s) => change(s, "op", other(s.carrier)),
  leftIdentity: (s) => change(s, "op", (a: Any) => a),
  rightIdentity: (s) => change(s, "op", (_: Any, b: Any) => b),
  mapIdentity: (s) => change(s, "map", other(s.carrier)),
  mapComposition: (s) => change(s, "map", (c: Any, f: Any) => s.map.apply(s.map.apply(c, f), f)),
  unitLeft: (s) => change(s, "of", () => twoOf(s.carrier)[0]),
  unitRight: (s) => change(s, "flatMap", other(s.carrier)),
  flatMapAssociative: (s) => change(s, "flatMap", other(s.carrier)),
  mapAgrees: (s) => change(s, "map", (c: Any) => c),
  encodesToJson: (s) => change(s, "encode", () => new Date(0)),
  decodesBack: (s) => change(s, "encode", () => s.encode.apply(twoOf(s.carrier)[0])),
  refusesForeign: (s) => change(s, "decode", () => api.ok(twoOf(s.carrier)[0])),
  mapClosed: (s) => change(s, "map", () => LOST),
  keepsOperations: (s) => ({ ...s, target: change(s.target, "op", () => none) }),
  injective: (s) => change(s, "map", () => s.map.apply(twoOf(s.carrier)[0])),
};

const parts: readonly Any[] = [
  NUMBER_MAX,
  TEXT_JOIN,
  entry.WHOLE_NUMBER_JSON,
  entry.TEXT_JSON,
  ...TYPES.flatMap((type) => [...type.codecs, ...type.structures, ...type.maps]),
];
const claims = parts.flatMap((s) => Object.keys(s.claims).map((law) => ({ structure: s.name as string, level: s.level as string, law, s })));

describe("the claims of the entry", () => {
  it.each(claims)("$structure ($level): $law holds, and it fails for a wrong operation", ({ s, law }) => {
    const report = reportOf(s, law);
    expect(report.failure).toBeNull();
    expect(report.cases).toBeGreaterThan(0);
    const fault = FAULTS[law];
    if (fault === undefined) throw new Error(`no wrong operation for the law ${law}`);
    expect(reportOf(fault(s), law).failure).not.toBeNull();
  });

  it("each wrong operation has a claim that it breaks", () => {
    expect([...new Set(claims.map(({ law }) => law))].sort()).toEqual(Object.keys(FAULTS).sort());
  });

  it("each refuted law fails at its values, and no part claims it", () => {
    const refuted = parts.flatMap((s) => (s.refuted ?? []).map((r: Any) => ({ s, ...r })));
    expect(refuted.map(({ s, law }) => `${s.name}: ${law}`)).toEqual([
      "texts (join): commutative",
      "texts (join): idempotent",
      "optional texts (join): commutative",
      "optional texts (join): idempotent",
      "texts → optional texts: keepsIdentities",
      "texts (join) or all errors: commutative",
      "texts (join) or all errors: idempotent",
    ]);
    for (const { s, law, arguments: values } of refuted) {
      const { arity, check }: AnyLaw = LAWS[law as LawName];
      expect(values).toHaveLength(arity);
      // The runner reads a throw as a failed law. This direct call lets a throw fail the test.
      expect(check(s as never, values as never)).toBe(false);
      expect(s.claims).not.toHaveProperty(law);
    }
  });
});

describe("the form of a type library", () => {
  // The compiler checks the form too: each entry of the list is a `TypeForm`.
  const types: readonly TypeForm<Any>[] = TYPES;
  const manifest = { name: packageJson.name, exports: packageJson.exports };

  it("the check of the package finds no problem", () => {
    const report = checkPackage(manifest, entry, OPTIONS);
    expect(() => assertPackage(report)).not.toThrow();
    expect(new Set(report.reports.map(({ path }) => path.split("/")[0]))).toEqual(
      new Set(types.flatMap((type) => [type.name, ...[...type.codecs, ...type.structures, ...type.maps].map((part) => part.name)])),
    );
  });

  it.each(types.map((type, at) => ({ name: type.name, at })))("the check finds a wrong operation in $name", ({ at }) => {
    const wrong = types.map((type, i) => (i === at ? { ...type, structures: type.structures.map((s: Any) => change(s, s.op === undefined ? "map" : "op", () => LOST)) } : type));
    expect(checkPackage(manifest, { TYPES: wrong }, OPTIONS).problems).toContainEqual(expect.stringMatching(/ fails \(seed /));
  });
});

describe("the domains", () => {
  const domains: readonly Carrier<Any>[] = [WHOLE_NUMBERS, entry.TEXTS, ...TYPES.map((type) => type.domain)];

  it.each(domains)("$name: each sample is a member, and the text tells two members apart", async (domain) => {
    const member = seeds.map((seed) => domain.sample(random(seed)));
    await fc.assert(
      fc.property(member, member, (a, b) => {
        expect(domain.contains(a)).toBe(true);
        expect(domain.equals(a, a)).toBe(true);
        expect(domain.equals(a, b)).toBe(domain.show(a) === domain.show(b));
      }),
      { seed: seedOf("optional/structure/codec") | 0, numRuns: RUNS },
    );
  });

  it("the samples have each case", () => {
    const tagsOf = (domain: Carrier<Any>): readonly string[] =>
      [...new Set(Array.from({ length: 100 }, (_, seed) => domain.sample(random(seed)).tag as string))].sort();
    expect(TYPES.map((type) => tagsOf(type.domain))).toEqual([
      ["none", "some"],
      ["none", "some"],
      ["err", "ok"],
      ["invalid", "valid"],
    ]);
  });

  it("two validations with different counts of errors are different", () => {
    const { equals } = entry.TEXT_VALIDATIONS;
    expect(equals(api.invalid("a"), api.invalid("a", "b"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a", "c"))).toBe(false);
    expect(equals(api.invalid("a", "b"), api.invalid("a", "b"))).toBe(true);
  });

  it("a value that is near a member is not a member", () => {
    const near: readonly (readonly [Carrier<Any>, readonly Any[]])[] = [
      [WHOLE_NUMBERS, [-0, 1.5, 2 ** 53, Number.NaN]],
      [entry.TEXTS, ["\ud800", "a\udc00"]],
      [OPTIONAL_NUMBERS, [some(1.5), LOST]],
      [entry.NUMBER_RESULTS, [api.ok(1.5), api.err(1), LOST]],
      [entry.TEXT_VALIDATIONS, [api.valid(1), api.invalid<Any>("a", 1), { tag: "invalid", errors: [] }, { tag: "lost", errors: ["a"] }]],
    ];
    for (const [domain, values] of near) {
      for (const value of values) expect(domain.contains(value), `${domain.name}: ${JSON.stringify(value)}`).toBe(false);
    }
  });
});

/** The keys whose value is a text for a person. */
const TEXT_KEYS = new Set(["name", "symbol", "description"]);

/** This function gives the path and the value of each text in the data of the entry. */
function textsOf(value: unknown, path: string): [path: string, text: unknown][] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]: [string, unknown]): [string, unknown][] =>
    TEXT_KEYS.has(key) ? [[`${path}.${key}`, item]] : textsOf(item, `${path}.${key}`),
  );
}

describe("the texts of the entry", () => {
  it("each name, symbol and description has a text", () => {
    const texts = textsOf(TYPES, "TYPES");
    expect(texts.length).toBeGreaterThan(100);
    expect(texts.filter(([, text]) => typeof text !== "string" || text.trim() === "")).toEqual([]);
  });

  it("each part has its own name", () => {
    const names = TYPES.flatMap((type) => [...type.codecs, ...type.structures, ...type.maps].map((part) => `${part.level}: ${part.name}`));
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("the monoid of the optional values of a semigroup", () => {
  it("gives the larger number, and the absent value changes nothing", () => {
    const { op, identity } = OPTIONAL_NUMBER_MAX;
    expect(op.apply(some(3), some(-5))).toEqual(some(3));
    expect(op.apply(none, some(-5))).toEqual(some(-5));
    expect(op.apply(some(3), none)).toEqual(some(3));
    expect(identity.value).toBe(none);
    expect([some(3), none, some(9)].reduce<api.Optional<number>>(op.apply, none)).toEqual(some(9));
    expect(([] as api.Optional<number>[]).reduce(op.apply, identity.value)).toBe(none);
  });

  it("joins two texts, and the present empty text is not the identity", () => {
    const { op, identity } = OPTIONAL_TEXT_JOIN;
    expect(op.apply(some("a"), some("b"))).toEqual(some("ab"));
    expect(op.apply(none, some("b"))).toEqual(some("b"));
    expect(op.apply(some(""), identity.value)).toEqual(some(""));
  });

  it("claims only the laws that an optional keeps", () => {
    const base = ["associative", "closed", "leftIdentity", "rightIdentity"];
    expect(Object.keys(OPTIONAL_NUMBER_MAX.claims).sort()).toEqual([...base, "commutative", "idempotent"].sort());
    expect(Object.keys(OPTIONAL_TEXT_JOIN.claims).sort()).toEqual(base);
    // A group has an inverse for each value. The optional values of a group do not have it.
    const claimed = { closed: true, associative: true, commutative: true, leftInverse: true } as const;
    const sum: Semigroup<number> = {
      level: "group",
      name: "whole numbers (+)",
      carrier: WHOLE_NUMBERS,
      op: { name: "add", symbol: "+", arity: 2, apply: (a, b) => a + b },
      claims: claimed,
    };
    expect(Object.keys(optionalMonoid(sum).claims).sort()).toEqual([...base, "commutative"].sort());
  });
});

describe("the monoid of the validations", () => {
  it("has counterexamples only when the caller gives two different errors", () => {
    const { TEXTS, validationMonoid } = entry;
    expect(validationMonoid(TEXT_JOIN, TEXTS)).not.toHaveProperty("refuted");
    expect(validationMonoid(TEXT_JOIN, WHOLE_NUMBERS, undefined, [1, 2]).refuted).toEqual([
      { law: "commutative", arguments: [api.invalid(1), api.invalid(2)], note: "the errors 1, 2 are not the errors 2, 1" },
      { law: "idempotent", arguments: [api.invalid(1)], note: "the errors 1, 1 are not the error 1" },
    ]);
    expect(() => validationMonoid(TEXT_JOIN, TEXTS, undefined, ["a", "a"])).toThrow(RangeError);
  });
});

it("one type is the JSON of the entries /read and /structure", () => {
  expectTypeOf<entry.Json>().toEqualTypeOf<JsonValue>();
  expectTypeOf<entry.Monoid<string>>().toExtend<entry.Join<string>>();
});

describe("the codecs", () => {
  it("write the value itself", () => {
    const { NUMBER_RESULT_JSON, OPTIONAL_NUMBER_JSON, TEXT_VALIDATION_JSON } = entry;
    expect(OPTIONAL_NUMBER_JSON.encode.apply(some(4))).toEqual({ tag: "some", value: 4 });
    expect(OPTIONAL_NUMBER_JSON.encode.apply(none)).toEqual({ tag: "none" });
    expect(NUMBER_RESULT_JSON.encode.apply(api.err("no"))).toEqual({ tag: "err", error: "no" });
    expect(TEXT_VALIDATION_JSON.encode.apply(api.invalid("a", "b"))).toEqual({ tag: "invalid", errors: ["a", "b"] });
    expect(TEXT_VALIDATION_JSON.decode.apply({ tag: "invalid", errors: ["a", 1, 2] })).toEqual(api.err("a text is a string with no lone surrogate, a text is a string with no lone surrogate"));
  });

  const codecs = parts.filter((s) => s.level === "codec");

  it.each(codecs)("$name: a value with one more field is refused", async (codec) => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        const json = codec.encode.apply(codec.carrier.sample(random(seed)));
        expect(codec.decode.apply(json).tag).toBe("ok");
        if (typeof json === "object") expect(codec.decode.apply({ ...json, more: null }).tag).toBe("err");
      }),
      { seed: seedOf("optional/structure/more") | 0, numRuns: RUNS },
    );
  });

  it("agree with the entry /read on the values of JSON", () => {
    for (const text of ["a", "\ud800", "a\udc00", "\u{1f600}"]) expect(entry.TEXT_JSON.decode.apply(text).tag, JSON.stringify(text)).toBe(decodeJson(text).tag);
  });

  it("each foreign value is refused, with a reason", () => {
    for (const codec of parts.filter((s) => s.level === "codec")) {
      for (const value of codec.foreign) {
        const refused = codec.decode.apply(value);
        expect(refused.tag, `${codec.name}: ${JSON.stringify(value)}`).toBe("err");
        expect(refused.error).not.toBe("");
      }
    }
  });
});
