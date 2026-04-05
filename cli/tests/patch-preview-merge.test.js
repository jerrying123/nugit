import { describe, it, expect } from "vitest";
import { buildMergedPreviewFromPatch } from "../src/stack-view/patch-preview-merge.js";

describe("buildMergedPreviewFromPatch", () => {
  it("merges blob with unified patch add/del/context", () => {
    const patch = `diff --git a/foo.txt b/foo.txt
index 111..222 100644
--- a/foo.txt
+++ b/foo.txt
@@ -1,2 +1,3 @@
 line1
-removed
+added
+added2
 last
`;
    const blob = "line1\nadded\nadded2\nlast";
    const rows = buildMergedPreviewFromPatch(blob, patch, "foo.txt");
    expect(rows).not.toBeNull();
    expect(rows?.map((r) => r.kind)).toEqual(["ctx", "del", "add", "add", "ctx"]);
    expect(rows?.map((r) => r.text).join("|")).toMatch(/line1\|removed\|added\|added2\|last/);
  });
});
