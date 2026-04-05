import { describe, it, expect, vi, beforeEach } from "vitest";
import { mergeBranchModel } from "../src/services/repo-branches.js";

// Mock execFileSync so we can control ahead/behind output without a real git repo
vi.mock("child_process", async (importOriginal) => {
  const orig = await importOriginal();
  return {
    ...orig,
    execFileSync: vi.fn((_cmd, args, _opts) => {
      // For rev-list --left-right --count calls, return canned output
      if (args[0] === "rev-list") {
        return "2\t3\n"; // 2 behind, 3 ahead
      }
      // for-each-ref — not called in these tests (local branches passed directly)
      return "";
    })
  };
});

describe("mergeBranchModel", () => {
  it("local_only when branch only in local", async () => {
    const local = [{ name: "feat/x", sha: "aaa111" }];
    const remote = [];
    const rows = await mergeBranchModel(local, remote, null);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("local_only");
    expect(rows[0].local).not.toBeNull();
    expect(rows[0].remote).toBeNull();
  });

  it("remote_only when branch only on remote", async () => {
    const local = [];
    const remote = [{ name: "feat/y", sha: "bbb222" }];
    const rows = await mergeBranchModel(local, remote, null);
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("remote_only");
  });

  it("in_sync when SHAs match", async () => {
    const sha = "abc1234";
    const local = [{ name: "main", sha }];
    const remote = [{ name: "main", sha }];
    const rows = await mergeBranchModel(local, remote, null);
    expect(rows[0].status).toBe("in_sync");
  });

  it("computes ahead/behind with git when root provided", async () => {
    const local = [{ name: "feat/z", sha: "aaa" }];
    const remote = [{ name: "feat/z", sha: "bbb" }];
    const rows = await mergeBranchModel(local, remote, "/fake/root");
    // The mock returns "2\t3" → 2 behind, 3 ahead → diverged
    expect(rows[0].status).toBe("diverged");
    expect(rows[0].ahead).toBe(3);
    expect(rows[0].behind).toBe(2);
  });

  it("sorts local_ahead before in_sync", async () => {
    const { execFileSync } = await import("child_process");
    // Override: first call returns ahead=1 behind=0 (local_ahead), second SHA match = in_sync
    let call = 0;
    execFileSync.mockImplementation((_cmd, args) => {
      if (args[0] === "rev-list") {
        call += 1;
        return call === 1 ? "0\t1\n" : "0\t0\n"; // first: local ahead; second: in sync
      }
      return "";
    });

    const local = [
      { name: "feat/a", sha: "aaa" },
      { name: "main", sha: "match" }
    ];
    const remote = [
      { name: "feat/a", sha: "bbb" },
      { name: "main", sha: "match" }
    ];
    const rows = await mergeBranchModel(local, remote, "/fake/root");
    const statuses = rows.map((r) => r.status);
    expect(statuses.indexOf("local_ahead")).toBeLessThan(statuses.indexOf("in_sync"));
  });
});
