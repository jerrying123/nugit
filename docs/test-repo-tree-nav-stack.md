# test-repo: `demo/tree-nav-*` stack (deep tree + many adds/deletes)

Use this after the **todo / Postgres + API + NiceGUI** demo is merged to **`main`**. The goal is a **new linear stack** whose tip diff is rich enough to **exercise the browse tree** (several directory depths, renames via delete+add, and mixed languages).

## Branches (bottom → tip)

| Layer | Branch | Base | Role |
|-------|--------|------|------|
| 0 | `demo/tree-nav-0-base` | `main` | Deep scaffold + one legacy file to remove later |
| 1 | `demo/tree-nav-1-mid` | `demo/tree-nav-0-base` | More nesting, delete legacy, grow Python subtree |
| 2 | `demo/tree-nav-2-tip` | `demo/tree-nav-1-mid` | Go + docs depth, delete YAML, shuffle leaves |

## File plan (what to commit on each branch)

### `demo/tree-nav-0-base`

Create (writes):

- `samples/tree-showcase/README.md` — short description of the showcase tree.
- `samples/tree-showcase/level1/level2/level3/deep-config.yaml` — small YAML (deleted on tip).
- `samples/tree-showcase/level1/level2/leaf-a.ts` — `export const a = 1` (edited on mid).
- `samples/tree-showcase/level1/sibling-b.css` — trivial rule.
- `samples/tree-showcase/legacy-flat-old.txt` — single line “replaced in mid” (deleted on mid).
- `samples/tree-showcase/bin/shallow.sh` — `#!/bin/sh` + `echo ok`.

Commit **`.nugit/stack.json`** after you know **PR #** for this branch (see [nugit-format.md](./nugit-format.md)). Minimal shape: one `prs` entry with `pr_number`, `position`, `head_branch: "demo/tree-nav-0-base"`.

### `demo/tree-nav-1-mid`

- **Add** `samples/tree-showcase/level1/level2/level3/level4/widget.rs` (small `fn main() {}` or module).
- **Add** `samples/tree-showcase/services/nested/python/pkg/sub/module_a.py` and `.../pkg/sub/deeper/helpers.py` (multi-depth package).
- **Add** `samples/tree-showcase/web/react/deep/ui/ButtonStub.tsx` (simple component).
- **Delete** `samples/tree-showcase/legacy-flat-old.txt`.
- **Edit** `samples/tree-showcase/level1/level2/leaf-a.ts` (change constant, add export).
- Update **`.nugit/stack.json`** to **two** PRs (positions 1–2), tip branch `demo/tree-nav-1-mid`.

### `demo/tree-nav-2-tip`

- **Add** `samples/tree-showcase/tools/cli/go/cmd/deep/sub/pkg/util.go` — small exported `func Name() string`.
- **Add** `samples/tree-showcase/docs/internal/arch/deep/platform/overview.md` — a few headings.
- **Add** `samples/tree-showcase/data/json/configs/app/nested/defaults.json` — `{}` or small object.
- **Delete** `samples/tree-showcase/level1/level2/level3/deep-config.yaml`.
- **Delete** `samples/tree-showcase/bin/shallow.sh` (optional; good for “removed script” in tree).
- **Edit** `samples/tree-showcase/level1/sibling-b.css` and `.../widget.rs`.
- Update **`.nugit/stack.json`** to **three** PRs, tip `demo/tree-nav-2-tip`.

## GitHub workflow (short)

1. From **`main`**: `git checkout -b demo/tree-nav-0-base`, add layer-0 files + `stack.json`, push, open **PR → `main`**.
2. Merge or stack: create **`demo/tree-nav-1-mid`** from **`demo/tree-nav-0-base`**, repeat.
3. **`demo/tree-nav-2-tip`** from **`demo/tree-nav-1-mid`**, repeat.
4. Ensure each **PR head** that should be discoverable has **`.nugit/stack.json`** committed (nugit discovery reads heads).

## Viewing

```bash
nugit view --repo jerrying123/test-repo --ref demo/tree-nav-2-tip
```

With multiple open stacks, the TUI should show **Choose stack to view** when discovery + inferred chains yield **more than one** candidate (see `run-stack-view.js` merge with `augmentAlternatePickStacksWithInfer`).

## Bootstrap script path

If **`test-repo/`** sits next to **`scripts/`** inside the nugit monorepo (e.g. `~/workspace/nugit/test-repo` and `~/workspace/nugit/scripts/…`), run the script from **`test-repo`** as:

```bash
../scripts/bootstrap-test-repo-tree-nav-stack.sh base   # or mid | tip
```

If your clone lives elsewhere, use an absolute path to **`…/nugit/scripts/bootstrap-test-repo-tree-nav-stack.sh`**.

The script only creates or updates files under `samples/tree-showcase/`; it does not open PRs or write `stack.json`.

---

## Commands: push branches and open PRs (inferred stack)

Assumptions: current directory is the **`test-repo`** clone; `origin` is GitHub; **`nugit`** is on your `PATH`; you are signed in (`nugit auth login` or `NUGIT_USER_TOKEN`). For an **inferred** stack, **omit** `.nugit/stack.json` on these branches so `nugit view --ref …` can infer from open PRs.

**1. Start from `main`**

```bash
cd test-repo
# (If the clone is not inside the monorepo, cd to that directory instead.)
git fetch origin
git checkout main
git pull origin main
```

**2. Layer 0 — branch, bootstrap, commit, push, PR → `main`**

```bash
git checkout -b demo/tree-nav-0-base
../scripts/bootstrap-test-repo-tree-nav-stack.sh base
git add samples/tree-showcase
git status
git commit -m "tree-nav: base layer (deep scaffold)"
git push -u origin demo/tree-nav-0-base

nugit prs create \
  --head demo/tree-nav-0-base \
  --base main \
  --title "demo: tree-nav base (deep scaffold)"
```

**3. Layer 1 — branch from base, bootstrap `mid`, commit, push, PR → base branch**

```bash
git checkout -b demo/tree-nav-1-mid demo/tree-nav-0-base
../scripts/bootstrap-test-repo-tree-nav-stack.sh mid
git add -A samples/tree-showcase
git status
git commit -m "tree-nav: mid layer (nested adds + legacy delete)"
git push -u origin demo/tree-nav-1-mid

nugit prs create \
  --head demo/tree-nav-1-mid \
  --base demo/tree-nav-0-base \
  --title "demo: tree-nav mid (python/rust/react depth)"
```

**4. Layer 2 (tip) — branch from mid, bootstrap `tip`, commit, push, PR → mid branch**

```bash
git checkout -b demo/tree-nav-2-tip demo/tree-nav-1-mid
../scripts/bootstrap-test-repo-tree-nav-stack.sh tip
git add -A samples/tree-showcase
git status
git commit -m "tree-nav: tip layer (go/docs/json + deletes)"
git push -u origin demo/tree-nav-2-tip

nugit prs create \
  --head demo/tree-nav-2-tip \
  --base demo/tree-nav-1-mid \
  --title "demo: tree-nav tip (deep tree showcase)"
```

**5. View**

```bash
nugit view --repo YOUR_USER/test-repo --ref demo/tree-nav-2-tip
```

**If you already pushed empty branches**, delete them on GitHub and locally, then rerun from step 2:

```bash
git checkout main
git push origin --delete demo/tree-nav-0-base demo/tree-nav-1-mid demo/tree-nav-2-tip
git branch -D demo/tree-nav-0-base demo/tree-nav-1-mid demo/tree-nav-2-tip
```

Use `nugit prs create … --json` if GitHub returns **Validation Failed** and you need the API error text.
