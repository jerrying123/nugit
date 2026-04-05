# `nugit view` TUI screen flow

Ink “pages” used when stdin/stdout are TTYs: each box is one React root (`render(...)`). Transitions are **exit one app → optional clear → mount the next**.

## Pages (components)

| Page | Component | When it appears |
|------|-----------|-----------------|
| **Repo picker** | `ViewRepoPickerApp` in [`view-repo-picker-ink.js`](../cli/src/stack-view/view-repo-picker-ink.js) | `nugit view` with no repo arg and no local `stack.json` ([`run-view-entry.js`](../cli/src/stack-view/run-view-entry.js)). |
| **Stack picker (discovery)** | `StackPickInk` via [`pickStackIndexWithInk`](../cli/src/stack-view/view-tui-sequential.js) | Repo has multiple `stack.json` tips from discovery ([`run-stack-view.js`](../cli/src/stack-view/run-stack-view.js)). |
| **Stack picker (inferred)** | Same `StackPickInk` via [`pickInferChainIndexWithInk`](../cli/src/stack-view/view-tui-sequential.js) | Default ref has no `stack.json`; chains built from open PRs ([`remote-infer-doc.js`](../cli/src/stack-view/remote-infer-doc.js)). |
| **Stack picker (from viewer)** | Same `StackPickInk` | Shell **Backspace** twice when multiple stacks → `pick_stack` in [`run-stack-view.js`](../cli/src/stack-view/run-stack-view.js). |
| **Stack viewer** | `StackInkApp` | After a stack doc is loaded; main loop in `run-stack-view.js`. |

**Screen clear:** [`clearInkScreen`](../cli/src/stack-view/terminal-fullscreen.js) runs before each `StackInkApp` loop iteration, before each stack-picker mount, and before the **repo picker** mounts (e.g. after Backspace from a stack picker) so a previous Ink tree does not leave ghost lines on stdout.

**Open stack in picker:** When reopening the stack picker from the viewer, the row for the stack you are viewing is matched by tip PR#, tip head branch, or any PR# in that discovery row’s chain—not only `tip_pr_number`—and the visible list includes all stacks (not only the top 10 by activity).

**Open vs merged tabs:** After discovery merges inferred chains with GitHub’s open-PR list, each row is tagged by whether its **tip PR is still open**. **Tab** toggles between **open stacks** (default when any exist) and **merged / closed** stacks (tip no longer open). You can still select a merged stack for history or review. The hint line shows counts for each tab; **j/k**, **1–9**, and **Enter** apply to the **current** tab’s list.

## Workflow diagram

```mermaid
flowchart TD
  repoPicker[RepoPicker]
  stackPickDisc[StackPick discovery]
  stackPickInf[StackPick inferred]
  viewer[StackInkApp]
  stackPickAgain[StackPick from viewer]

  repoPicker -->|Enter repo| stackPickDisc
  repoPicker -->|Enter repo| stackPickInf
  stackPickDisc -->|Enter| viewer
  stackPickInf -->|Enter| viewer
  viewer -->|Backspace PR ladder then Backspace| stackPickAgain
  stackPickAgain -->|Enter| viewer

  repoPicker -->|Backspace when offered| repoPicker
  stackPickDisc -->|Backspace allowBackToRepo| repoPicker
  stackPickInf -->|Backspace allowBackToRepo| repoPicker
  stackPickAgain -->|Backspace allowBackToRepo| repoPicker
```

`allowBackToRepo` is set when [`runStackViewCommand`](../cli/src/stack-view/run-stack-view.js) is invoked with **`allowBackToRepoPicker: true`** (repo-picker loop in [`run-view-entry.js`](../cli/src/stack-view/run-view-entry.js)). It is **not** set for `nugit view owner/repo`, so Backspace on those stack pickers does not return to repo selection.

**`nugit review` flow:** [`runReviewHub`](../cli/src/review-hub/run-review-hub.js) shows `ReviewHubInk` (repo list), then calls `runStackViewCommand` with **`allowBackToReviewHub: true`**. Backspace / Esc / `q` from the stack picker throws `ReviewHubBackError`, which the review hub loop catches to re-show the repo list. This follows the same pattern as `RepoPickerBackError` for the `nugit view` repo-picker loop.

## Related

- User-facing usage: [stack-view.md](./stack-view.md).
