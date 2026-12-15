# Hosting the Bentonville replica

The verified replica package (`bta6-1c53c2cf925054341eb0`) is the default world for every visitor. `?map=original` forces the original map. If the replica fails to load, the game falls back to the original automatically (`src/worldChoice.ts`).

**Publication decision.** Rahul Viswanath decided on Dec 15 2026 to publish the replica as the live world. `docs/REPLICA-DATA-SOURCES.md` records, per source, what each public page states; several municipal and state layers state no terms (marked unresolved there). Publishing proceeds despite those open items as the owner's explicit decision; the credits screen and `CREDITS.md` credit the data publishers, and a takedown or independent OSM/3DEP rebuild is the fallback (see REPLICA-PUBLIC-RELEASE.md).

## Chosen approach: static files committed to the repo

`public/replica/v1/` is tracked by git. Vite copies `public/` into `dist/`, so Vercel's Git build serves the archive as ordinary static assets from the same deployment. No Vercel or GitHub setting changes, no Git LFS, no external host.

| Number | Value |
| --- | --- |
| Files | 778 |
| Bytes | 287,364,194 total tracked (274 MiB); 271,419,435 of that is the hash-verified tile/navigation payload, the rest is ortho-detail imagery and notes |
| Largest file | 9.7 MB (`tiles/0_-2.glb`) |
| `tiles/` | 242 MB (310 GLB + 632 collision groups) |
| `navigation/` | 19 MB; `ortho-detail/` 15 MB |
| Git history growth | ~175 MB compressed (`.git` 85 MB to 259 MB) |

## Limits checked (official pages, read Dec 15 2026)

| Limit | Value | Source | Our use |
| --- | --- | --- | --- |
| Vercel CLI upload of source files | Hobby 100 MB, Pro 1 GB | vercel.com/docs/limits | Not applicable: we deploy through the Git integration, which clones the repo on Vercel's side. A `vercel deploy` CLI upload of this tree would exceed the Hobby cap. |
| Max files in a CLI deployment | 15,000 | vercel.com/docs/limits | 778 |
| Build output files | no upper bound listed; 100,000+ slows builds | vercel.com/docs/limits | ~800 |
| Build container disk | 64 GB | vercel.com/docs/builds/managing-builds | 0.3 GB |
| Hobby fast data transfer | 100 GB per month included | vercel.com/docs/limits/fair-use-guidelines | A full download of every tile is ~276 MB; visitors stream only tiles near them. Heavy traffic on Hobby could use up the allowance. |
| GitHub file size | warn 50 MiB, block 100 MiB | docs.github.com large files page | Largest 9.7 MB |
| GitHub repo size | ideally under 1 GB, strongly under 5 GB | same | ~0.26 GB |

No documented static-file-size or build-output cap applies to a Git build; I did not find one. If a preview deployment fails on size, the fallback plan is (c) runtime loading from Vercel Blob (needs the orchestrator to upload and configure CORS) - not done.

## Integrity and caching

* `tools/verify-replica-package.mjs` checks the manifest hash and every tile hash. `tools/public-build-hosting.test.mjs` builds with `VERCEL=1` and asserts all 778 files are in `dist/replica/v1` and that the manifest and sample tile hashes match.
* The runtime still refuses any manifest that is not release `bta6-1c53c2cf925054341eb0` with 155 tiles, then uses the original map.
* `vercel.json` sets `Cache-Control: public, max-age=604800, stale-while-revalidate=86400` on `/replica/v1/*` and fixes the content types of `.glb` and `.col`. The release is versioned by path (`v1`); a new release must use `v2`.
* The data credits and per-source terms: [REPLICA-DATA-SOURCES.md](REPLICA-DATA-SOURCES.md).
