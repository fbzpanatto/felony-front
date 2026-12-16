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
5. Confirm the deployment directories themselves contain the intended clean main revisions. Run relevant tests in both projects and the local packaging check from the frontend. Resolve failures before pushing. Run `git push origin main` in each repository with outgoing changes. Verify both local HEADs against `git ls-remote origin refs/heads/main` and recheck clean trees. Stop on partial push and report which repository advanced.

## Publish from game3d_v2

- Local packaging only — `npm run deploy:production -- --check`
- Production — `npm run deploy:production`

The production command packages local files, including uncommitted edits. It manages Oracle API deployment, database safeguards and HTTPS checks, then S3 upload, CloudFront invalidation and public HTML comparison. Keep verbose output in a private temporary log. Require exit zero and the final API, S3 and CloudFront verification message. On failure, identify the last completed stage and inspect live state before retrying. Avoid blind retries or manual database changes.

Report both revisions, merged or omitted branches, test and push results, and production status at https://felonydrift.com.br/. For recovery consult `../second-brain/1-projects/felony-grid/deploy/deploy.md`.
