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
import { collectResults, err, flatMap, flatMapResult, invalid, isNone, isOk, isSome, isValid, joinOptionals, joinValidations, map, mapResult, mapValidation, none, ok, some, toResult, unwrap, valid, } from "./index.js";
import { isPlainObject } from "./read.js";
const CODEC_CLAIMS = { encodesToJson: true, decodesBack: true, refusesForeign: true };
const MONAD_CLAIMS = {
    mapIdentity: true,
    mapComposition: true,
    unitLeft: true,
    unitRight: true,
    flatMapAssociative: true,
    mapAgrees: true,
};
const codecOf = (carrier, encode, decode, foreign) => ({
    level: "codec",
    name: `${carrier.name} as JSON`,
    carrier,
    encode: { name: "encode", symbol: "encode", arity: 1, apply: encode },
    decode: { name: "decode", symbol: "decode", arity: 1, apply: decode },
    foreign,
    claims: CODEC_CLAIMS,
});
/** This function gives the value of the one field of a case. A value with a different tag or with one more field gives `none`. */
const fieldOfCase = (json, tag, field) => isPlainObject(json) && json["tag"] === tag && Object.hasOwn(json, field) && Object.keys(json).length === 2 ? some(json[field]) : none;
/** The samples of an optional have this part of absent values, and the samples of the others have this part of errors. */
const FAILURES = 0.3;
// The optional.
/**
 * This function gives the domain of the optional values of an element.
 *
 * @param element - The domain of the elements.
 */
export const optionalsOf = (element) => ({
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
export const optionalCodec = (element, carrier = optionalsOf(element.carrier)) => codecOf(carrier, (a) => (isSome(a) ? { tag: "some", value: element.encode.apply(a.value) } : { tag: "none" }), (json) => {
    const present = fieldOfCase(json, "some", "value");
    if (isSome(present))
        return mapResult(element.decode.apply(present.value), some);
    return isPlainObject(json) && json["tag"] === "none" && Object.keys(json).length === 1 ? ok(none) : err("an optional is the tag none, or the tag some with one value");
}, [null, "none", {}, { tag: "some" }, { tag: "none", value: null }, { tag: "some", value: null, more: null }, { tag: "ok", value: null }, ...element.foreign.map((value) => ({ tag: "some", value }))]);
/**
 * This function gives the monad of the optional values of an element. It is the functor of `map` too.
 *
 * @param element - The domain of the elements.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to optional values of the law tests.
 * @param carrier - The domain of the optional values.
 */
export const optionalMonad = (element, functions, arrows, carrier = optionalsOf(element)) => ({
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
export const optionalMonoid = (semigroup, carrier = optionalsOf(semigroup.carrier)) => {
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
export const resultsOf = (value, error) => ({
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
export const resultCodec = (value, error, carrier = resultsOf(value.carrier, error.carrier)) => codecOf(carrier, (a) => (isOk(a) ? { tag: "ok", value: value.encode.apply(a.value) } : { tag: "err", error: error.encode.apply(a.error) }), (json) => {
    const good = fieldOfCase(json, "ok", "value");
    if (isSome(good))
        return mapResult(value.decode.apply(good.value), ok);
    const bad = fieldOfCase(json, "err", "error");
    return isSome(bad) ? mapResult(error.decode.apply(bad.value), err) : err("a result is the tag ok with one value, or the tag err with one error");
}, [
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
]);
/**
 * This function gives the monad of the results. It is the functor of `mapResult` too. An error stops each step after it.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to results of the law tests.
 * @param carrier - The domain of the results.
 */
export const resultMonad = (value, error, functions, arrows, carrier = resultsOf(value, error)) => ({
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
export const validationsOf = (value, error) => ({
    name: `${value.name} or all errors`,
    description: `each value of ${value.name}, and each list of one or more errors of ${error.name}`,
    exact: value.exact && error.exact,
    equals: (a, b) => {
        if (isValid(a))
            return isValid(b) && value.equals(a.value, b.value);
        return !isValid(b) && a.errors.length === b.errors.length && a.errors.every((entry, at) => error.equals(entry, b.errors[at]));
    },
    contains: (a) => (isValid(a) ? value.contains(a.value) : a.tag === "invalid" && a.errors.length > 0 && a.errors.every((entry) => error.contains(entry))),
    sample: (random) => {
        if (!random.chance(FAILURES))
            return valid(value.sample(random));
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
export const validationCodec = (value, error, carrier = validationsOf(value.carrier, error.carrier)) => codecOf(carrier, (a) => (isValid(a) ? { tag: "valid", value: value.encode.apply(a.value) } : { tag: "invalid", errors: a.errors.map((entry) => error.encode.apply(entry)) }), (json) => {
    const good = fieldOfCase(json, "valid", "value");
    if (isSome(good))
        return mapResult(value.decode.apply(good.value), valid);
    const list = unwrap(fieldOfCase(json, "invalid", "errors"));
    if (!Array.isArray(list) || list.length === 0)
        return err("a validation is the tag valid with one value, or the tag invalid with one error or more");
    const decoded = toResult(collectResults(list.map((entry) => error.decode.apply(entry))));
    return isOk(decoded) ? ok({ tag: "invalid", errors: decoded.value }) : err(decoded.error.join(", "));
}, [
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
]);
/**
 * This function gives the functor of the validations. A validation has no monad, and the type `Validation` tells why.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param carrier - The domain of the validations.
 */
export const validationFunctor = (value, error, functions, carrier = validationsOf(value, error)) => ({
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
export const validationMonoid = (monoid, error, carrier = validationsOf(monoid.carrier, error), errors) => ({
    level: "monoid",
    name: `${monoid.name} or all errors`,
    carrier,
    op: { name: monoid.op.name, symbol: monoid.op.symbol, arity: 2, apply: (a, b) => joinValidations(a, b, monoid.op.apply) },
    identity: { name: monoid.identity.name, symbol: monoid.identity.symbol, arity: 0, value: valid(monoid.identity.value) },
    claims: { closed: true, associative: true, leftIdentity: true, rightIdentity: true },
    ...(errors === undefined ? {} : { refuted: refutedByErrors(error, errors) }),
});
/** This function gives the counterexamples of the monoid of the validations from two different errors. */
const refutedByErrors = (error, [one, two]) => {
    if (error.equals(one, two))
        throw new RangeError("the two errors of a counterexample are different");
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
export const WHOLE_NUMBERS = {
    name: "whole numbers",
    description: "the integers from -(2^53 - 1) to 2^53 - 1",
    exact: true,
    equals: (a, b) => a === b,
    contains: (a) => Number.isSafeInteger(a) && !Object.is(a, -0),
    sample: (random) => (random.chance(0.1) ? random.pick([0, 1, -1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) : random.int(-1000, 1000)),
    show: (a) => `${a}`,
};
/** The letters of the sampled texts. One of them has two UTF-16 units. */
const LETTERS = ["a", "b", "\"", "\n", "é", "😀"];
/** The domain of the texts. A lone surrogate is not in a text of JSON, as in the entry `/read`. */
export const TEXTS = {
    name: "texts",
    description: "the strings of JavaScript with no lone surrogate",
    exact: true,
    equals: (a, b) => a === b,
    contains: (a) => typeof a === "string" && a.isWellFormed(),
    sample: (random) => Array.from({ length: random.int(0, 4) }, () => random.pick(LETTERS)).join(""),
    show: (a) => JSON.stringify(a),
};
/** The whole numbers as JSON numbers. */
export const WHOLE_NUMBER_JSON = codecOf(WHOLE_NUMBERS, (a) => a, (json) => (typeof json === "number" && WHOLE_NUMBERS.contains(json) ? ok(json) : err("a whole number is an integer from -(2^53 - 1) to 2^53 - 1")), [1.5, 2 ** 53, -0, "1", null]);
/** The texts as JSON texts. */
export const TEXT_JSON = codecOf(TEXTS, (a) => a, (json) => (typeof json === "string" && TEXTS.contains(json) ? ok(json) : err("a text is a string with no lone surrogate")), [1, null, ["a"], "\ud800", "a\udc00"]);
/** The whole numbers under the larger of two values. The smallest member is an identity too, and this structure does not claim it. */
export const NUMBER_MAX = {
    level: "semigroup",
    name: "whole numbers (max)",
    carrier: WHOLE_NUMBERS,
    op: { name: "max", symbol: "∨", arity: 2, apply: (a, b) => (a >= b ? a : b) },
    claims: { closed: true, associative: true, commutative: true, idempotent: true },
};
/** The texts under the join of two texts, one after the other. */
export const TEXT_JOIN = {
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
const NUMBER_FUNCTIONS = [
    { name: "size", symbol: "|a|", arity: 1, apply: Math.abs },
    { name: "at most 100", symbol: "a ∧ 100", arity: 1, apply: (a) => Math.min(a, 100) },
];
/** The functions on texts of the law tests. Their order changes the result. */
const TEXT_FUNCTIONS = [
    { name: "with a mark", symbol: "a!", arity: 1, apply: (a) => `${a}!` },
    { name: "reversed", symbol: "aʳ", arity: 1, apply: (a) => [...a].reverse().join("") },
];
/** This function gives the two steps of the law tests. Each step fails for some numbers, and the caller gives its own failure. */
const stepsOf = (good, bad) => [
    { name: "one less, when positive", symbol: "a - 1", arity: 1, apply: (a) => (a > 0 ? good(a - 1) : bad("not positive")) },
    { name: "the half, when even", symbol: "a / 2", arity: 1, apply: (a) => (a % 2 === 0 ? good(a / 2) : bad("not even")) },
];
// The types.
/** The domain of the optional numbers. */
export const OPTIONAL_NUMBERS = optionalsOf(WHOLE_NUMBERS);
/** The optional numbers as JSON. */
export const OPTIONAL_NUMBER_JSON = optionalCodec(WHOLE_NUMBER_JSON, OPTIONAL_NUMBERS);
/** The functor and the monad of the optional numbers. */
export const OPTIONAL_NUMBER_MONAD = optionalMonad(WHOLE_NUMBERS, NUMBER_FUNCTIONS, stepsOf(some, () => none), OPTIONAL_NUMBERS);
/** The monoid of the larger of two optional numbers. The larger number of an empty list is `none`. */
export const OPTIONAL_NUMBER_MAX = optionalMonoid(NUMBER_MAX, OPTIONAL_NUMBERS);
/** The domain of the optional texts. */
export const OPTIONAL_TEXTS = optionalsOf(TEXTS);
/** The optional texts as JSON. */
export const OPTIONAL_TEXT_JSON = optionalCodec(TEXT_JSON, OPTIONAL_TEXTS);
/** The monoid of the join of two optional texts. Its identity is `none`, and not the empty text. */
export const OPTIONAL_TEXT_JOIN = optionalMonoid(TEXT_JOIN, OPTIONAL_TEXTS);
/** The domain of the results with a number, or with a text as the error. */
export const NUMBER_RESULTS = resultsOf(WHOLE_NUMBERS, TEXTS);
/** The results of a number as JSON. */
export const NUMBER_RESULT_JSON = resultCodec(WHOLE_NUMBER_JSON, TEXT_JSON, NUMBER_RESULTS);
/** The functor and the monad of the results of a number. */
export const NUMBER_RESULT_MONAD = resultMonad(WHOLE_NUMBERS, TEXTS, NUMBER_FUNCTIONS, stepsOf(ok, err), NUMBER_RESULTS);
/** The domain of the validations with a text, or with texts as the errors. */
export const TEXT_VALIDATIONS = validationsOf(TEXTS, TEXTS);
/** The validations of a text as JSON. */
export const TEXT_VALIDATION_JSON = validationCodec(TEXT_JSON, TEXT_JSON, TEXT_VALIDATIONS);
/** The functor of the validations of a text. */
export const TEXT_VALIDATION_FUNCTOR = validationFunctor(TEXTS, TEXTS, TEXT_FUNCTIONS, TEXT_VALIDATIONS);
/** The monoid of the validations of a text. It keeps all errors. */
export const TEXT_VALIDATION_JOIN = validationMonoid(TEXT_JOIN, TEXTS, TEXT_VALIDATIONS, ["a", "b"]);
/** The map of a number to its present value. It keeps the larger value, and it has no loss. */
export const NUMBER_TO_OPTIONAL = {
    level: "homomorphism",
    name: "whole numbers → optional whole numbers",
    carrier: WHOLE_NUMBERS,
    source: NUMBER_MAX,
    target: OPTIONAL_NUMBER_MAX,
    map: { name: "some", symbol: "some", arity: 1, apply: some },
    back: { name: "unwrap", symbol: "unwrap", arity: 1, apply: unwrap },
    claims: { mapClosed: true, keepsOperations: true, injective: true },
};
/** The map of a text to its present value. It keeps the join, and it does not keep the identity. */
export const TEXT_TO_OPTIONAL = {
    level: "structure-map",
    name: "texts → optional texts",
    carrier: TEXTS,
    source: TEXT_JOIN,
    target: OPTIONAL_TEXT_JOIN,
    map: { name: "some", symbol: "some", arity: 1, apply: some },
    back: { name: "unwrap", symbol: "unwrap", arity: 1, apply: unwrap },
    claims: { mapClosed: true, keepsOperations: true, injective: true },
    refuted: [{ law: "keepsIdentities", arguments: [], note: "some(\"\") is not none" }],
};
/** The types of this library. The function `checkPackage` of `@mark1russell7/structures/catalog` reads this list. */
export const TYPES = [
    {
        name: "Optional<number>",
        domain: OPTIONAL_NUMBERS,
        codecs: [OPTIONAL_NUMBER_JSON],
        structures: [OPTIONAL_NUMBER_MONAD, OPTIONAL_NUMBER_MAX],
        maps: [NUMBER_TO_OPTIONAL],
    },
    {
        name: "Optional<string>",
        domain: OPTIONAL_TEXTS,
        codecs: [OPTIONAL_TEXT_JSON],
        structures: [OPTIONAL_TEXT_JOIN],
        maps: [TEXT_TO_OPTIONAL],
    },
    {
        name: "Result<number, string>",
        domain: NUMBER_RESULTS,
        codecs: [NUMBER_RESULT_JSON],
        structures: [NUMBER_RESULT_MONAD],
        maps: [],
    },
    {
        name: "Validation<string, string>",
        domain: TEXT_VALIDATIONS,
        codecs: [TEXT_VALIDATION_JSON],
        structures: [TEXT_VALIDATION_FUNCTOR, TEXT_VALIDATION_JOIN],
        maps: [],
    },
];
//# sourceMappingURL=structure.js.map