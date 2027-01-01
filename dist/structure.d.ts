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
import { type Optional, type Result, type Validation } from "./index.js";
import { type JsonValue } from "./read.js";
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
    readonly identity: {
        readonly name: string;
        readonly symbol: string;
        readonly arity: 0;
        readonly value: T;
    };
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
    readonly claims: {
        readonly encodesToJson: true;
        readonly decodesBack: true;
        readonly refusesForeign: true;
    };
}
/**
 * This function gives the domain of the optional values of an element.
 *
 * @param element - The domain of the elements.
 */
export declare const optionalsOf: <T>(element: Carrier<T>) => Carrier<Optional<T>>;
/**
 * This function gives the codec of the optional values of an element. Its JSON is the optional itself.
 *
 * @param element - The codec of the elements.
 * @param carrier - The domain of the optional values.
 */
export declare const optionalCodec: <T>(element: Codec<T>, carrier?: Carrier<Optional<T>>) => Codec<Optional<T>>;
/**
 * This function gives the monad of the optional values of an element. It is the functor of `map` too.
 *
 * @param element - The domain of the elements.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to optional values of the law tests.
 * @param carrier - The domain of the optional values.
 */
export declare const optionalMonad: <T>(element: Carrier<T>, functions: readonly Mapping<T, T>[], arrows: readonly Mapping<T, Optional<T>>[], carrier?: Carrier<Optional<T>>) => Monad<Optional<T>, T>;
/**
 * This function makes a monoid from a semigroup. Two present values join with the operation of the semigroup, and the
 * absent value is the identity. The monoid is commutative or idempotent when the semigroup is.
 *
 * A semigroup can have an identity `e` of its own. The value `some(e)` is then not the identity of the new monoid.
 *
 * @param semigroup - The semigroup of the elements.
 * @param carrier - The domain of the optional values.
 */
export declare const optionalMonoid: <T>(semigroup: Semigroup<T>, carrier?: Carrier<Optional<T>>) => Monoid<Optional<T>>;
/**
 * This function gives the domain of the results with a value of `value` or an error of `error`.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 */
export declare const resultsOf: <T, E>(value: Carrier<T>, error: Carrier<E>) => Carrier<Result<T, E>>;
/**
 * This function gives the codec of the results. Its JSON is the result itself.
 *
 * @param value - The codec of the values.
 * @param error - The codec of the errors.
 * @param carrier - The domain of the results.
 */
export declare const resultCodec: <T, E>(value: Codec<T>, error: Codec<E>, carrier?: Carrier<Result<T, E>>) => Codec<Result<T, E>>;
/**
 * This function gives the monad of the results. It is the functor of `mapResult` too. An error stops each step after it.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param arrows - The functions to results of the law tests.
 * @param carrier - The domain of the results.
 */
export declare const resultMonad: <T, E>(value: Carrier<T>, error: Carrier<E>, functions: readonly Mapping<T, T>[], arrows: readonly Mapping<T, Result<T, E>>[], carrier?: Carrier<Result<T, E>>) => Monad<Result<T, E>, T>;
/**
 * This function gives the domain of the validations with a value of `value` or with errors of `error`.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 */
export declare const validationsOf: <T, E>(value: Carrier<T>, error: Carrier<E>) => Carrier<Validation<T, E>>;
/**
 * This function gives the codec of the validations. Its JSON is the validation itself.
 *
 * @param value - The codec of the values.
 * @param error - The codec of the errors.
 * @param carrier - The domain of the validations.
 */
export declare const validationCodec: <T, E>(value: Codec<T>, error: Codec<E>, carrier?: Carrier<Validation<T, E>>) => Codec<Validation<T, E>>;
/**
 * This function gives the functor of the validations. A validation has no monad, and the type `Validation` tells why.
 *
 * @param value - The domain of the values.
 * @param error - The domain of the errors.
 * @param functions - The functions of the law tests.
 * @param carrier - The domain of the validations.
 */
export declare const validationFunctor: <T, E>(value: Carrier<T>, error: Carrier<E>, functions: readonly Mapping<T, T>[], carrier?: Carrier<Validation<T, E>>) => Functor<Validation<T, E>, T>;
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
export declare const validationMonoid: <T, E>(monoid: Monoid<T>, error: Carrier<E>, carrier?: Carrier<Validation<T, E>>, errors?: readonly [E, E]) => Monoid<Validation<T, E>>;
/**
 * The domain of the whole numbers that a double holds with no loss. It does not have `-0`. The entry `/read` accepts `-0`
 * in a value of JSON, because `JSON.parse` gives it. But `JSON.stringify` writes it as `0`, so a codec of `-0` has a loss.
 */
export declare const WHOLE_NUMBERS: Carrier<number>;
/** The domain of the texts. A lone surrogate is not in a text of JSON, as in the entry `/read`. */
export declare const TEXTS: Carrier<string>;
/** The whole numbers as JSON numbers. */
export declare const WHOLE_NUMBER_JSON: Codec<number>;
/** The texts as JSON texts. */
export declare const TEXT_JSON: Codec<string>;
/** The whole numbers under the larger of two values. The smallest member is an identity too, and this structure does not claim it. */
export declare const NUMBER_MAX: Semigroup<number> & {
    readonly level: "semigroup";
};
/** The texts under the join of two texts, one after the other. */
export declare const TEXT_JOIN: Monoid<string>;
/** The domain of the optional numbers. */
export declare const OPTIONAL_NUMBERS: Carrier<Optional<number>>;
/** The optional numbers as JSON. */
export declare const OPTIONAL_NUMBER_JSON: Codec<Optional<number>>;
/** The functor and the monad of the optional numbers. */
export declare const OPTIONAL_NUMBER_MONAD: Monad<Optional<number>, number>;
/** The monoid of the larger of two optional numbers. The larger number of an empty list is `none`. */
export declare const OPTIONAL_NUMBER_MAX: Monoid<Optional<number>>;
/** The domain of the optional texts. */
export declare const OPTIONAL_TEXTS: Carrier<Optional<string>>;
/** The optional texts as JSON. */
export declare const OPTIONAL_TEXT_JSON: Codec<Optional<string>>;
/** The monoid of the join of two optional texts. Its identity is `none`, and not the empty text. */
export declare const OPTIONAL_TEXT_JOIN: Monoid<Optional<string>>;
/** The domain of the results with a number, or with a text as the error. */
export declare const NUMBER_RESULTS: Carrier<Result<number, string>>;
/** The results of a number as JSON. */
export declare const NUMBER_RESULT_JSON: Codec<Result<number, string>>;
/** The functor and the monad of the results of a number. */
export declare const NUMBER_RESULT_MONAD: Monad<Result<number, string>, number>;
/** The domain of the validations with a text, or with texts as the errors. */
export declare const TEXT_VALIDATIONS: Carrier<Validation<string, string>>;
/** The validations of a text as JSON. */
export declare const TEXT_VALIDATION_JSON: Codec<Validation<string, string>>;
/** The functor of the validations of a text. */
export declare const TEXT_VALIDATION_FUNCTOR: Functor<Validation<string, string>, string>;
/** The monoid of the validations of a text. It keeps all errors. */
export declare const TEXT_VALIDATION_JOIN: Monoid<Validation<string, string>>;
/** The map of a number to its present value. It keeps the larger value, and it has no loss. */
export declare const NUMBER_TO_OPTIONAL: {
    readonly level: "homomorphism";
    readonly name: "whole numbers → optional whole numbers";
    readonly carrier: Carrier<number>;
    readonly source: typeof NUMBER_MAX;
    readonly target: Monoid<Optional<number>>;
    readonly map: {
        readonly name: "some";
        readonly symbol: "some";
        readonly arity: 1;
        readonly apply: (a: number) => Optional<number>;
    };
    readonly back: {
        readonly name: "unwrap";
        readonly symbol: "unwrap";
        readonly arity: 1;
        readonly apply: (a: Optional<number>) => number | undefined;
    };
    readonly claims: {
        readonly mapClosed: true;
        readonly keepsOperations: true;
        readonly injective: true;
    };
};
/** The map of a text to its present value. It keeps the join, and it does not keep the identity. */
export declare const TEXT_TO_OPTIONAL: {
    readonly level: "structure-map";
    readonly name: "texts → optional texts";
    readonly carrier: Carrier<string>;
    readonly source: Monoid<string>;
    readonly target: Monoid<Optional<string>>;
    readonly map: {
        readonly name: "some";
        readonly symbol: "some";
        readonly arity: 1;
        readonly apply: (a: string) => Optional<string>;
    };
    readonly back: {
        readonly name: "unwrap";
        readonly symbol: "unwrap";
        readonly arity: 1;
        readonly apply: (a: Optional<string>) => string | undefined;
    };
    readonly claims: {
        readonly mapClosed: true;
        readonly keepsOperations: true;
        readonly injective: true;
    };
    readonly refuted: readonly [{
        readonly law: "keepsIdentities";
        readonly arguments: readonly [];
        readonly note: "some(\"\") is not none";
    }];
};
/** The types of this library. The function `checkPackage` of `@mark1russell7/structures/catalog` reads this list. */
export declare const TYPES: readonly [{
    readonly name: "Optional<number>";
    readonly domain: Carrier<Optional<number>>;
    readonly codecs: readonly [Codec<Optional<number>>];
    readonly structures: readonly [Monad<Optional<number>, number>, Monoid<Optional<number>>];
    readonly maps: readonly [typeof NUMBER_TO_OPTIONAL];
}, {
    readonly name: "Optional<string>";
    readonly domain: Carrier<Optional<string>>;
    readonly codecs: readonly [Codec<Optional<string>>];
    readonly structures: readonly [Monoid<Optional<string>>];
    readonly maps: readonly [typeof TEXT_TO_OPTIONAL];
}, {
    readonly name: "Result<number, string>";
    readonly domain: Carrier<Result<number, string>>;
    readonly codecs: readonly [Codec<Result<number, string>>];
    readonly structures: readonly [Monad<Result<number, string>, number>];
    readonly maps: readonly [];
}, {
    readonly name: "Validation<string, string>";
    readonly domain: Carrier<Validation<string, string>>;
    readonly codecs: readonly [Codec<Validation<string, string>>];
    readonly structures: readonly [Functor<Validation<string, string>, string>, Monoid<Validation<string, string>>];
    readonly maps: readonly [];
}];
//# sourceMappingURL=structure.d.ts.map