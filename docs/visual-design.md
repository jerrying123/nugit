# Nugit TUI — Visual Design Reference

This document describes the visual design conventions for all Ink-based TUI screens in `cli/src/`. When implementing or modifying any TUI component, follow these rules to keep the experience consistent.

---

## Color palette

| Semantic role | Color / style | Usage |
|---|---|---|
| **Primary text** | `white` | Default content: stack names, branch names, body text |
| **Cursor / hover** | `yellow` / `yellowBright` | The item the cursor is currently on; border color for selector box |
| **Open in viewer** | `cyan` | The stack/item already open in the shell viewer; border color for viewing box |
| **Success / open** | `green` | Open PR count, added lines (`+N`) |
| **Destructive / removed** | `red` | Deleted lines (`-N`), errors |
| **Section header** | `cyan bold` | Page titles (e.g. "Choose stack to view") |
| **Hint / secondary** | `dimColor: true` | Key binding hints, author names, timestamps, counts that aren't the focus |
| **Graph trunk** | `dim gray` | The base-branch trunk `│` and non-selected graph elements |
| **Graph selected branch** | `yellow` | Fork connectors, nodes, labels of the cursor stack |

**Do not use `gray` as the default for readable content.** Use `white` for text the user should read, and `dimColor: true` only for genuinely secondary metadata.

---

## Interactive states and borders

All interactive list items in the stack picker and similar pickers use **round borders** (`borderStyle: "round"`) to signal selection state:

### Cursor (hover) — selector box
```
╭─────────────────────────────╮
│ ▶ [1] #16 · 2 PRs          │  ← yellow border
│   feat/tip-branch           │
│   feat/base-branch          │
│   by author                 │
╰─────────────────────────────╯
```
- `borderStyle: "round"`, `borderColor: "yellow"`
- Text inside: `color: "yellow"`, `bold: true` for the header line
- Content padding: `paddingX: 1` inside the content `Box`

### Viewing indicator — viewing box
```
╭─────────────────────────────╮
│   [2] #14 · 2 PRs          │  ← cyan border
│   feat/other-tip            │
│   feat/other-base           │
│   by author                 │
╰─────────────────────────────╯
```
- `borderStyle: "round"`, `borderColor: "cyan"`
- Text inside: `color: "cyan"`

### Concentric — cursor on the viewing item
When the cursor lands on the item that is already open in the viewer, the two boxes appear nested with equal visual offsets:

```
╭───────────────────────────────╮  ← yellow outer (selector)
│╭─────────────────────────────╮│
│ │ ▶ [1] #14 · 2 PRs         ││  ← cyan inner (viewing indicator)
│ │   feat/tip                 ││
│╰─────────────────────────────╯│
╰───────────────────────────────╯
```
Implementation: apply the cyan border box first (inner), then wrap that in the yellow border box (outer). Both use no extra padding beyond the border — the border characters themselves create the inset effect.

### Plain item (neither cursor nor viewing)
No border. Default `white` text. `dimColor: true` for secondary lines (author, metadata).

---

## Graph pane conventions (stack picker left column)

The left pane shows a railroad-style ASCII graph:

```
 main               ← base_ref label (dim gray)
 │                  ← trunk line (dim gray)
 ├─● feat/tip       ← fork row: tip PR node + branch name
 │ │                ← connecting line between PR nodes (same color as branch)
 │ ● feat/base      ← continuation node: base PR + branch name
 │                  ← padding: trunk continues to next stack
 ├─◯ feat/b         ← non-selected stack (dim gray throughout)
 └─◯ feat/c         ← last stack
```

### Node characters
| State | Character | Color |
|---|---|---|
| Cursor stack node | `●` (U+25CF) | `yellow` |
| Non-cursor node | `○` (U+25CB) | dim gray |

### Connecting lines
- Between consecutive PR nodes of the **same stack**: explicit `│` at the branch lane column
  - Cursor stack: `yellow`
  - Others: dim gray
- Trunk `│` at column 1: always dim gray

### Alignment
- Fork row prefix: ` ├─` (3 chars) → node at column 3
- Continuation prefix: ` │ ` (3 chars) → node at column 3 (same column as fork node)
- Last-stack fork: ` └─`; last-stack continuation: `   ` (no trunk)

### Branch label width
Labels are truncated to `paneW - 6` characters. The pane width (`GRAPH_W`) is 30 columns by default; the split-pane layout is only activated when `stdout.columns >= 64`.

### Fallback for narrow terminals
Below `SPLIT_MIN_COLS = 64`, `StackPickInk` falls back to the full-width stacked card layout (no graph pane). The bordered box conventions still apply for cursor and viewing states.

---

## Typography

- **Bold**: page/section titles only; cursor item header line.
- **Italic**: not used (poor terminal support).
- **Dim**: hints, secondary metadata. Equivalent to `chalk.dim()` or Ink `dimColor: true`.
- **Uppercase**: not used.

---

## Spacing and layout

- **Card separation**: `marginBottom: 1` between stack entries in the list.
- **Content padding**: `paddingX: 1` inside each card's content `Box` (before borders are applied).
- **Pane gap**: 2 columns between the graph pane and the list pane.
- **Title + hints**: always the top two lines of a picker page. Title is `color: "cyan" bold`; hints are `dimColor: true`.

---

## Key binding display

Key bindings shown in hint lines use the format:
- Literal key: `[s]`, `[b]`, `[o]` (square brackets)
- Named key: `Enter`, `Backspace`, `Esc`, `Tab`
- Separator: ` · ` (space + middle dot + space)
- Color: `dimColor: true` on the entire hint line

---

## Page structure template

Every TUI page follows this top-level layout:

```
╔═ title (cyan bold) ═══════════════════╗
║ hint line (dim)                        ║
║                                        ║
║  [main content]                        ║
║                                        ║
║  [status / error line if any] (red)    ║
╚════════════════════════════════════════╝
```

The "title" and "hint" rows are always the first two text nodes. Status/error appears at the bottom. The main content area grows between them.
