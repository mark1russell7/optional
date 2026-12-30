/**
 * The rule `linear` for the patterns of a JSON Schema. The entry `/schema` uses this file, and the package does not export it.
 *
 * A regular expression of JavaScript tries one path, and goes back for the next path when the first one fails. The count
 * of paths can grow faster than the text. This file reads the syntax of a pattern, and gives an upper bound of the steps.
 * The bound is linear in the text, or the rule refuses the pattern. The rule refuses each pattern that it cannot bound,
 * so it also refuses some patterns that are fast.
 */
/** The steps for each character of a text that the rule permits. */
export declare const MOST_STEPS_PER_CHARACTER = 256;
/** The steps before the first character that the rule permits. */
export declare const MOST_FIXED_STEPS = 10000;
/** The characters of a pattern, and the levels of its groups, that the rule reads. */
export declare const MOST_PATTERN_LENGTH = 2000;
/** The upper bound of the steps of a pattern on a text of `n` characters: `fixed + perCharacter * n`. */
export interface PatternBound {
    readonly fixed: number;
    readonly perCharacter: number;
}
/**
 * This function gives the upper bound of the steps of a regular expression, or the reason that the rule refuses it. The
 * engine must accept `source` in the mode `unicode`.
 */
export declare function patternBound(source: string, unicode: boolean): PatternBound | string;
//# sourceMappingURL=pattern.d.ts.map