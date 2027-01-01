/**
 * The small functions that the entries `/read` and `/schema` share. The package does not export this file.
 */
/**
 * This function makes the regular expression of a pattern of JSON Schema. It tries the Unicode mode first, as the
 * specification recommends. A pattern that only the old mode reads, for example `\-`, gets the old mode. A bad pattern
 * throws the `SyntaxError` of the Unicode mode.
 */
export declare function regexOf(source: string): RegExp;
/** This function tells if an exception is the end of the stack. The text and the class are different in each engine. */
export declare const isStackEnd: (reason: unknown) => boolean;
/** This function gives a count with its word, for example `1 item` and `2 items`. */
export declare const counted: (count: number, word: string) => string;
//# sourceMappingURL=internal.d.ts.map