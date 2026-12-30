---
name: rodar-deploy
description: Release Felony Grid from game3d_v2 and felony-backend to Oracle and AWS. Use for "rodar deploy" in the game project or "rodar deploy do jogo". For questions or documentation requests, explain the workflow without publishing.
---

# Release Felony Grid

Treat an explicit request to run this full workflow as a request to commit, merge, push and deploy both repositories. Honor narrower instructions. A packaging check only runs the check command below. For a deploy-only request, skip Git mutations and identify the actual local source before publishing.

## Prepare both repositories

1. Locate sibling checkouts under `$HOME/Documents/Repositorios` or use the current game workspace and its sibling. Verify repository identities, read their project instructions and inspect `git status -sb`, staged and unstaged diffs, untracked files and `git worktree list` in both. Check for ongoing Git operations.
2. For a full release, run `git fetch origin` in each. Inspect `git branch -avv --no-merged origin/main` and compare candidate commits with main. Include requested branches and current release work. Check other worktrees for pending changes. Skip unrelated histories and already integrated changes. Clarify ambiguous scope before including other work. Review migrations for data loss and confirm coverage by user authorization before publishing.
3. Commit intended changes on scope branches using Conventional Commits. If dirty on main, first run `git switch -c codex/<scope>` with a unique name. Stage reviewed paths, inspect the staged diff and exclude secrets and unrelated artifacts. Skip empty commits.
4. In each repository, switch to main in its owning worktree, run `git merge --ff-only origin/main`, then merge each selected branch with `git merge --no-edit <branch>`. Review local-only main commits too. Stop on unresolved conflicts or unexpected divergence. Never force push, reset, stash, amend or delete branches.
5. Confirm the deployment directories themselves contain the intended clean main revisions. Run the full test round once, as described in [How much to test](#how-much-to-test). Resolve failures before pushing. Run `git push origin main` in each repository with outgoing changes. Verify both local HEADs against `git ls-remote origin refs/heads/main` and recheck clean trees. Stop on partial push and report which repository advanced.

## How much to test

- **Small change, no deploy:** run only the tests of the part that changed. For driving constants that means the vehicle physics, challenge and police specs plus `npm run test:drift`. Skip image, building and place specs that never read the changed values.
- **Deploy:** run the full round once, meaning `npm run test:drift`, the backend type check and unit tests, and the Karma suite in parts. Reuse a round that already passed on the exact revision being released.
- **Before the push:** run `npm run build:street-world -- --local` and then `npm run test:street-release` (about a minute). Karma and the production build do not cover it. On 2026-12-30 a file that read `matchMedia` while loading passed both and stopped the release after the push, because the street checks load the game without a browser. Read browser objects inside a function or behind `typeof`.
- **Exit code:** the deploy command must be the last one in its shell, or save its code. A `tail` after it reports success for a failed release.
- **Packaging check:** do not run `-- --check` before publishing. `npm run deploy:production` repeats the same build, street checks and MySQL tests and stops before any upload when one fails. The accepted risk is that such a failure appears after the push. Run `-- --check` alone only when the owner asks for a package without publishing, or to confirm a fix after a failed release.
- **Load:** never run the MySQL tests beside Karma, because they time out at 60 s on a busy machine. Run two Karma parts at a time.
- **Shared folder:** when another session is editing the checkout, test an exported copy of the revision plus the intended files.

## Street version parity

Both `npm run deploy:production -- --check` and the publish command run `npm run test:street-release` after building the frontend and before Oracle packaging. The release stops on a failed contract, topology, physics or pursuit check. Diagnose with the standalone suite, then repeat the packaging check on the corrected sources. A plain build or direct backend command does not exercise the combined release checks. Headless Chrome without a GPU fails the image specs with `Error creating WebGL context`. Repeat those with `--use-angle=swiftshader --enable-unsafe-swiftshader` before judging them. Run the Karma suite in parts, because one heavy spec can outlast the 120 s browser timeout and skip the rest. Keep the existing MySQL and live verification steps.

When committing only part of a shared working tree, the street version must hash the committed tree, not the working tree. Stage the intended paths, export the index with `git checkout-index -a --prefix=<dir>/` on the same filesystem, hard-link `node_modules` with `cp -al`, run `node tools/street-authority/build-world.cjs --version` there, and stage that `street-version.ts` blob with `git update-index --cacheinfo`. A symlinked `node_modules` changes the bundle hash.

For road or shared simulation changes, apply the [street synchronization checks](../urbanismo/SKILL.md#synchronize-the-street-network-in-felony-grid) before staging the frontend version and repeat them on the final release sources before publishing. Package the client and backend worker from the same frontend revision even when backend source is unchanged. If regeneration changes a tracked version, reconcile it with the release revision before publishing. After deployment, verify the running backend has reloaded the matching worker and check the affected route for `RUA_MAPA_INCOMPATIVEL`. A successful local build alone does not verify the live worker.

## Required MySQL integration tests

Both the local packaging check and the production command run the backend MySQL tests through the Oracle packaging script before any upload. Require the current run to exit successfully and print `[MySQL] All required integration tests passed.` before accepting the package. Stop before publication on missing, skipped, pending or failing integration tests. Report the failing test or setup step. Never bypass the check.

The suite covers Google linking and password reset, email and session lifecycle, upgrade budgets, vehicle disposal and drift leaderboards. For isolated troubleshooting, run `npm run test:integration` in `felony-backend` with the sibling frontend available. Use local MySQL 8.4 server and client binaries, Node.js 22 and installed dependencies in both repositories. Allow local sockets and loopback HTTP. The runner creates a temporary MySQL instance, migrates and seeds it, then shuts it down. Never point it at an existing database or load application credentials. The default backend unit suite skips these tests by design.

## Publish from game3d_v2

- Local packaging only — `npm run deploy:production -- --check`
- Production — `npm run deploy:production`

The production command packages local files, including uncommitted edits. It manages Oracle API deployment, database safeguards and HTTPS checks, then S3 upload, CloudFront invalidation and public HTML comparison. Keep verbose output in a private temporary log. Require exit zero and the final API, S3 and CloudFront verification message. On failure, identify the last completed stage and inspect live state before retrying. Avoid blind retries or manual database changes.

Report both revisions, merged or omitted branches, test and push results, and production status at https://felonydrift.com.br/. For recovery consult `../second-brain/1-projects/felony-grid/deploy/deploy.md`.
