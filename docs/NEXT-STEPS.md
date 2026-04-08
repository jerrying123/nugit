# Nugit — next steps & tracking

**Source of truth for product scope:** [supported-workflows.md](./supported-workflows.md) — what the CLI supports, out-of-scope items, and auth paths.

This file is the **ordered tracker**: what to verify next, what to prune after that, and release follow-ups. Update checkboxes and **Current focus** as you go.

---

## Conventions when adding a feature

1. **`docs/supported-workflows.md`** — Extend the right **user journey** so the feature is part of committed scope.
2. **This file** — Add a row below under **In-flight features** (or extend Phase 1) with **manual test steps**. Automated tests alone are not sufficient; **each feature gets explicit manual verification** until checked off or deferred with a note.
3. **Stack-shaped changes on GitHub** — If the feature is visible as **stacked PRs** or **split/propagate** outcomes, add a **test-repo recipe**: e.g. **`nugit view --repo jerrying123/test-repo`**, branch/PR identifiers, and update **[jerrying123/test-repo](https://github.com/jerrying123/test-repo)** README (or linked doc) so anyone can open the same stack in one step.

---

## Current focus

| | |
|--|--|
| **Now** | Manual pass: Backspace nav, Repo Actions page, Branches/PRs page, split-pane graph |
| **Then** | `nugit split` e2e on test-repo |
| **Blocked on** | — |

---

## In-flight features (manual test + test-repo visibility)

| Feature / change | Manual verification (steps) | test-repo visibility | Done |
|--------------------|----------------------------|-----------------------|:----:|
| **Back-stack navigation (Backspace = one page back)** | Run `nugit`, go home → review hub (`[s]`), press Backspace → confirm you are back at home. Repeat: home → search → Backspace → home. Then home → `[Enter]` cwd → repo actions → `[Enter]` viewer → Backspace → repo actions → Backspace → home. | — | ☐ |
| **Repo Actions page** | After selecting any repo (via cwd, hub, or search), confirm the Repo Actions page appears with `[Enter]` Review stacks, `[b]` Branches, and `[p]` PRs. Confirm `Backspace` goes back to the previous screen. | `nugit --repo jerrying123/test-repo` | ☐ |
| **Branches page — list + push** | From Repo Actions, press `[b]`. Confirm title reads "Branches — owner/repo". In a cloned repo: confirm local branches show `local_ahead` / `local_only`. Press `[p]` → git push runs; status refreshes. | — | ☐ |
| **Branches page — in-TUI PR composer** | Press `[Enter]` or `[Space]` on a branch → PR composer (title → body → base picker → confirm). Confirm PR created via REST API (no browser). Backspace steps back through composer steps; Esc cancels. | — | ☐ |
| **PRs page — list open PRs** | From Repo Actions, press `[p]` → PRs page shows open PR list with `#<n> <title> <head>→<base>`. `[o]` opens PR URL in browser. `[r]` refreshes. | `nugit --repo jerrying123/test-repo` | ☐ |
| **PRs page — split (no local clone)** | Press `[s]` on a PR when no local clone matches → inline error "Split unavailable: no local clone" appears; the `[s] split` hint remains visible but dimmed. | — | ☐ |
| **PRs page — split (clean working tree, no flash)** | With a local clone, press `[s]` → split TUI opens **without** home/repo_actions flashing. After split, result screen appears, then PRs page reloads. | `nugit --repo jerrying123/test-repo` (need cloned) | ☐ |
| **PRs page — split (dirty working tree stash)** | With uncommitted changes (including untracked files), press `[s]` → stash confirmation appears. `[y]` → stashes (`git stash -u`), split TUI opens, stash popped when done. `[n]` → returns to PRs page. | — | ☐ |
| **Split TUI — two-pane layout + visual** | After launching split: collapsible dir tree on the left (starts collapsed). No background-highlight blocks. Each file shows `+N -N` diff counts after the `[Ln]` badge. Right pane shows keybind reference. | — | ☐ |
| **Split TUI — graceful cancel** | Press `q`/`Esc` in the split TUI → returns silently to the previous page (PRs, Branches, or stack viewer) with **no "Split failed" message**. | — | ☐ |
| **Split TUI — collapsible tree** | Directories start collapsed. `Enter` expands/collapses. Single-child-dir chains show as `a/b/c/` (smart compression). Cursor clamped after collapse. | — | ☐ |
| **Split TUI — layer count (PgUp/PgDn)** | `PgUp` increments (2→9), `PgDn` decrements. `Layers: [N]` strip updates live. Excess assignments re-clamp automatically when count drops. | — | ☐ |
| **Split TUI — file preview (Enter)** | Navigate with `j`/`k`, `Enter` on a file → right pane shows `git show` content. `j`/`k` scrolls. `Esc`/`q` closes. `Enter` on a dir must expand/collapse, not trigger preview. | — | ☐ |
| **Split TUI — layer assignment + confirm** | Digit key on a file updates `[Ln]` badge. Footer shows per-layer counts. Press `c` → split runs and branches are pushed. | — | ☐ |
| **Branches page — split branch** | From Branches page, press `[s]` on any branch → split TUI opens; diff is between the branch and the repo's default branch. `q`/`Esc` cancels silently. Successful split creates stacked PRs. | local clone of `jerrying123/test-repo` | ☐ |
| **Viewer split via shared helper** | In the stack viewer, press `[S]` on a PR row. Confirm split launches via `launchSplitForPr` (same as PRs page). Dirty-tree stash prompt appears when needed. Viewer refreshes with new PR numbers after split. | — | ☐ |
| **Default `nugit` hub (bare invocation)** | Run `nugit` on a TTY in a git repo: confirm home screen shows `[Enter]` current dir, `[s]` review hub, `[o]` open remote, `[q]` quit. Press each key. | — | ☐ |
| **Inference-only stack discovery** | `nugit --repo jerrying123/test-repo` → Repo Actions → Review stacks — pick a stack from the inferred chains list (no `.nugit` on heads needed). | `nugit --repo jerrying123/test-repo` | ☐ |
| **Split-pane stack picker graph** | From the stack picker with ≥2 stacks: confirm left pane shows a railroad graph, right pane shows compact list. Move cursor with `j`/`k` → selected stack branch highlights yellow in graph. Non-main `base_ref` shows as trunk label. On narrow terminals (< 64 cols) falls back to stacked list. | `nugit --repo jerrying123/test-repo` (need ≥2 inferred chains) | ☐ |
| **Single-PR stack auto-select** | Open a repo with a single-PR chain. Confirm the shell viewer opens with the PR already active — approve/review keys (`a`, `e`) work immediately without pressing `j`/`k`. | — | ☐ |
| **Review hub back-stack** | `nugit --review-hub` → hub screen → pick repo → Repo Actions → Backspace → hub screen → Backspace → home. | — | ☐ |
| **`nugit --no-tui --repo jerrying123/test-repo`** | Confirm non-interactive stack summary prints to stdout. | — | ☐ |
| **`nugit --no-tui --review-hub`** | Confirm repo list (sorted by pending reviews) prints to stdout. | — | ☐ |
| **PAT storage + expiry warning** | Run `nugit auth pat --token <token> --expires-at <near date>` and then run `nugit --no-tui --repo jerrying123/test-repo`; confirm startup warning is shown when <=14 days remain. Confirm `nugit auth pat --token <token> --no-store` does not overwrite saved token file. | — | ☐ |
| **Top-level `--token` force-stored mode** | Run `NUGIT_USER_TOKEN=<bad> nugit --token --no-tui --repo jerrying123/test-repo`; confirm stored token file is used instead of env override. Run without a stored token and confirm a clear setup error is shown. | — | ☐ |
| **`nugit split` (no `.nugit` output)** | Split a PR, confirm no `.nugit/stack.json` is created; viewer refreshes from GitHub inference with new PR numbers. | `nugit --repo jerrying123/test-repo` after split | ☐ |

---

## Phase 1 — Verify supported workflows

Goal: each **user journey** in [supported-workflows.md](./supported-workflows.md) has been exercised at least once on a real or sandbox repo (**[jerrying123/test-repo](https://github.com/jerrying123/test-repo)** or your fork). See [stack-view.md](./stack-view.md) and [github-app-and-test-repo.md](./github-app-and-test-repo.md) for auth.

| Step | Journey (see supported doc) | Task | Done |
|------|----------------------------|------|:----:|
| 1.1 | §4 Split | **`nugit split`** end-to-end: clean tree, **same-repo** PR, TUI → branches → push → new PRs. Confirm **no `.nugit` files** are written. Try **`--dry-run`** first. | ☐ |
| 1.2 | §2 View (remote) | **`nugit --repo jerrying123/test-repo`** on a **public** repo. With and **without** token (rate limits). Confirm stack picker split-pane, Repo Actions page, and inference chains work. | ☐ |
| 1.3 | §2 View (bare / home) | Bare **`nugit`** (TTY): home screen — `[Enter]` current dir → Repo Actions, `[s]` review hub, `[o]` search, `[q]` quit. Test Backspace at each level. | ☐ |
| 1.4 | §3 Review | **`nugit --review-hub`** (TTY): hub sort, pick repo → Repo Actions → Review stacks; approve, request changes, browse tab, `K` clone. | ☐ |
| 1.5 | §1 Auth | Fresh machine: **`npm install -g nugit-cli`** (or local `cli/`), **`nugit auth login`** only (no **`GITHUB_OAUTH_CLIENT_ID`**). Optional: PAT path still works. | ☐ |
| 1.6 | §5 Scripting | **`nugit --no-tui --repo jerrying123/test-repo`** — confirm plain text stack summary output. **`nugit --no-tui --review-hub`** — confirm repo list output. | ☐ |
| 1.7 | Publish | **GitHub Release** → npm via [publish-npm.yml](../.github/workflows/publish-npm.yml); prerelease `--tag next` if needed. | ☐ |

---

## Phase 2 — Prune after verification

Only after Phase 1 is **good enough** for the journeys you care about (or explicitly deferred):

| Step | Task | Done |
|------|------|:----:|
| 2.1 | Map **`cli/src`** modules to [supported-workflows.md](./supported-workflows.md) journeys; list orphans. | ☐ |
| 2.2 | Remove or gate dead code (flags, entrypoints, or delete modules). | ☐ |
| 2.3 | Trim docs that describe removed paths; keep **supported-workflows.md** accurate. | ☐ |
| 2.4 | **`cd cli && npm test`** + one manual smoke per **supported** journey still in the doc. | ☐ |

---

## Phase 3 — After testing + pruning

| Step | Task | Done |
|------|------|:----:|
| 3.1 | Bump **`nugit-cli`** version and publish when behavior is stable. | ☐ |
| 3.2 | Align **[test-repo README](https://github.com/jerrying123/test-repo)** (or your sandbox) with what you verified. | ☐ |
| 3.3 | Optional: npm **Publishing access** / tokens policy once OIDC is proven. | ☐ |
| 3.4 | Optional: issue templates / **CONTRIBUTING.md** linking **supported-workflows.md** + **NEXT-STEPS.md**. | ☐ |

---

## Quick command reference (Phase 1)

```bash
# Home screen (bare nugit on a TTY)
nugit

# Jump straight to a repo's Repo Actions page (TTY)
nugit --repo jerrying123/test-repo

# Non-interactive stack summary (scripting/CI)
nugit --no-tui --repo jerrying123/test-repo

# Review hub (TTY)
nugit --review-hub

# Review hub non-interactive list (scripting/CI)
nugit --no-tui --review-hub

# Split (clone + clean tree + auth)
nugit split --pr <N>              # or from the viewer: S on a PR
nugit split --pr <N> --dry-run

# Auth
nugit auth login
nugit auth whoami
```

---

*Reorder rows or split into GitHub Issues when the tracker outgrows this file.*
