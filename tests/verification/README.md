# Checking the editor with TLA-ts

Seven bounded searches found **10 broken safety properties** on the original editor and none after the fixes. `-continue` reported 320 traces, including different inputs and continuations of earlier failures. Those are not 320 independent defects.

## Reproduce both runs

Use a clean checkout of the PR branch with Node 26.15.1, npm and Bun 1.4.4. The first commit adds only models and tests to `74463b0`. Run these commands at the repository root on **each** revision: `git switch --detach ef61e21044b6e281227f21ca11d622c4d4ff6c5d` for the original, then `git switch -` for the fix.

```sh
bun install --frozen-lockfile
npx --yes tla@0.0.22 'tests/verification/*.tla.ts' -noTE -strictThrows -frame -continue
bun test
bun run build
bunx playwright install chromium --only-shell
bun run test:e2e --project=desktop -g 'reports only|reload restores|late clipboard|reopening|out-of-order|cancelled lookup|finishing a PNG'
```

Expect exit 12 from the checker, six failing unit cases and seven failing desktop cases before the fix. Run each command even if the previous one fails. All should exit 0 afterwards. `bun run release:check` also runs the existing tests, mobile Chromium profile and dependency audit. It does not run TLA-ts.

## Each counterexample maps to a call or callback

Locations below refer to the original source. The checker's `ProgramCode` coordinates refer to generated TLA+. Use the action and arguments in each state to find the corresponding TypeScript below.

| Invariant (reports)            | Steps to a failure                                                                                                                                                                            | Original source                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `stableIdentity` (2)           | Enter `A/b.GIT.git` → normalize to `A/b.GIT` → parse again as `A/b`. For `A/.git.git` the second parse throws. The editor now rejects repeated suffixes on the first parse.                   | `src/model.ts:97-118`, called at `src/main.ts:244` and `src/github.ts:14` |
| `preservesWholeCharacters` (3) | Leave one UTF-16 unit before the title (140) or owner/language (80) limit → append 🚀 → validate. The slice leaves half a pair at all three spread values.                                    | `src/model.ts:156-160`                                                    |
| `keepsOtherSaves` (10)         | A saves its design → B's storage read fails during a save or removal → B writes its stale list over A.                                                                                        | `src/lib/library.ts:23-44,57-94`                                          |
| `respectsOtherDeletions` (10)  | A saves → B saves and caches A → A removes its design → B's read fails on removal → B writes A back. A tab that loses storage now stays in memory until reload.                               | `src/lib/library.ts:23-44,57-94`                                          |
| `savedMeansStored` (6)         | Open the default or a shared link with empty storage → the footer says “Saved locally” before any save.                                                                                       | `index.html:326`, `src/main.ts:47-68`                                     |
| `keepsLatestEdit` (208)        | Open a saved design → edit its title → reopen its row before the 450 ms save. The row captured the old design before the flush and queues it again.                                           | `src/ui/library.ts:56`, `src/main.ts:151-153,225-238,304-314`             |
| `reloadRestoresSave` (32)      | Open a link → edit → save → reload prefers the old hash. Alternatively start a copy → edit → save → clipboard denial restores the stale hash.                                                 | `src/main.ts:57-68,170-177,203-207,428-438`                               |
| `onlyLatestResult` (39)        | Start file 0 → start file 1 or a GitHub lookup → file 0 finishes. An obsolete success can replace the design and an error can replace feedback. Reset and page hide also invalidate requests. | `src/main.ts:217-238,253-283,408-427,440-455`                             |
| `noOrphanLoadingMessage` (8)   | Start a lookup → hide page → abort settles while hidden → restore. The controls unlock but still say “Loading repository…”.                                                                   | `src/main.ts:256-283,440-455`                                             |
| `downloadOnlyReadyPreview` (2) | Render → start PNG → edit → finish export while the new preview is pending or failed. The old export enables download.                                                                        | `src/main.ts:179-202,377-398`                                             |

## What the searches cover

Counts are **generated / distinct / depth**. Every queue drained on both runs. The models use the same inputs and properties before and after. There are no fairness assumptions or search constraints.

| Model        |          Before |         After | Bounds and interface                                                                                                                                                           |
| ------------ | --------------: | ------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `artwork`    |     10 / 10 / 2 |   10 / 10 / 2 | Imports title wrapping and palette generation for 3 strings × widths 1, 2, 5 with one unit per code point. Checks RGB ranges and both mesh channels at 3 × 3 control points.   |
| `library`    |    577 / 72 / 7 |  433 / 54 / 6 | Imports `DesignLibrary`. Two tabs own disjoint keys. One has normal, read-failing or write-failing storage per operation. Save/remove calls are atomic, including both writes. |
| `recipe`     |     10 / 10 / 2 |   10 / 10 / 2 | Imports validation and JSON serialization/parsing. Space for 0, 1 or 2 units, spread 39, 100 or 181.                                                                           |
| `repository` |       7 / 7 / 2 |     7 / 7 / 2 | Imports `parseRepository` for six owner/name strings covering ordinary, dot and suffix cases.                                                                                  |
| `autosave`   | 2919 / 519 / 11 | 611 / 111 / 8 | One repository, three opening modes, two possible edit values, one debounce timer and one clipboard operation at a time. Successful persistence.                               |
| `requests`   |   549 / 123 / 8 |  217 / 42 / 6 | At most two starts total, GitHub or file. Success/error in either order, reset, hide and restore. One GitHub request at a time.                                                |
| `export`     |      21 / 8 / 6 |    15 / 6 / 5 | One current render and one export. Stale font callbacks do nothing. Export success and failure share cleanup.                                                                  |

The last three models represent `src/main.ts` callbacks as synchronous actions split at async boundaries. Their transitions mirror the changes in the editor; they don't execute the DOM. Playwright independently replays the races in the built application with controlled completions and synthetic page events. Keep the actions in sync when changing handlers.

These are separate safety checks, not a proof of the whole program or eventual progress. They exclude arbitrary strings, simultaneous storage steps inside a call, partial writes, live network behavior, browser scheduling, actual back-forward cache admission, pixel fidelity and deployment scripts. Unit tests separately exercise the 30-design cap, URL parsing, link encoding and gradient output.
