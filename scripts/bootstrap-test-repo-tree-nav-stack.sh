#!/usr/bin/env bash
# Create tree-showcase files for one layer of the demo stack (run from test-repo root).
# Usage (test-repo inside nugit monorepo, cwd = test-repo/):
#   ../scripts/bootstrap-test-repo-tree-nav-stack.sh base
#   ../scripts/bootstrap-test-repo-tree-nav-stack.sh mid
#   ../scripts/bootstrap-test-repo-tree-nav-stack.sh tip
# Always run with cwd = your test-repo clone (paths are relative to cwd).

set -euo pipefail
ROOT="samples/tree-showcase"
LAYER="${1:-}"

if [[ ! "$LAYER" =~ ^(base|mid|tip)$ ]]; then
  echo "Usage: $0 base|mid|tip" >&2
  exit 1
fi

mk() { mkdir -p "$1"; }

if [[ "$LAYER" == "base" ]]; then
  mk "$ROOT/level1/level2/level3"
  mk "$ROOT/level1"
  mk "$ROOT/bin"

  cat > "$ROOT/README.md" << 'EOF'
# Tree showcase

Synthetic deep paths for nugit browse / stack view demos (adds, deletes, nested dirs).
EOF

  cat > "$ROOT/level1/level2/level3/deep-config.yaml" << 'EOF'
app:
  depth: 3
  removed_on_tip: true
EOF

  cat > "$ROOT/level1/level2/leaf-a.ts" << 'EOF'
export const a = 1;
EOF

  cat > "$ROOT/level1/sibling-b.css" << 'EOF'
.showcase { margin: 0; }
EOF

  echo "replaced in mid layer" > "$ROOT/legacy-flat-old.txt"

  cat > "$ROOT/bin/shallow.sh" << 'EOF'
#!/bin/sh
echo ok
EOF

  echo "Layer base: created under $ROOT — git add, add .nugit/stack.json, commit, push, open PR."
  exit 0
fi

if [[ "$LAYER" == "mid" ]]; then
  mk "$ROOT/level1/level2/level3/level4"
  mk "$ROOT/services/nested/python/pkg/sub/deeper"
  mk "$ROOT/web/react/deep/ui"

  cat > "$ROOT/level1/level2/level3/level4/widget.rs" << 'EOF'
pub fn widget_id() -> &'static str {
    "tree-nav-widget"
}
EOF

  cat > "$ROOT/services/nested/python/pkg/sub/module_a.py" << 'EOF'
"""Package entry for nested Python demo."""
DEPTH = 4
EOF

  cat > "$ROOT/services/nested/python/pkg/sub/deeper/helpers.py" << 'EOF'
def path_depth() -> int:
    return 5
EOF

  cat > "$ROOT/web/react/deep/ui/ButtonStub.tsx" << 'EOF'
import React from "react";
export const ButtonStub = () => <button type="button">demo</button>;
EOF

  cat > "$ROOT/level1/level2/leaf-a.ts" << 'EOF'
export const a = 2;
export const note = "edited on mid";
EOF

  rm -f "$ROOT/legacy-flat-old.txt"

  echo "Layer mid: added Rust/Python/React depth, removed legacy-flat-old.txt, edited leaf-a.ts — update stack.json to 2 PRs."
  exit 0
fi

# tip
mk "$ROOT/tools/cli/go/cmd/deep/sub/pkg"
mk "$ROOT/docs/internal/arch/deep/platform"
mk "$ROOT/data/json/configs/app/nested"

cat > "$ROOT/tools/cli/go/cmd/deep/sub/pkg/util.go" << 'EOF'
package pkg

func TreeLabel() string {
	return "tree-nav-deep"
}
EOF

cat > "$ROOT/docs/internal/arch/deep/platform/overview.md" << 'EOF'
# Platform overview

Nested docs path for tree navigation demos.
EOF

echo '{"demo": true, "nested": {"depth": 6}}' > "$ROOT/data/json/configs/app/nested/defaults.json"

rm -f "$ROOT/level1/level2/level3/deep-config.yaml"
rm -f "$ROOT/bin/shallow.sh"

perl -i -pe 's/margin: 0/margin: 1px/' "$ROOT/level1/sibling-b.css" 2>/dev/null || {
  echo ".showcase { margin: 1px; }" > "$ROOT/level1/sibling-b.css"
}

cat > "$ROOT/level1/level2/level3/level4/widget.rs" << 'EOF'
pub fn widget_id() -> &'static str {
    "tree-nav-widget-v2"
}
EOF

echo "Layer tip: added Go/docs/json depth, removed deep-config.yaml and bin/shallow.sh, tweaked css and widget.rs — update stack.json to 3 PRs."
