/**
 * The Optional and the Result of the family. An optional is a value that is present (`Some`) or absent (`None`).
 * `fromSentinel` and `toSentinel` convert between this form and a sentinel form.
 *
 * A result is a value (`Ok`) or an error (`Err`). `fromOptional` and `toOptional` convert between the two.
 * A validation is a value (`Valid`) or all errors (`Invalid`). `collectResults` makes it from a list of results.
 */
/** The absence of a value. */
export type None = {
    readonly tag: "none";
};
/** A present value. */
export type Some<T> = {
    /** The mark of a value that is present. */
    readonly tag: "some";
    /** The value. */
    readonly value: T;
};
/** A value that is present (`Some`) or absent (`None`). It replaces `null`, `undefined` and exceptions. */
export type Optional<T> = None | Some<T>;
/** The one absent value. */
export declare const none: None;
/** This function wraps a present value. */
export declare const some: <T>(value: T) => Some<T>;
/** This function tells if an optional is absent. */
export declare const isNone: <T>(o: Optional<T>) => o is None;
/** This function tells if an optional is present. */
export declare const isSome: <T>(o: Optional<T>) => o is Some<T>;
/** This function applies `f` to a present value. An absent value stays absent. */
export declare const map: <T, U>(o: Optional<T>, f: (v: T) => U) => Optional<U>;
/** This function applies `f`, which gives an optional, to a present value. An absent value stays absent. */
export declare const flatMap: <T, U>(o: Optional<T>, f: (v: T) => Optional<U>) => Optional<U>;
/**
 * This function keeps a present value when `p` gives `true` for it. Otherwise, the result is absent. A type guard `p`
 * narrows the type of the value.
 */
export declare function filter<T, S extends T>(o: Optional<T>, p: (v: T) => v is S): Optional<S>;
export declare function filter<T>(o: Optional<T>, p: (v: T) => boolean): Optional<T>;
/**
 * This function joins two optionals. Two present values become the present value of `join`. With one present value, the
 * result is that optional. With no present value, the result is `none`.
 *
 * When `join` is associative, this join is associative too, and `none` is its identity.
 */
export declare const joinOptionals: <T>(a: Optional<T>, b: Optional<T>, join: (x: T, y: T) => T) => Optional<T>;
/** This function gives the present value, or `undefined`. */
export declare const unwrap: <T>(o: Optional<T>) => T | undefined;
/** This function gives the present value, or `fallback`. */
export declare const getOr: <T, U>(o: Optional<T>, fallback: U) => T | U;
/** This function wraps a value, and gives `none` for `null` and `undefined`. */
export declare const fromNullable: <T>(value: T | null | undefined) => Optional<NonNullable<T>>;
/**
 * This function changes a value of the sentinel form into an optional. In the sentinel form, the value `sentinel`
 * means "absent", for example a symbol `NotFound`. The sentinel `NaN` is equal to `NaN`, and `0` is equal to `-0`.
 */
export declare const fromSentinel: <T, S>(value: T | S, sentinel: S) => Optional<T>;
/** This function changes an optional into the sentinel form: an absent value becomes `sentinel`. */
export declare const toSentinel: <T, S>(o: Optional<T>, sentinel: S) => T | S;
/** A value of a step that succeeded. */
export type Ok<T> = {
    /** The mark of a result with a value. */
    readonly tag: "ok";
    /** The value. */
    readonly value: T;
};
/** The error of a step that failed. */
export type Err<E> = {
    /** The mark of a result with an error. */
    readonly tag: "err";
    /** The error. */
    readonly error: E;
};
/**
 * A value (`Ok`) or an error (`Err`). It replaces a thrown exception when the caller must handle the error. It has the
 * same algebra as `Optional`, but its failure case carries an error.
 */
export type Result<T, E> = Ok<T> | Err<E>;
/** This function wraps a value of a step that succeeded. */
export declare const ok: <T>(value: T) => Ok<T>;
/** This function wraps the error of a step that failed. */
export declare const err: <E>(error: E) => Err<E>;
/** This function tells if a result is a value. */
export declare const isOk: <T, E>(r: Result<T, E>) => r is Ok<T>;
/** This function tells if a result is an error. */
export declare const isErr: <T, E>(r: Result<T, E>) => r is Err<E>;
/** This function applies `f` to a value. An error stays the same. */
export declare const mapResult: <T, U, E>(r: Result<T, E>, f: (v: T) => U) => Result<U, E>;
/** This function applies `f` to an error. A value stays the same. */
export declare const mapErr: <T, E, F>(r: Result<T, E>, f: (e: E) => F) => Result<T, F>;
/** This function applies `f`, which gives a result, to a value. An error stays the same. */
export declare const flatMapResult: <T, U, E, F = E>(r: Result<T, E>, f: (v: T) => Result<U, F>) => Result<U, E | F>;
type PromiseOnly<P> = 0 extends 1 & P ? never : P;
/** This function gives the value, or `fallback` for an error. */
export declare const getOkOr: <T, U, E>(r: Result<T, E>, fallback: U) => T | U;
/**
 * This form takes a function that gives a promise. Its result is `ok` of the promise, also when the promise rejects
 * later. Thus it does not catch the rejection.
 *
 * @deprecated Use `tryCatchAsync` for a function that gives a promise.
 */
export declare function tryCatch<P extends PromiseLike<unknown>>(f: () => PromiseOnly<P>): Result<P, unknown>;
export declare function tryCatch<P extends PromiseLike<unknown>, E>(f: () => PromiseOnly<P>, onError: (thrown: unknown) => E): Result<P, E>;
/**
 * This function starts `f`, and gives its value as `ok`. When `f` throws, the result is `err` of the thrown value, or of
 * `onError` of the thrown value. It does not wait for a promise: `tryCatchAsync` does that.
 */
export declare function tryCatch<T>(f: () => T): Result<T, unknown>;
export declare function tryCatch<T, E>(f: () => T, onError: (thrown: unknown) => E): Result<T, E>;
/**
 * This function starts `f` and waits for its promise. It gives the value as `ok`. When `f` throws or its promise
 * rejects, the result is `err` of the reason, or of `onError` of the reason. The promise of this function does not
 * reject, except when `onError` throws.
 */
export declare function tryCatchAsync<T>(f: () => T | PromiseLike<T>): Promise<Result<T, unknown>>;
export declare function tryCatchAsync<T, E>(f: () => T | PromiseLike<T>, onError: (thrown: unknown) => E): Promise<Result<T, E>>;
/** This function changes an optional into a result: a present value becomes `ok`, and `none` becomes `err(error)`. */
export declare const fromOptional: <T, E>(o: Optional<T>, error: E) => Result<T, E>;
/** This function changes a result into an optional: a value becomes `some`, and an error becomes `none`. */
export declare const toOptional: <T, E>(r: Result<T, E>) => Optional<T>;
/** The value of a check that found no error. */
export type Valid<T> = {
    /** The mark of a validation with a value. */
    readonly tag: "valid";
    /** The value. */
    readonly value: T;
};
/** The errors of a check that found one error or more. */
export type Invalid<E> = {
    /** The mark of a validation with errors. */
    readonly tag: "invalid";
    /** The errors, in the order of the checks. */
    readonly errors: readonly [E, ...E[]];
};
/**
 * A value (`Valid`) or all errors (`Invalid`). It is a functor, and it is not a monad. Thus it has its own name, its own
 * tags and no `flatMap`.
 *
 * In a monad, the join of `a` and `b` agrees with `flatMap(a, (x) => map(b, (y) => join(x, y)))`. Here this law fails.
 * When `a` has only errors, `flatMap` has no value for its function, so it cannot read the errors of `b`. For
 * `invalid(1)` and `invalid(2)`, `joinValidations` gives the errors 1 and 2, and `flatMap` gives only 1.
 *
 * Use `toResult` for a step that needs the value of the step before it.
 */
export type Validation<T, E> = Valid<T> | Invalid<E>;
/** This function wraps the value of a check that found no error. */
export declare const valid: <T>(value: T) => Valid<T>;
/** This function wraps the errors of a check. There is one error or more. For a list of errors, use `invalidOf`. */
export declare const invalid: <E>(...errors: readonly [E, ...E[]]) => Invalid<E>;
/**
 * This function wraps a list of errors. The list has one error or more, and it has no limit of its length. The engine
 * limits the count of the arguments of `invalid`.
 */
export declare const invalidOf: <E>(errors: readonly [E, ...E[]]) => Invalid<E>;
/** This function tells if a validation is a value. */
export declare const isValid: <T, E>(v: Validation<T, E>) => v is Valid<T>;
/** This function applies `f` to a value. The errors stay the same. */
export declare const mapValidation: <T, U, E>(v: Validation<T, E>, f: (value: T) => U) => Validation<U, E>;
/**
 * This function joins two validations. Two values become the value of `join`. Otherwise, the result has the errors of `a`
 * and then the errors of `b`.
 *
 * Each join copies the two lists of errors. Thus the cost of a fold over a list grows with the square of the count of
 * errors. Use `collectResults` for a list: it makes one list of errors.
 */
export declare const joinValidations: <A, B, C, E, F = E>(a: Validation<A, E>, b: Validation<B, F>, join: (x: A, y: B) => C) => Validation<C, E | F>;
/** This function gives the values of a list of results. When one result or more is an error, it gives all errors in the order of the list. */
export declare const collectResults: <T, E>(results: Iterable<Result<T, E>>) => Validation<readonly T[], E>;
/** This function changes a result into a validation: a value becomes `valid`, and an error becomes `invalid`. */
export declare const fromResult: <T, E>(r: Result<T, E>) => Validation<T, E>;
/** This function changes a validation into a result, and keeps all errors. */
export declare const toResult: <T, E>(v: Validation<T, E>) => Result<T, readonly [E, ...E[]]>;
export {};
//# sourceMappingURL=index.d.ts.map