# `nugit view` — interactive stack viewer

Terminal UI (or `--no-tui` text mode) for a nugit stack: PR chain, conversation comments, line-linked review comments, changed-file diffs, optional **repo file tree** at the PR head, opening review lines in the browser, posting issue comments, **submitting PR reviews** (approve / request changes), replying in review threads, and requesting reviewers.

There is **no** `nugit stack view` subcommand — use **`nugit view`** only.

## `nugit review` (inbox + inferred stacks)

Use **`nugit review`** to open the **review hub**: repositories your token can see (**`/user/repos`**), grouped by owner, with repos that have **open PRs requesting you** sorted to the top (via GitHub search).

- Pick a repo → the CLI enters the **same discovery + stack picker flow** as **`nugit view`**: it scans for `.nugit/stack.json` on open PRs, merges inferred chains, and shows the **open / merged** tabbed stack picker. After picking a stack, you land in the full **shell** TUI.
- **Backspace** from the stack picker (or **Esc** / **`q`**) returns to the **review hub** repo list. From the viewer, **Backspace** twice reaches the stack picker, then Backspace again goes back to the hub.
- **Auth required** (OAuth saved token or **`NUGIT_USER_TOKEN`** / PAT). Search + private repos need appropriate scopes — see **PAT permissions** below.
- **`nugit review --no-tui`** prints the sorted repo list (pending review counts).
- **`nugit review --auto-apply`** applies **`~/.config/nugit/review-autoapprove.json`** once after load (see below).

### Stale approval and highlights

When your GitHub login is known (review flow), the **overview** tab summarizes:

- **Stale approval:** your latest **`APPROVED`** review targeted an older **`commit_id`** than the current PR head; commit count since then is shown. Use **`a`** to **re-approve**.
- **Risky delta:** commits between that approval and **`HEAD`** do **not** look like **merge-only** messages (heuristic); shown in red — re-read before approving.
- **Dismissed / superseded** reviews are called out when the API reports them.

### Auto re-approve (opt-in)

Create **`~/.config/nugit/review-autoapprove.json`**:

```json
{
  "version": 1,
  "rules": [
    { "owner": "myorg", "repo": "myrepo", "head_ref_glob": "stack/*" }
  ]
}
```

With **`nugit review --auto-apply`**, after loading a stack the CLI may **POST `APPROVE`** for a PR when: the rule matches **`owner`/`repo`/optional glob**, your approval is **stale**, the compare range looks **merge-only** vs the default branch, **`mergeable_state`** is not blocked, and heuristics pass. **False positives/negatives are possible** — treat as convenience only.

### Shallow clone from browse tab

On the **browse** tab, **`K`** runs **`git clone --depth 1 --branch <head>`** into **`$TMPDIR/nugit-review-…`**, using **`x-access-token`** in the HTTPS URL when a token is present (so private repos can clone). Existing directories are skipped.

## Auth (preferred: `nugit auth login`)

- **Recommended:** run **`nugit auth login`**. The CLI uses a **bundled** GitHub OAuth App (device flow, browser) and stores the token in **`~/.config/nugit/github-token`**. Set **`GITHUB_OAUTH_CLIENT_ID`** only to use your own OAuth App instead. You do **not** need to create a fine-grained PAT by hand.
- **Alternative:** **`nugit auth pat --token ghp_…`** or **`export NUGIT_USER_TOKEN=…`** (classic PAT with the scopes below). **`nugit review`** lists repos and searches **`review-requested`** using the **same** token.
- **Posting** (issue comments, review replies, request reviewers, **approve / request changes**) **requires** a token with write access (OAuth or PAT).
- **Read-only** browsing of **public** repos can use **unauthenticated `GET`**s (very low rate limits). Set **`NUGIT_GITHUB_UNAUTHENTICATED=0`** to disable that and require a token for every request. **`nugit review`** always needs a token.

## Usage

```bash
# Preferred sign-in (bundled OAuth App — no env required)
nugit auth login

# Review hub (TTY) or repo list (--no-tui)
nugit review
nugit review --no-tui
nugit review --auto-apply

# From a repo with .nugit/stack.json (prefix files auto-expand via layer.tip when possible)
nugit view

# TTY with no local stack: search GitHub or [c] open this directory’s github.com remote
nugit view
# If .nugit/stack.json is missing on the default branch but you’re signed in, open PRs are used to infer a stack (same logic as nugit review).

# Positional args: ref defaults to the repo’s GitHub default branch
nugit view owner/repo
nugit view owner/repo my-feature-branch

# Flags (same as positionals; useful in scripts)
nugit view --repo owner/repo --ref my-branch

# Static output (CI / scripts)
nugit view --no-tui

# Arbitrary stack.json path
nugit view --file /path/to/stack.json
```

The top bar shows a **spinner** and **local time** on the right. **`nugit view`** uses the **alternate screen** when stdin/stdout are TTYs (clearer fullscreen). Set **`NUGIT_NO_FULLSCREEN=1`** if your terminal misbehaves.

**Repo picker (TTY):** on the home screen, **`Enter`** / **Space** / **`c`** chooses **this directory’s** GitHub remote. On search **results**, **`1`–`9`** opens that hit when visible. If **`.nugit/stack.json`** is missing on the default branch, the next screen is the same **Choose stack to view** Ink picker used for multi-`stack.json` repos (overview, per-stack branch graph, line totals when GitHub provides them). **`Backspace`** there returns to the **repo picker**; **`q`** still picks the fallback (largest inferred group), same as before. From the **stack viewer**, **Backspace** back to that picker and **Backspace** again also returns to the **repo picker** (repo-picker flow only). Screen transitions clear **stdout** before each Ink mount so the shell UI does not leave ghost lines over the picker.

**TUI screen map:** see **[view-tui-flow.md](./view-tui-flow.md)** (mermaid diagram).

## `nugit view` full-screen shell (TTY)

With a TTY, **`nugit view`** fills the **alternate screen** (see above). Loading and discovery **avoid stderr spinners** so the first paint is a clean Ink layout. The viewer clears **stdout** before each shell paint and before stack pickers so the terminal buffer matches the active Ink tree.

**Layout:** **Left sidebar** — repo, counts, PR **stack** list with **green `+` / red `-` line counts** per PR, then the **ladder** viewport. Below that, a compact **Branch** ASCII graph (tip→base) with the **focused PR** marked in **yellow**; it updates when you change PR. While **picking a PR** (after **Backspace** from Tree), the ladder row **blinks** (faster pulse) until you **Enter** / **Space** to confirm; then the highlight is **solid**. **Hints** sit on a **full-width** strip at the **bottom** of the screen (cyan). **Main panel** — one full-height workspace; **no duplicate PR list** in the main area.

**Multiple stacks:** when more than one stack exists for the repo, the TTY shows a **stack picker** first (or after **Backspace** from the PR ladder). The list includes up to **10** stacks ordered by **most recently updated** on GitHub, a compact **overview** row of tip PRs, and per stack the same **vertical Branch graph** (tip→base, `│` / `└─`, filled node on the tip) as the shell sidebar. **Yellow** rounded border = **cursor** (j/k / Enter). The stack you **already have open** is marked in **cyan** (`● Open in viewer`, cyan nodes in the overview, and a non-muted branch graph even when the cursor is on another stack). **Other** stacks stay dimmed. If you opened the viewer with an explicit **ref** or via the **repo picker**, the CLI still loads the multi-stack list from **`.nugit/stack-index.json`** or a **GitHub scan** (when signed in) so **Backspace** can return here. From the shell viewer, **Backspace** from **Tree** focuses the PR ladder; **Backspace** again returns to the **stack picker** (with **stdout** cleared so the picker matches a fresh screen). **`Esc`** / **`Tab`** from the ladder only **cancel** PR pick (they do not reopen the stack picker).

**Main panel tabs** (cycle with **`Tab`**; default is **Tree**):

| Tab | Purpose |
|-----|---------|
| **Tree** | Repo tree at PR **head** (box-drawing branches). Paths changed in this PR are marked (**`+`** / **`-`** / **`*`**). Move with **`j`** / **`k`**. Highlight a changed file to see its **unified diff under the tree** while **no file preview** is open. **`Enter`** / **`Space`** on a file opens **one** pane: file text with **additions in green**, **deletions in red** (merged from the PR patch) — the separate diff block **hides** so nothing is duplicated. The open file’s tree row is **inverted**. **Backspace** closes preview, or (with no preview) moves focus to the **sidebar stack** to pick another PR (**`j`**/**`k`** or **`[`**/**`]`** / **`1`–`9`**); **`Enter`**/**`Space`**/**`Tab`**/**`Esc`** return to the tree. **`PgUp`** / **`PgDn`** / wheel scroll the **diff-under-tree** or the **open file** view depending on mode. |
| **Description** | PR body (plain text), or **(no description)**. Scroll with **`j`** / **`k`**; current line is **highlighted**. |
| **Conversation** | Issue-style comments. **`Enter`** opens the comment URL in a browser. Selected row is **highlighted**. |
| **Review** | Line-linked review threads. **`Enter`** opens URL; **`g`** jumps to that file in **Tree**. Selected row is **highlighted**. |

**Other keys (shell):** **`[`** / **`]`** — previous / next PR in the stack; **`1`–`9`** — pick PR by position; **`F5`** — refresh stack (same as **`u`**, not shown in the short footer); **`O`** — open the PR on GitHub; **`o`** — go to **Tree**; **`K`** — shallow clone (from **Tree**); **`Esc`** — quit.

**`nugit review`** after picking a repo uses the **same shell layout** as `nugit view`; **Backspace** from the stack picker returns to the review hub.

**Mouse:** **Shell** mode still ignores SGR mouse on the stack view; use keyboard. **Classic tabs** support mouse as before.

## Classic tabs (`nugit review` and `--no-tui` text)

| Tab | Purpose |
|-----|---------|
| **overview** | PR title, head/base, review summary, stale-approval hints (review mode) |
| **conversation** | Issue comments |
| **review** | Line-linked review comments |
| **files** | Changed files + unified diff scroll |
| **browse** | ASCII **git tree** at PR **head SHA**; **Enter** opens preview (with **patch-colored** lines when the file has a PR diff); **`b`** / **Esc** closes preview |

## TUI keys (shared)

| Key | Action |
|-----|--------|
| `j` / `↓` | Move / scroll (context-dependent) |
| `k` / `↑` | Move up |
| `Tab` | **Shell:** next main tab (Tree → Description → …). **Tabbed:** next tab |
| `[` / `]` | **Shell:** previous / next **PR** in stack. **Tabbed:** previous / next tab |
| `PgUp` / `PgDn` | **Shell Tree** with a changed file selected: scroll the **diff** |
| `o` | **Shell:** focus **Tree** tab. **Tabbed:** **files** tab |
| `a` | **Approve** PR (exits briefly) |
| `e` | **Request changes** (prompt) |
| `l` | Open selected **review** comment URL in browser |
| `r` | New **issue** comment (prompt) |
| `t` | **Reply** in review thread |
| `R` | **Request reviewers** |
| `C` | **Comment on diff line** — when an inline diff is visible in **Tree**, posts a line-linked review comment (prompts for body). The highlighted line in the patch determines the position. |
| `S` | **Split** PR (**nugit split**) |
| `g` | From **review** tab, jump to file (**tabbed:** files tab; **shell:** Tree + file) |
| `n` / `p` | **Tabbed files** tab: next / previous file |
| `m` / `M` | Next / prev inline comment on file |
| `Enter` / `Space` | **Shell Tree:** open file preview. **Conv/review:** open comment URL. **Tabbed overview:** open PR in browser. **Files:** next file. **Browse:** open blob (**Space** pages preview) |
| `O` | Open current **PR** in browser |
| `F5` | Refresh stack (same as `u`) |
| `Backspace` | Closes file preview in **Tree** (also **Delete** / **`^?`**) |
| `b` / Esc | Close browse preview; **Esc** quits when no preview |
| `?` | Toggle longer footer hints |
| `K` | Shallow clone (**browse** / **shell Tree**) |
| `u` | Refresh stack from GitHub |
| `q` / Esc | Quit |

Ladder marks: **`!`** stale approval, **`*`** risky commits after your approval (review mode with viewer login).

## PAT permissions (if you use a classic PAT instead of OAuth)

| Need | Scope |
|------|--------|
| Private repos + search | **`repo`** (covers **`review-requested`** search for private repos) |
| Public repos only | **`public_repo`** (verify org policies) |

### Fine-grained PAT (optional)

| Repository permission | Why |
|------------------------|-----|
| **Pull requests: Read and write** | PR metadata, list/post reviews, review comments & replies |
| **Issues: Read and write** | Issue (conversation) comments on the PR |
| **Metadata: Read** | Always on |

### Org / teams

- Requesting **users** as reviewers works when those users can access the repo.
- Requesting **teams** may require org permissions your token can see.

## GitHub Enterprise Server

Set **`GITHUB_API_URL`** to your instance API root, e.g. `https://github.mycompany.com/api/v3`.
