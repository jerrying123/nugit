# Nugit (stacked PRs, CLI-first)

Browse, review, and split stacked GitHub pull requests from your terminal.

- **`cli/`** — `nugit` talks to `api.github.com` only (`nugit auth login` OAuth device flow or a PAT). No bundled server.
- **Inference-first** — stacks are discovered from open PR chains (base/head links). No `.nugit` metadata files needed.

The VS Code extension, FastAPI backend, Chrome extension, and Next.js frontend were removed from this repo; the workflow is **CLI-only**.

## Repo layout

| Path | Purpose |
|------|---------|
| `cli/` | `nugit` CLI (`npm install` in `cli/`) |
| `docs/supported-workflows.md` | **Product scope:** supported CLI journeys, auth, out-of-scope |
| `docs/NEXT-STEPS.md` | **Tracker:** verify → prune → release (ordered checklist) |
| `docs/stack-view.md` | `nugit view` / `nugit review` TUI keys + auth + browse tab |
| `docs/github-app-and-test-repo.md` | Auth, [sandbox repo](https://github.com/jerrying123/test-repo) |
| `scripts/nugit` | PATH wrapper to run the CLI |

## Quick start (CLI)

```bash
cd cli && npm install

# Put nugit on PATH (pick one):
export PATH="/path/to/nugit/scripts:$PATH"

# Auth: OAuth device flow (no env required — bundled app)
nugit auth login
# or: store a PAT (recommended for npm -g installs too)
nugit auth pat --token ghp_xxx --expires-at 2026-12-31
# or: env var for one-off sessions
export NUGIT_USER_TOKEN=ghp_...
# force using stored token file for this run (ignore env token overrides)
nugit --token --repo owner/repo

# Home hub (TTY): [Enter] current dir | [s] review | [o] search | [q] quit
nugit

# View a specific repo
nugit --repo owner/repo                     # infers stacks from open PRs
nugit --repo owner/repo --ref branch        # explicit branch
nugit --no-tui --repo owner/repo            # plain-text summary (scripts/CI)

# Review hub: pending review requests → inferred stacks → TUI
nugit --review-hub

# Split a PR into layered branches and new PRs
nugit split --pr 42               # TUI: assign files to layers → push → PRs
nugit split --pr 42 --dry-run     # local branches only, no push

# From the Branches page (nugit → Repo Actions → [b]):
#   [Enter/Space/c] → in-TUI PR composer (title, body, base picker — no browser)
#   [p]             → push local branch to origin

# From the PRs page (nugit → Repo Actions → [p]):
#   [Enter/s]  → split selected PR in-TUI (file-to-layer assignment → stacked PRs)
#              → dirty working tree: prompted to stash automatically before split
#   [o]        → open PR URL in browser
```

**Auth:** `nugit auth login` runs GitHub's device flow with a bundled OAuth App client id. Set `GITHUB_OAUTH_CLIENT_ID` only if you use your own OAuth App. Alternatively run `nugit auth pat --token ...` (stores PAT metadata) or set `NUGIT_USER_TOKEN` / `STACKPR_USER_TOKEN` for a single session. Saved token file is user-scoped (`~/.config/nugit/github-token` or `$XDG_CONFIG_HOME/nugit/github-token`), so it works for local runs and `npm install -g nugit-cli`.

### PAT storage + expiry notifications

- Store PAT: `nugit auth pat --token ghp_xxx --expires-at YYYY-MM-DD`
- Force stored-token usage for a run: `nugit --token [other flags...]` (top-level flag)
- Store a PAT in the file: `nugit auth pat --token ghp_xxx [--expires-at YYYY-MM-DD]`
- In `--token` mode, env overrides are ignored for that process (`NUGIT_USER_TOKEN`, `STACKPR_USER_TOKEN`).
- Validate only (no save): `nugit auth pat --token ghp_xxx --no-store`
- The saved token is read automatically by all commands when env vars are unset.
- If `--expires-at` is recorded and the PAT is close to expiration (<=14 days), nugit prints a warning on startup.

### GitHub PAT permissions

To make `nugit` fully usable (view + review + PR actions), create a PAT with:

- **Classic PAT scopes**
  - `repo`
  - `read:user`

- **Fine-grained PAT (minimum)**
  - Repository permissions:
    - **Pull requests:** Read and Write
    - **Contents:** Read
    - **Metadata:** Read
  - Account permissions:
    - **Profile:** Read

If you only do public read-only viewing, fewer permissions can work, but review actions (approve/request changes/create PR) require pull request write access.

## Testing

```bash
cd cli && npm install && npm test
```

**CI:** pushes and pull requests that touch `cli/` run **`CLI tests`** (`.github/workflows/cli-ci.yml`).

## Publishing the CLI to npm

Releases use **`.github/workflows/publish-npm.yml`**.

1. **Trusted publishing (recommended):** On [npm](https://www.npmjs.com/) → `nugit-cli` → Settings → Trusted publishing, connect GitHub Actions and set the workflow filename to `publish-npm.yml`. The workflow uses OIDC — no long-lived publish token needed.
2. **Optional fallback:** Keep the `NPM_TOKEN` repository secret (Classic Automation token). npm tries OIDC first, then falls back to `NODE_AUTH_TOKEN`.
3. Create a **GitHub Release** with a tag `vMAJOR.MINOR.PATCH` (e.g. `v0.2.0`). The workflow runs tests, sets the version from the tag, and publishes. Prerelease tags (e.g. `v1.0.0-beta.1`) publish with `--tag next`.

## Local sandbox

Use an ignored `test-repo/` folder as a separate git clone for experiments — see `docs/github-app-and-test-repo.md`.

**Example stack demo:** [jerrying123/test-repo](https://github.com/jerrying123/test-repo) (see that repo's README for demo branches).
