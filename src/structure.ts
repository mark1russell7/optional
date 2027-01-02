/**
 * The entry `/structure` of the package: the optional, the result and the validation in the form of a type library. The
 * objects are plain data: domains, codecs, structures and maps. Each part claims its laws in the field `claims`. The
 * check of `@mark1russell7/structures/catalog` reads the list `TYPES`. This file does not import that package.
 *
 * The functions of this entry make the same parts for other elements. For example, `optionalMonoid` makes a monoid from
 * each semigroup.
 *
 * @packageDocumentation
 */
import {
  collectResults,
  err,
  flatMap,
  flatMapResult,
  invalid,
  isNone,
  isOk,
  isSome,
  isValid,
  joinOptionals,
  joinValidations,
  map,
  mapResult,
  mapValidation,
  none,
  ok,
  some,
  toResult,
  unwrap,
  valid,
  type Optional,
  type Result,
  type Validation,
} from "./index.js";
import { isPlainObject, type JsonValue } from "./read.js";

/** The seeded draws that a sampler reads. A `Random` of `@mark1russell7/rigor-generators` has these methods. */
export interface Draw {
  /** This function gives `true` with the probability `p`. */
  chance(p: number): boolean;
  /** This function gives one value of a list. */
  pick<T>(values: readonly T[]): T;
  /** This function gives an integer from `min` to `max`. */
  int(min: number, max: number): number;
}

/** A set of values, with an exact equality. */
export interface Carrier<T> {
  /** The short name. */
  readonly name: string;
  /** One line that tells which values the set has. */
  readonly description: string;
  /** This field is `false` when the values are rounded. */
  readonly exact: boolean;
  /** This function tells if two values are equal. */
  readonly equals: (a: T, b: T) => boolean;
  /** This function tells if a value of the host type is a member of the set. */
  readonly contains: (a: T) => boolean;
  /** This function draws a member from a seeded source. */
  readonly sample: (random: Draw) => T;
  /** This function gives the text of a member. Two values with different texts are not equal. */
  readonly show: (a: T) => string;
}

/** An operation with one argument. */
export interface Mapping<A, B> {
  readonly name: string;
  readonly symbol: string;
  readonly arity: 1;
  readonly apply: (a: A) => B;
}

/** An operation with two arguments. */
export interface Binary<T> {
  readonly name: string;
  readonly symbol: string;
  readonly arity: 2;
  readonly apply: (a: T, b: T) => T;
}

/** An operation on a container and a function. */
export interface ContainerOperation<C, F> {
  readonly name: string;
  readonly symbol: string;
  readonly arity: 2;
  readonly apply: (container: C, f: F) => C;
}

/** The laws of a join that not each semigroup has. An optional keeps each of them. */
export type JoinLaw = "commutative" | "idempotent";

/** A law that does not hold, with the values that break it. */
export interface Refutation<T> {
  readonly law: JoinLaw;
  /** The values of the counterexample. */
  readonly arguments: readonly T[];
  /** The counterexample as text. */
  readonly note: string;
}

/** The claims of a semigroup. */
export interface SemigroupClaims {
  readonly closed: true;
  readonly associative: true;
  readonly commutative?: true;
  readonly idempotent?: true;
}

/** The claims of a monoid. */
export interface MonoidClaims extends SemigroupClaims {
  readonly leftIdentity: true;
  readonly rightIdentity: true;
}

/** The fields of a semigroup and of a monoid. */
export interface Join<T> {
  readonly name: string;
  readonly carrier: Carrier<T>;
  readonly op: Binary<T>;
  readonly refuted?: readonly Refutation<T>[];
}

/** A set of values with an associative join. A monoid is a semigroup too. */
export interface Semigroup<T> extends Join<T> {
  readonly level: "semigroup" | "monoid" | "group";
  readonly claims: SemigroupClaims;
}

/** A semigroup with an identity: a value that changes no other value. */
export interface Monoid<T> extends Join<T> {
  readonly level: "monoid";
  readonly identity: { readonly name: string; readonly symbol: string; readonly arity: 0; readonly value: T };
  readonly claims: MonoidClaims;
}

/** The claims of a functor. */
export interface FunctorClaims {
  readonly mapIdentity: true;
  readonly mapComposition: true;
}

/** A container of elements with a `map` that keeps its form. */
export interface Functor<C, A> {
  readonly level: "functor";
  readonly name: string;
  readonly carrier: Carrier<C>;
  readonly map: ContainerOperation<C, (a: A) => A>;
  /** The functions of the law tests. */
  readonly functions: readonly Mapping<A, A>[];
  readonly claims: FunctorClaims;
}

/** The claims of a monad. */
export interface MonadClaims extends FunctorClaims {
  readonly unitLeft: true;
  readonly unitRight: true;
  readonly flatMapAssociative: true;
  readonly mapAgrees: true;
}

/** A functor with `of` and `flatMap`. */
export interface Monad<C, A> extends Omit<Functor<C, A>, "level" | "claims"> {
  readonly level: "monad";
  /** The domain of the elements. */
  readonly element: Carrier<A>;
  readonly of: Mapping<A, C>;
  readonly flatMap: ContainerOperation<C, (a: A) => C>;
  /** The functions to containers of the law tests. */
  readonly arrows: readonly Mapping<A, C>[];
  readonly claims: MonadClaims;
}

/** A value of JSON. It is the type `JsonValue` of the entry `/read`. */
export type Json = JsonValue;

/** The way of a domain to JSON and back. The decoder refuses each value that `encode` does not give. */
export interface Codec<T> {
  readonly level: "codec";
  readonly name: string;
  readonly carrier: Carrier<T>;
  readonly encode: Mapping<T, Json>;
  readonly decode: Mapping<unknown, Result<T, string>>;
  /** Values that the decoder must refuse. */
  readonly foreign: readonly unknown[];
  readonly claims: { readonly encodesToJson: true; readonly decodesBack: true; readonly refusesForeign: true };
}

const CODEC_CLAIMS = { encodesToJson: true, decodesBack: true, refusesForeign: true } as const;

const MONAD_CLAIMS: MonadClaims = {
  mapIdentity: true,
  mapComposition: true,
  unitLeft: true,
  unitRight: true,
  flatMapAssociative: true,
  mapAgrees: true,
};

const codecOf = <T>(carrier: Carrier<T>, encode: (value: T) => Json, decode: (json: unknown) => Result<T, string>, foreign: readonly unknown[]): Codec<T> => ({
  level: "codec",
  name: `${carrier.name} as JSON`,
  carrier,
  encode: { name: "encode", symbol: "encode", arity: 1, apply: encode },
  decode: { name: "decode", symbol: "decode", arity: 1, apply: decode },
  foreign,
  claims: CODEC_CLAIMS,
});

/** This function gives the value of the one field of a case. A value with a different tag or with one more field gives `none`. */
const fieldOfCase = (json: unknown, tag: string, field: string): Optional<unknown> =>
  isPlainObject(json) && json["tag"] === tag && Object.hasOwn(json, field) && Object.keys(json).length === 2 ? some(json[field]) : none;

/** The samples of an optional have this part of absent values, and the samples of the others have this part of errors. */
const FAILURES = 0.3;

// The optional.

/**
 * This function gives the domain of the optional values of an element.
 *
 * @param element - The domain of the elements.
 */
export const optionalsOf = <T>(element: Carrier<T>): Carrier<Optional<T>> => ({
  name: `optional ${element.name}`,
  description: `the absent value, and each present value of ${element.name}`,
  exact: element.exact,
  equals: (a, b) => (isSome(a) ? isSome(b) && element.equals(a.value, b.value) : isNone(b)),
  contains: (a) => (isSome(a) ? element.contains(a.value) : isNone(a)),
  sample: (random) => (random.chance(FAILURES) ? none : some(element.sample(random))),
  show: (a) => (isSome(a) ? `some(${element.show(a.value)})` : "none"),
});

/**
 * This function gives the codec of the optional values of an element. Its JSON is the optional itself.
 *
 * @param element - The codec of the elements.
 * @param carrier - The domain of the optional values.
 */
export const optionalCodec = <T>(element: Codec<T>, carrier: Carrier<Optional<T>> = optionalsOf(element.carrier)): Codec<Optional<T>> =>
  codecOf(
    carrier,
    (a) => (isSome(a) ? { tag: "some", value: element.encode.apply(a.value) } : { tag: "none" }),
    (json) => {
      const present = fieldOfCase(json, "some", "value");
      if (isSome(present)) return mapResult(element.decode.apply(present.value), some);
      return isPlainObject(json) && json["tag"] === "none" && Object.keys(json).length === 1 ? ok(none) : err("an optional is the tag none, or the tag some with one value");
    },
    [null, "none", {}, { tag: "some" }, { tag: "none", value: null }, { tag: "some", value: null, more: null }, { tag: "ok", value: null }, ...element.foreign.map((value) => ({ tag: "some", value }))],
  );

/**
 * This function gives the monad of the optional values of an element. It is the functor of `map` too.
 *
 * @param element - The domain of the elements.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to optional values of the law tests.
 * @param carrier - The domain of the optional values.
 */
export const optionalMonad = <T>(
  element: Carrier<T>,
  functions: readonly Mapping<T, T>[],
  arrows: readonly Mapping<T, Optional<T>>[],
  carrier: Carrier<Optional<T>> = optionalsOf(element),
): Monad<Optional<T>, T> => ({
  level: "monad",
  name: carrier.name,
  carrier,
  element,
  map: { name: "map", symbol: "map", arity: 2, apply: map },
  of: { name: "some", symbol: "some", arity: 1, apply: some },
  flatMap: { name: "flatMap", symbol: "≫=", arity: 2, apply: flatMap },
  functions,
  arrows,
  claims: MONAD_CLAIMS,
});

/**
 * This function makes a monoid from a semigroup. Two present values join with the operation of the semigroup, and the
 * absent value is the identity. The monoid is commutative or idempotent when the semigroup is.
 *
 * A semigroup can have an identity `e` of its own. The value `some(e)` is then not the identity of the new monoid.
 *
 * @param semigroup - The semigroup of the elements.
 * @param carrier - The domain of the optional values.
 */
export const optionalMonoid = <T>(semigroup: Semigroup<T>, carrier: Carrier<Optional<T>> = optionalsOf(semigroup.carrier)): Monoid<Optional<T>> => {
  const { op, claims, refuted = [] } = semigroup;
  // A semigroup can also be a group, and an optional has no inverse. So this function names each claim that stays true.
  return {
    level: "monoid",
    name: `optional ${semigroup.name}`,
    carrier,
    op: { name: op.name, symbol: op.symbol, arity: 2, apply: (a, b) => joinOptionals(a, b, op.apply) },
    identity: { name: "none", symbol: "none", arity: 0, value: none },
    claims: {
      closed: true,
      associative: true,
      leftIdentity: true,
      rightIdentity: true,
      ...(claims.commutative === true ? { commutative: true } : {}),
      ...(claims.idempotent === true ? { idempotent: true } : {}),
    },
    refuted: refuted.map(({ law, arguments: values, note }) => ({ law, arguments: values.map((value) => some(value)), note: `present values: ${note}` })),
  };
};

// The result.

/**
 * This function gives the domain of the results with a value of `value` or an error of `error`.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 */
export const resultsOf = <T, E>(value: Carrier<T>, error: Carrier<E>): Carrier<Result<T, E>> => ({
  name: `${value.name} or an error`,
  description: `each value of ${value.name}, and each error of ${error.name}`,
  exact: value.exact && error.exact,
  equals: (a, b) => (isOk(a) ? isOk(b) && value.equals(a.value, b.value) : !isOk(b) && error.equals(a.error, b.error)),
  contains: (a) => (isOk(a) ? value.contains(a.value) : a.tag === "err" && error.contains(a.error)),
  sample: (random) => (random.chance(FAILURES) ? err(error.sample(random)) : ok(value.sample(random))),
  show: (a) => (isOk(a) ? `ok(${value.show(a.value)})` : `err(${error.show(a.error)})`),
});

/**
 * This function gives the codec of the results. Its JSON is the result itself.
 *
 * @param value - The codec of the values.
 * @param error - The codec of the errors.
 * @param carrier - The domain of the results.
 */
export const resultCodec = <T, E>(value: Codec<T>, error: Codec<E>, carrier: Carrier<Result<T, E>> = resultsOf(value.carrier, error.carrier)): Codec<Result<T, E>> =>
  codecOf<Result<T, E>>(
    carrier,
    (a) => (isOk(a) ? { tag: "ok", value: value.encode.apply(a.value) } : { tag: "err", error: error.encode.apply(a.error) }),
    (json) => {
      const good = fieldOfCase(json, "ok", "value");
      if (isSome(good)) return mapResult(value.decode.apply(good.value), ok);
      const bad = fieldOfCase(json, "err", "error");
      return isSome(bad) ? mapResult(error.decode.apply(bad.value), err) : err("a result is the tag ok with one value, or the tag err with one error");
    },
    [
      null,
      "ok",
      {},
      { tag: "ok" },
      { tag: "err" },
      { tag: "none" },
      { tag: "ok", value: null, more: null },
      { tag: "err", error: null, more: null },
      ...value.foreign.map((entry) => ({ tag: "ok", value: entry })),
      ...error.foreign.map((entry) => ({ tag: "err", error: entry })),
    ],
  );

/**
 * This function gives the monad of the results. It is the functor of `mapResult` too. An error stops each step after it.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to results of the law tests.
 * @param carrier - The domain of the results.
 */
export const resultMonad = <T, E>(
  value: Carrier<T>,
  error: Carrier<E>,
  functions: readonly Mapping<T, T>[],
  arrows: readonly Mapping<T, Result<T, E>>[],
  carrier: Carrier<Result<T, E>> = resultsOf(value, error),
): Monad<Result<T, E>, T> => ({
  level: "monad",
  name: carrier.name,
  carrier,
  element: value,
  map: { name: "mapResult", symbol: "map", arity: 2, apply: mapResult },
  of: { name: "ok", symbol: "ok", arity: 1, apply: ok },
  flatMap: { name: "flatMapResult", symbol: "≫=", arity: 2, apply: flatMapResult },
  functions,
  arrows,
  claims: MONAD_CLAIMS,
});

// The validation.

/** The largest count of errors in a sample. */
const SAMPLE_ERRORS = 3;

/**
 * This function gives the domain of the validations with a value of `value` or with errors of `error`.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 */
export const validationsOf = <T, E>(value: Carrier<T>, error: Carrier<E>): Carrier<Validation<T, E>> => ({
  name: `${value.name} or all errors`,
  description: `each value of ${value.name}, and each list of one or more errors of ${error.name}`,
  exact: value.exact && error.exact,
  equals: (a, b) => {
    if (isValid(a)) return isValid(b) && value.equals(a.value, b.value);
    return !isValid(b) && a.errors.length === b.errors.length && a.errors.every((entry, at) => error.equals(entry, b.errors[at] as E));
  },
  contains: (a) => (isValid(a) ? value.contains(a.value) : a.tag === "invalid" && a.errors.length > 0 && a.errors.every((entry) => error.contains(entry))),
  sample: (random) => {
    if (!random.chance(FAILURES)) return valid(value.sample(random));
    return invalid(error.sample(random), ...Array.from({ length: random.int(0, SAMPLE_ERRORS - 1) }, () => error.sample(random)));
  },
  show: (a) => (isValid(a) ? `valid(${value.show(a.value)})` : `invalid(${a.errors.map((entry) => error.show(entry)).join(", ")})`),
});

/**
 * This function gives the codec of the validations. Its JSON is the validation itself.
 *
 * @param value - The codec of the values.
 * @param error - The codec of the errors.
 * @param carrier - The domain of the validations.
 */
export const validationCodec = <T, E>(
  value: Codec<T>,
  error: Codec<E>,
  carrier: Carrier<Validation<T, E>> = validationsOf(value.carrier, error.carrier),
): Codec<Validation<T, E>> =>
  codecOf<Validation<T, E>>(
    carrier,
    (a) => (isValid(a) ? { tag: "valid", value: value.encode.apply(a.value) } : { tag: "invalid", errors: a.errors.map((entry) => error.encode.apply(entry)) }),
    (json) => {
      const good = fieldOfCase(json, "valid", "value");
      if (isSome(good)) return mapResult(value.decode.apply(good.value), valid);
      const list = unwrap(fieldOfCase(json, "invalid", "errors"));
      if (!Array.isArray(list) || list.length === 0) return err("a validation is the tag valid with one value, or the tag invalid with one error or more");
      const decoded = toResult(collectResults(list.map((entry: unknown) => error.decode.apply(entry))));
      return isOk(decoded) ? ok({ tag: "invalid", errors: decoded.value as readonly [E, ...E[]] }) : err(decoded.error.join(", "));
    },
    [
      null,
      "valid",
      {},
      { tag: "valid" },
      { tag: "invalid" },
      { tag: "invalid", errors: [] },
      { tag: "invalid", errors: "a" },
      { tag: "ok", value: null },
      { tag: "valid", value: null, more: null },
      { tag: "invalid", errors: [null], more: null },
      ...value.foreign.map((entry) => ({ tag: "valid", value: entry })),
      ...error.foreign.map((entry) => ({ tag: "invalid", errors: [entry] })),
    ],
  );

/**
 * This function gives the functor of the validations. A validation has no monad, and the type `Validation` tells why.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param carrier - The domain of the validations.
 */
export const validationFunctor = <T, E>(
  value: Carrier<T>,
  error: Carrier<E>,
  functions: readonly Mapping<T, T>[],
  carrier: Carrier<Validation<T, E>> = validationsOf(value, error),
): Functor<Validation<T, E>, T> => ({
  level: "functor",
  name: carrier.name,
  carrier,
  map: { name: "mapValidation", symbol: "map", arity: 2, apply: mapValidation },
  functions,
  claims: { mapIdentity: true, mapComposition: true },
});

/**
 * This function makes the monoid of the validations from a monoid of the values. Two values join, and errors make one
 * list. The identity is the valid identity of the values. The order of the errors is a part of the result, so this
 * monoid is not commutative. A list keeps an error that comes two times, so the monoid is not idempotent.
 *
 * @param monoid - The monoid of the values.
 * @param error - The domain of the errors.
 * @param carrier - The domain of the validations.
 * @param errors - Two different errors. With them, the field `refuted` has a counterexample of the two laws. Two equal
 * errors give no counterexample, and the function then throws a `RangeError`.
 */
export const validationMonoid = <T, E>(
  monoid: Monoid<T>,
  error: Carrier<E>,
  carrier: Carrier<Validation<T, E>> = validationsOf(monoid.carrier, error),
  errors?: readonly [E, E],
): Monoid<Validation<T, E>> => ({
  level: "monoid",
  name: `${monoid.name} or all errors`,
  carrier,
  op: { name: monoid.op.name, symbol: monoid.op.symbol, arity: 2, apply: (a, b) => joinValidations(a, b, monoid.op.apply) },
  identity: { name: monoid.identity.name, symbol: monoid.identity.symbol, arity: 0, value: valid(monoid.identity.value) },
  claims: { closed: true, associative: true, leftIdentity: true, rightIdentity: true },
  ...(errors === undefined ? {} : { refuted: refutedByErrors(error, errors) }),
});

/** This function gives the counterexamples of the monoid of the validations from two different errors. */
const refutedByErrors = <T, E>(error: Carrier<E>, [one, two]: readonly [E, E]): readonly Refutation<Validation<T, E>>[] => {
  if (error.equals(one, two)) throw new RangeError("the two errors of a counterexample are different");
  const [a, b] = [error.show(one), error.show(two)];
  return [
    { law: "commutative", arguments: [invalid(one), invalid(two)], note: `the errors ${a}, ${b} are not the errors ${b}, ${a}` },
    { law: "idempotent", arguments: [invalid(one)], note: `the errors ${a}, ${a} are not the error ${a}` },
  ];
};

// The elements of the types: numbers and texts.

/**
 * The domain of the whole numbers that a double holds with no loss. It does not have `-0`. The entry `/read` accepts `-0`
 * in a value of JSON, because `JSON.parse` gives it. But `JSON.stringify` writes it as `0`, so a codec of `-0` has a loss.
 */
export const WHOLE_NUMBERS: Carrier<number> = {
  name: "whole numbers",
  description: "the integers from -(2^53 - 1) to 2^53 - 1",
  exact: true,
  equals: (a, b) => a === b,
  contains: (a) => Number.isSafeInteger(a) && !Object.is(a, -0),
  sample: (random) => (random.chance(0.1) ? random.pick([0, 1, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) : random.int(-1000, 1000)),
  show: (a) => `${a}`,
};

/** The letters of the sampled texts. One of them has two UTF-16 units. */
const LETTERS: readonly string[] = ["a", "b", "\"", "\n", "é", "😀"];

/** The domain of the texts. A lone surrogate is not in a text of JSON, as in the entry `/read`. */
export const TEXTS: Carrier<string> = {
  name: "texts",
  description: "the strings of JavaScript with no lone surrogate",
  exact: true,
  equals: (a, b) => a === b,
  contains: (a) => typeof a === "string" && a.isWellFormed(),
  sample: (random) => Array.from({ length: random.int(0, 4) }, () => random.pick(LETTERS)).join(""),
  show: (a) => JSON.stringify(a),
};

/** The whole numbers as JSON numbers. */
export const WHOLE_NUMBER_JSON: Codec<number> = codecOf(
  WHOLE_NUMBERS,
  (a) => a,
  (json) => (typeof json === "number" && WHOLE_NUMBERS.contains(json) ? ok(json) : err("a whole number is an integer from -(2^53 - 1) to 2^53 - 1")),
  [1.5, 2 ** 53, -0, "1", null],
);

/** The texts as JSON texts. */
export const TEXT_JSON: Codec<string> = codecOf(TEXTS, (a) => a, (json) => (typeof json === "string" && TEXTS.contains(json) ? ok(json) : err("a text is a string with no lone surrogate")), [1, null, ["a"], "\ud800", "a\udc00"]);

/** The whole numbers under the larger of two values. The smallest member is an identity too, and this structure does not claim it. */
export const NUMBER_MAX: Semigroup<number> & { readonly level: "semigroup" } = {
  level: "semigroup",
  name: "whole numbers (max)",
  carrier: WHOLE_NUMBERS,
  op: { name: "max", symbol: "∨", arity: 2, apply: (a, b) => (a >= b ? a : b) },
  claims: { closed: true, associative: true, commutative: true, idempotent: true },
};

/** The texts under the join of two texts, one after the other. */
export const TEXT_JOIN: Monoid<string> = {
  level: "monoid",
  name: "texts (join)",
  carrier: TEXTS,
  op: { name: "join", symbol: "++", arity: 2, apply: (a, b) => a + b },
  identity: { name: "empty", symbol: "\"\"", arity: 0, value: "" },
  claims: { closed: true, associative: true, leftIdentity: true, rightIdentity: true },
  refuted: [
    { law: "commutative", arguments: ["a", "b"], note: "the text ab is not the text ba" },
    { law: "idempotent", arguments: ["a"], note: "the text aa is not the text a" },
  ],
};

/** The functions on numbers of the law tests. Their order changes the result. */
const NUMBER_FUNCTIONS: readonly Mapping<number, number>[] = [
  { name: "size", symbol: "|a|", arity: 1, apply: Math.abs },
  { name: "at most 100", symbol: "a ∧ 100", arity: 1, apply: (a) => Math.min(a, 100) },
];

/** The functions on texts of the law tests. Their order changes the result. */
const TEXT_FUNCTIONS: readonly Mapping<string, string>[] = [
  { name: "with a mark", symbol: "a!", arity: 1, apply: (a) => `${a}!` },
  { name: "reversed", symbol: "aʳ", arity: 1, apply: (a) => [...a].reverse().join("") },
];

/** This function gives the two steps of the law tests. Each step fails for some numbers, and the caller gives its own failure. */
const stepsOf = <C>(good: (value: number) => C, bad: (reason: string) => C): readonly Mapping<number, C>[] => [
  { name: "one less, when positive", symbol: "a - 1", arity: 1, apply: (a) => (a > 0 ? good(a - 1) : bad("not positive")) },
  { name: "the half, when even", symbol: "a / 2", arity: 1, apply: (a) => (a % 2 === 0 ? good(a / 2) : bad("not even")) },
];

// The types.

/** The domain of the optional numbers. */
export const OPTIONAL_NUMBERS: Carrier<Optional<number>> = optionalsOf(WHOLE_NUMBERS);

/** The optional numbers as JSON. */
export const OPTIONAL_NUMBER_JSON: Codec<Optional<number>> = optionalCodec(WHOLE_NUMBER_JSON, OPTIONAL_NUMBERS);

/** The functor and the monad of the optional numbers. */
export const OPTIONAL_NUMBER_MONAD: Monad<Optional<number>, number> = optionalMonad<number>(WHOLE_NUMBERS, NUMBER_FUNCTIONS, stepsOf<Optional<number>>(some, () => none), OPTIONAL_NUMBERS);

/** The monoid of the larger of two optional numbers. The larger number of an empty list is `none`. */
export const OPTIONAL_NUMBER_MAX: Monoid<Optional<number>> = optionalMonoid(NUMBER_MAX, OPTIONAL_NUMBERS);

/** The domain of the optional texts. */
export const OPTIONAL_TEXTS: Carrier<Optional<string>> = optionalsOf(TEXTS);

/** The optional texts as JSON. */
export const OPTIONAL_TEXT_JSON: Codec<Optional<string>> = optionalCodec(TEXT_JSON, OPTIONAL_TEXTS);

/** The monoid of the join of two optional texts. Its identity is `none`, and not the empty text. */
export const OPTIONAL_TEXT_JOIN: Monoid<Optional<string>> = optionalMonoid(TEXT_JOIN, OPTIONAL_TEXTS);

/** The domain of the results with a number, or with a text as the error. */
export const NUMBER_RESULTS: Carrier<Result<number, string>> = resultsOf(WHOLE_NUMBERS, TEXTS);

/** The results of a number as JSON. */
export const NUMBER_RESULT_JSON: Codec<Result<number, string>> = resultCodec(WHOLE_NUMBER_JSON, TEXT_JSON, NUMBER_RESULTS);

/** The functor and the monad of the results of a number. */
export const NUMBER_RESULT_MONAD: Monad<Result<number, string>, number> = resultMonad<number, string>(WHOLE_NUMBERS, TEXTS, NUMBER_FUNCTIONS, stepsOf<Result<number, string>>(ok, err), NUMBER_RESULTS);

/** The domain of the validations with a text, or with texts as the errors. */
export const TEXT_VALIDATIONS: Carrier<Validation<string, string>> = validationsOf(TEXTS, TEXTS);

/** The validations of a text as JSON. */
export const TEXT_VALIDATION_JSON: Codec<Validation<string, string>> = validationCodec(TEXT_JSON, TEXT_JSON, TEXT_VALIDATIONS);

/** The functor of the validations of a text. */
export const TEXT_VALIDATION_FUNCTOR: Functor<Validation<string, string>, string> = validationFunctor(TEXTS, TEXTS, TEXT_FUNCTIONS, TEXT_VALIDATIONS);

/** The monoid of the validations of a text. It keeps all errors. */
export const TEXT_VALIDATION_JOIN: Monoid<Validation<string, string>> = validationMonoid(TEXT_JOIN, TEXTS, TEXT_VALIDATIONS, ["a", "b"]);

/** The map of a number to its present value. It keeps the larger value, and it has no loss. */
export const NUMBER_TO_OPTIONAL = {
  level: "homomorphism",
  name: "whole numbers → optional whole numbers",
  carrier: WHOLE_NUMBERS as Carrier<number>,
  source: NUMBER_MAX as typeof NUMBER_MAX,
  target: OPTIONAL_NUMBER_MAX as Monoid<Optional<number>>,
  map: { name: "some", symbol: "some", arity: 1, apply: some as (a: number) => Optional<number> },
  back: { name: "unwrap", symbol: "unwrap", arity: 1, apply: unwrap as (a: Optional<number>) => number | undefined },
  claims: { mapClosed: true, keepsOperations: true, injective: true },
} as const;

/** The map of a text to its present value. It keeps the join, and it does not keep the identity. */
export const TEXT_TO_OPTIONAL = {
  level: "structure-map",
  name: "texts → optional texts",
  carrier: TEXTS as Carrier<string>,
  source: TEXT_JOIN as Monoid<string>,
  target: OPTIONAL_TEXT_JOIN as Monoid<Optional<string>>,
  map: { name: "some", symbol: "some", arity: 1, apply: some as (a: string) => Optional<string> },
  back: { name: "unwrap", symbol: "unwrap", arity: 1, apply: unwrap as (a: Optional<string>) => string | undefined },
  claims: { mapClosed: true, keepsOperations: true, injective: true },
  refuted: [{ law: "keepsIdentities", arguments: [], note: "some(\"\") is not none" }],
} as const;

/** The types of this library. The function `checkPackage` of `@mark1russell7/structures/catalog` reads this list. */
export const TYPES = [
  {
    name: "Optional<number>",
    domain: OPTIONAL_NUMBERS as Carrier<Optional<number>>,
    codecs: [OPTIONAL_NUMBER_JSON as Codec<Optional<number>>],
    structures: [OPTIONAL_NUMBER_MONAD as Monad<Optional<number>, number>, OPTIONAL_NUMBER_MAX as Monoid<Optional<number>>],
    maps: [NUMBER_TO_OPTIONAL as typeof NUMBER_TO_OPTIONAL],
  },
  {
    name: "Optional<string>",
    domain: OPTIONAL_TEXTS as Carrier<Optional<string>>,
    codecs: [OPTIONAL_TEXT_JSON as Codec<Optional<string>>],
    structures: [OPTIONAL_TEXT_JOIN as Monoid<Optional<string>>],
    maps: [TEXT_TO_OPTIONAL as typeof TEXT_TO_OPTIONAL],
  },
  {
    name: "Result<number, string>",
    domain: NUMBER_RESULTS as Carrier<Result<number, string>>,
    codecs: [NUMBER_RESULT_JSON as Codec<Result<number, string>>],
    structures: [NUMBER_RESULT_MONAD as Monad<Result<number, string>, number>],
    maps: [],
  },
  {
    name: "Validation<string, string>",
    domain: TEXT_VALIDATIONS as Carrier<Validation<string, string>>,
    codecs: [TEXT_VALIDATION_JSON as Codec<Validation<string, string>>],
    structures: [TEXT_VALIDATION_FUNCTOR as Functor<Validation<string, string>, string>, TEXT_VALIDATION_JOIN as Monoid<Validation<string, string>>],
    maps: [],
  },
] as const;
