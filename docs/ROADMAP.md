# Roadmap

This file is the plan of optional. The Status page of the site reads it.

| ID | Item | Status | Summary |
| --- | --- | --- | --- |
| O1 | The conventions check in CI | in progress | CI starts `pnpm check:conventions` of `@mark1russell7/conventions` 0.22.0. A run of `main` then ends, and a newer push cancels only the run of a pull request. |
| O6 | JSON Schema checks | in progress | The entry `/schema` checks a value against a JSON Schema of draft 2020-12. It gives the JSON Pointer of each bad field. The official test suite and a site page under a content security policy with no `unsafe-eval` check it. Version 1.7.0. The function `checkSchema` does the check in one call with data only, in the next MINOR. |
| O7 | More decoders of the entry `/read` | in progress | The entry `/read` gets `decodePattern`, `decodeAbsentOr`, `decodeUniqueList`, a JSON value decoder with a depth limit and the unsafe-key check. Version 1.8.0. `checkFields` gives the error of each bad field, in the next MINOR. Local copies in other repositories move to them after the release. |
| O10 | The structures of the types | in progress | The entry `/structure` gives the monads of the optional and of the result, and the monoid of an optional whose value has a join. `collectResults` gives all errors of a list as a `Validation`. The tests check each claim on random values, and a wrong operation fails each one. The check of `@mark1russell7/structures` can read the entry after the release, in the next MINOR. |
| O4 | A reader of HTTP dates | done | `readHttpTime` in the entry `/read` reads the dates of RFC 9110 and RFC 5322, for example `Wed, 18 Nov 2026 10:30:00 GMT`. The feeds that read these dates with `Date.parse` move to it after the release. Version 1.5.0. |
| O5 | The plain object check | done | `isPlainObject` in the entry `/read` is true for a record whose prototype is `Object.prototype` or `null`. The local copies of the repositories move to it. Version 1.4.0. |
| O3 | Typed reads of unknown values | done | The entry `@mark1russell7/optional/read` has the record check, readers that give `undefined` for a wrong type, and decoders that give the path of the first bad field. Version 1.3.0. |
| O2 | No build output in git | not started | Git keeps `dist/`, because render and Vex install this package from git. When render and Vex install it from npm, `dist/` goes out of git. Until then, the rules `no-build-output` and `typed-scripts` keep an exception for `dist/`. |
| O8 | Mutation tests | in progress | The lane `mutation.json` has the package as one part, and `mutation.yml` starts it each week. A pull request that changes the lane starts the tests under Stryker with no mutant. The full run 52228789109 of 2026-12-28 read 79.66 % (1821 of 2286 mutants), and `gate` in `mutation.json` holds 79 %. |
| O9 | The speed gate of the typed reads | in progress | `bench/speed-gate.ts` times `dist/` of the base commit and of the head on the shared bench harness, in fresh processes. The workflow that starts it is a patch in `notes/`. The limits from runs in CI come after the workflow. |
