# Supported workflows (CLI product scope)

**Canonical reference** for what nugit **commits to supporting** in this repo. When changing behavior or pruning code, keep this document accurate.

**Related:** [NEXT-STEPS.md](./NEXT-STEPS.md) — ordered checklist for verification, pruning, and release.

---

## Product shape

- **CLI-only.** No `docker-compose`, no bundled HTTP API or web UI in this monorepo.
- **GitHub REST** (`api.github.com` by default; **`GITHUB_API_URL`** for GitHub Enterprise Server).
- **Inference-first.** Stacks are discovered from open PR chains (base/head links) — no `.nugit/stack.json` files are read or written. Any PR whose base branch equals another PR's head branch is treated as stacked.

---

## Authentication (supported paths)

| Path | Role |
|------|------|
| **`nugit auth login`** | Default. GitHub **device flow** with **bundled OAuth App** client id; token saved to **`~/.config/nugit/github-token`**. |
| **`GITHUB_OAUTH_CLIENT_ID`** | Optional override (custom OAuth App, fork, or policy). |
| **`NUGIT_USER_TOKEN`** / **`STACKPR_USER_TOKEN`** / **`nugit auth pat --token ...`** / **`nugit --token`** | Alternative: classic or fine-grained PAT. `nugit auth pat --token ...` stores PAT metadata (with optional `--expires-at` for warnings). Top-level `nugit --token` forces use of the stored token file for that run and ignores env token overrides for that process. |
| **Unauthenticated reads** | **Public** repos only, **low** rate limits; disable with **`NUGIT_GITHUB_UNAUTHENTICATED=0`** if desired. |

We **do not** require users to create a fine-grained PAT by hand for the happy path.

---

## User journeys we support

### 1. Sign in

- **`nugit auth login`** (no env required for default app) — device flow, opens browser, saves token.
- **`nugit auth pat --token <token>`** — validate and store a PAT in user config.
- **`nugit --token`** — force usage of the stored token file for this run (and fail fast if no stored token exists).
- **`nugit auth pat --token <token> --expires-at YYYY-MM-DD`** — record PAT expiry date; nugit warns when <=14 days remain.
- **`nugit auth pat --token <token> --no-store`** — validate only (no write).
- **`nugit auth whoami`** — check which account a saved token belongs to.
- Saved token path is user-scoped (`$XDG_CONFIG_HOME/nugit/github-token` or `~/.config/nugit/github-token`) and works the same for local repo runs and globally installed (`npm install -g`) CLI usage.

### 2. Browse and act on a stack from the terminal

**Entry points:**

| Command / invocation | What happens |
|---|---|
| **`nugit`** (bare, TTY) | Home screen: `Enter` = current dir, `[s]` = review hub, `[o]` = search a remote repo, `[q]` quit. |
| **`nugit --repo owner/repo`** | Skip home screen; open that repo's **Repo Actions** page directly. |
| **`nugit --no-tui --repo owner/repo`** | Non-interactive stack summary to stdout (CI/script use). |
| **`nugit --review-hub`** | Jump straight to the review hub screen (TTY). |
| **`nugit --no-tui --review-hub`** | Print sorted repo list to stdout (scripting). |

**Navigation:** the TUI uses a **back-stack**. `Backspace` anywhere returns to the immediately previous page (`home → repo_actions → viewer` etc.). `[q]` exits the current screen (at the home screen it quits the app).

**Repo Actions page:** after any repo is selected (from current dir, hub, or search), a **Repo Actions** page appears with three choices:
- **Review stacks** (`Enter`) — stack picker + viewer (existing flow).
- **Branches** (`b`) — list local and remote branches with push and create-PR actions.
- **PRs** (`p`) — list open pull requests with in-TUI split.

**Discovery is inference-only:** open PRs in the repo are grouped into linear chains when one PR's `base.ref` equals another's `head.ref` (same-repo heads only; fork heads skipped in v1). The TTY shows a **stack picker** when multiple chains are found. The stack picker now uses a **split-pane layout** — git-style railroad graph on the left, compact stack list on the right; hovering a stack highlights its branch chain in the graph.

**Single-PR stacks:** a stack with exactly one PR opens the shell viewer with the PR immediately active (no ladder navigation needed); approve/review keys work immediately.

**From the viewer**, keys documented in [stack-view.md](./stack-view.md) apply (e.g. `S` → split the selected PR).

### 3. Review inbox

- **Requires a token** (`nugit auth login` or `NUGIT_USER_TOKEN` / PAT) with access to repos you review.
- **Entry:** `[s]` from the home screen (or `nugit --review-hub`).
- **Hub:** lists repos accessible to your token, grouped by organization vs user owner; repos with open PRs requesting your review are sorted to the top (via GitHub search).
- **Back-stack:** picking a repo → Repo Actions page → Review stacks path (same viewer as the `[Enter]` / `[o]` path, with `shellMode: true` and your `viewerLogin` for review features).
- **Viewer:** stale-approval detection, approve / request-changes, browse tab (git tree + file preview), and `--auto-apply` with `~/.config/nugit/review-autoapprove.json` (via `nugit --no-tui --review-hub --auto-apply`).

### 3b. Branches

- Accessible from **Repo Actions → `[b]`**.
- **Local + remote fusion:** lists local branches (when the current directory's remote matches the chosen repo) and remote branches from GitHub. Branches present in both are merged by name; ahead/behind computed via `git rev-list`.
- **Keys:**
  - `[j]`/`[k]` navigate.
  - `[Enter]` / `[Space]` / `[c]` open the **in-TUI PR composer** for the cursor branch (title → body → base branch picker → confirm). If the branch is local-only or local-ahead, it is pushed automatically before creating the PR.
  - `[p]` push local branch to `origin` (when local is ahead/local-only) or pull (when remote is ahead).
  - `[s]` launch **in-TUI split** for the cursor branch (see §4). Diffs against the repo's default branch; no PR required.
  - `[r]` refresh.
  - `Backspace`/`[q]` back.
- **No local clone:** only remote branches are shown; push, pull, and split are unavailable.

### 3c. PRs

- Accessible from **Repo Actions → `[p]`**.
- Lists **open pull requests** for the repo (fetched from GitHub REST API, up to 50).
- Each row shows: `#<number> <title>  <head branch> → <base branch>`.
- **Keys:**
  - `[j]`/`[k]` navigate.
  - `[s]` launch **in-TUI split** for the selected PR (see §4).
  - `[o]` open PR URL in browser.
  - `[r]` refresh.
  - `Backspace`/`[q]` back.
- **Split availability:** the `[s] split` hint is always shown. When split is unavailable (no matching local clone or wrong clone), the hint is dimmed with the reason and pressing `s` shows an inline error — no crash.

### 4. Split one PR (or branch) into layered PRs

- **Entry points:**
  - `[s]` on a PR row in the **PRs** page (the page stays mounted until split finishes — no intermediate screen flash).
  - `[S]` on a PR inside the **stack viewer**.
  - `[s]` on a branch row in the **Branches** page — no PR is required; diffs are computed against the repo's default branch (e.g. `main`), and stacked PRs are created automatically.
- **Dirty working tree:** if the local clone has uncommitted changes, a stash confirmation prompt appears: `[y]` stash and continue, `[n]` cancel. The stash includes untracked files (`git stash -u`) and is popped automatically after split completes.
- **Same-repo PR** in a clean (or auto-stashed) working tree; fork PRs not supported in v1.
- **Two-pane split TUI:**
  - **Header:** title + changed-file count + live key hints + **layer strip** (`Layers: [N]`).
  - **Left pane (file tree):** collapsible directory tree. Directories start collapsed; `Enter` expands/collapses them. Single-child-dir chains are smart-compressed (e.g. `a/b/c/`) to save horizontal space. Files are color-coded by numstat — green `+`, red `-`, yellow `~` (both), cyan `·` (no change). Each file shows a colored `[L{n}]` layer badge and `+N -N` counts. Virtual scroll with `j`/`k`.
  - **Right pane (preview):** `Enter` on a file opens it in the right pane via `git show`. `j`/`k` scrolls; `Esc`/`q` closes preview.
  - **Layer count:** `PgUp` increments (max 9), `PgDn` decrements (min 2). Reducing the count re-clamps any over-assigned files automatically.
  - **Layer assignment:** digit keys `0`–`N-1` assign the highlighted file to that layer. Directories cannot be assigned (a status message explains).
  - **Confirm:** `c` or `y` (from tree or layer strip focus) — confirms and runs the split. Enter is reserved for preview.
  - **Cancel:** `q` or `Esc`.
  - **Footer:** per-layer file count summary (e.g. `L0: 3  L1: 2`) + confirm prompt.
- **`nugit split --pr <N>`** CLI shortcut is also supported for scripting.
- **`--dry-run`** for local-only validation.
- **No `.nugit` files created or required** — after a split the viewer refreshes from GitHub inference.

### 5. Scripting and CI

- Commands that expose **`--no-tui`** or **`--json`** for machine-readable output.
- **`nugit --no-tui --repo owner/repo`** for non-interactive summary where supported.

---

## Explicitly out of scope (this repo)

| Item | Notes |
|------|--------|
| VS Code / Chrome / Next.js / FastAPI stacks | Removed from this monorepo; not shipped here. |
| Bundled Redis / compose stacks | Not part of the CLI product. |
| **`nugit stack view`** | Removed; bare `nugit` (TTY) is the entry hub. |
| **`nugit view`** / **`nugit review`** subcommands | Removed; use **`nugit`** (bare) or **`nugit --repo`** / **`nugit --review-hub`** flags instead. |
| **`.nugit/stack.json`** / **`stack propagate`** / **`stack add`** | Removed. Discovery is inference-only from open PRs. |
| **`nugit init`** / **`nugit prs`** / **`nugit stack *`** | All removed. |
| **`nugit start`** | Removed; bare `nugit` on a TTY is the new entry hub. |

---

## Supported-but-secondary / caveats

- **Fork-based split** or multi-remote flows: **not** the primary documented path; same-repo split is the default story.
- **Inference limitations:** stacks are derived from open PR base/head links. Ambiguous branching (multiple PRs sharing a base), renamed branches, or very large repos with many open PRs may produce unexpected groups. There is no metadata override.
- **GitHub Enterprise:** supported via **`GITHUB_API_URL`**; OAuth app registration may differ from github.com — **`GITHUB_OAUTH_CLIENT_ID`** override when needed.

---

## New features (maintainer contract)

Any **new user-visible capability** should follow this, in addition to code and automated tests:

1. **This file** — Describe the feature under the right **user journey** (add bullets or a short subsection). If it changes boundaries, update **Out of scope** or **Caveats**.
2. **[NEXT-STEPS.md](./NEXT-STEPS.md)** — Add a **manual verification** row (Phase 1 or **In-flight features**). **Every new feature is manually tested** before treating it as shipped; the checklist is the record.
3. **Stack diffs / multi-PR stacks** — If the feature is visible as stacked PRs on GitHub (split output, viewer stack), document an **easy replay** on the public sandbox **[jerrying123/test-repo](https://github.com/jerrying123/test-repo)** (or your fork): concrete **`nugit view --repo owner/repo`** call or PR numbers, and update that repo's README (or a linked doc) so reviewers can reproduce in one step.

---

## When editing the CLI

- Prefer changes that **fit a row** in **User journeys** above.
- If adding a major journey, **update this file** and add verification steps to **NEXT-STEPS.md** (see **New features** above).
- If removing code, confirm it is **not** required by any **supported** journey (or demote the journey here first).

---

*Maintainers: keep in sync with the root **README.md** quick start and **docs/stack-view.md**.*
