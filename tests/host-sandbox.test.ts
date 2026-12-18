import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalHostSandboxSession } from "@/lib/host-sandbox";

describe("LocalHostSandboxSession", () => {
  let root: string;
  let session: LocalHostSandboxSession;

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), "host-sandbox-test-"));
    session = new LocalHostSandboxSession(root, "ws-test");
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("writes and reads text files, creating parent directories", async () => {
    await session.writeTextFile({ path: "src/deep/hello.txt", content: "line1\nline2\nline3" });
    expect(await session.readTextFile({ path: "src/deep/hello.txt" })).toBe("line1\nline2\nline3");
    expect(await session.readTextFile({ path: "missing.txt" })).toBeNull();
  });

  it("slices text reads by 1-based inclusive line ranges", async () => {
    expect(await session.readTextFile({ path: "src/deep/hello.txt", startLine: 2, endLine: 3 })).toBe("line2\nline3");
    // endLine past EOF returns through EOF.
    expect(await session.readTextFile({ path: "src/deep/hello.txt", startLine: 3, endLine: 99 })).toBe("line3");
  });

  it("stats and lists directory entries", async () => {
    expect(await session.stat({ path: "src/deep/hello.txt" })).toEqual({ type: "file", size: 17 });
    const entries = await session.listDirectory({ path: "." });
    expect(entries?.some((e) => e.name === "src" && e.type === "directory")).toBe(true);
    expect(await session.listDirectory({ path: "does-not-exist" })).toBeNull();
  });

  it("runs shell commands with the workspace as cwd", async () => {
    const res = await session.run({ command: "echo from-host && echo err-line 1>&2" });
    expect(res.exitCode).toBe(0);
    expect(res.stdout.trim()).toBe("from-host");
    expect(res.stderr.trim()).toBe("err-line");
  });

  it("reports non-zero exit codes for failing commands", async () => {
    // Portable across bash and cmd: `exit 3` works in both shells.
    const res = await session.run({ command: "exit 3" });
    expect(res.exitCode).toBe(3);
  });

  it("clamps escaping paths for reads, writes and command working directories", async () => {
    await expect(session.readTextFile({ path: "../outside.txt" })).rejects.toThrow(/escapes the workspace root/);
    await expect(session.writeTextFile({ path: "../../evil.txt", content: "x" })).rejects.toThrow(/escapes the workspace root/);
    await expect(session.run({ command: "echo hi", workingDirectory: "../.." })).rejects.toThrow(/escapes the workspace root/);
    // Absolute paths outside the root are clamped the same way.
    await expect(session.readTextFile({ path: path.resolve(root, "..", "sibling.txt") })).rejects.toThrow(/escapes the workspace root/);
  });

  it("spawns a process, streams output and kills it", async () => {
    // `sleep` exists in bash; on cmd fall back to ping-based delay.
    const isWin = process.platform === "win32";
    const cmd = isWin ? "ping -n 30 127.0.0.1 > nul" : "sleep 30";
    const proc = await session.spawn({ command: cmd });
    // Give the process a moment, then kill; wait must resolve with a signal code.
    const waited = proc.wait();
    proc.kill();
    const result = await waited;
    expect(result.exitCode).not.toBe(0);
  });

  it("deletes files and reports missing ones", async () => {
    await session.writeTextFile({ path: "tmp-delete.txt", content: "bye" });
    expect(await session.deleteFile({ path: "tmp-delete.txt" })).toBe(true);
    expect(await session.deleteFile({ path: "tmp-delete.txt" })).toBe(false);
  });

  it("does not leak server process secrets into spawned commands", async () => {
    process.env.JARVIS_TEST_LEAK_PROBE = "top-secret";
    try {
      const leaked = await session.run({ command: "echo $JARVIS_TEST_LEAK_PROBE" });
      expect(leaked.stdout.trim()).not.toBe("top-secret");
      const explicit = await session.run({
        command: "echo $INTENTIONAL_VAR",
        env: { INTENTIONAL_VAR: "allowed" },
      });
      expect(explicit.stdout.trim()).toBe("allowed");
    } finally {
      delete process.env.JARVIS_TEST_LEAK_PROBE;
    }
  });

  it("rejects reads through a symlinked directory outside the root", async () => {
    const outsideDir = path.join(root, "..", "outside-link-target");
    await fs.mkdir(outsideDir, { recursive: true });
    await fs.writeFile(path.join(outsideDir, "escaped.txt"), "escaped");
    const link = path.join(root, "evil-link");
    // Junctions are creatable without admin rights on Windows and realpath
    // resolves them exactly like directory symlinks.
    const type = process.platform === "win32" ? "junction" : "dir";
    const created = await fs.symlink(outsideDir, link, type).then(
      () => true,
      () => false,
    );
    try {
      if (!created) return; // Symlink privileges unavailable — skip.
      await expect(session.readFile({ path: "evil-link/escaped.txt" })).rejects.toThrow(
        "Path escapes the workspace root",
      );
    } finally {
      await fs.rm(link, { force: true }).catch(() => {});
      await fs.rm(outsideDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it("rejects nested writes under a symlinked directory outside the root", async () => {
    const outsideDir = path.join(root, "..", "outside-nested");
    await fs.mkdir(outsideDir, { recursive: true });
    const link = path.join(root, "evil-dir-link");
    const type = process.platform === "win32" ? "junction" : "dir";
    const created = await fs.symlink(outsideDir, link, type).then(
      () => true,
      () => false,
    );
    try {
      if (!created) return;
      // The intermediate directories do not exist yet, so a dirname-only
      // check would miss this; the upward walk must catch it.
      await expect(
        session.writeTextFile({ path: "evil-dir-link/new-sub/pwned.txt", content: "x" }),
      ).rejects.toThrow("Path escapes the workspace root");
      await expect(fs.access(path.join(outsideDir, "new-sub"))).rejects.toThrow();
    } finally {
      await fs.rm(link, { force: true }).catch(() => {});
      await fs.rm(outsideDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it("runs commands with arguments and pipes through the session shell", async () => {
    const result = await session.run({ command: "printf 'a b c' | wc -w" });
    expect(result.stdout.trim()).toBe("3");
  });
});
