import { spawn as nodeSpawn, type ChildProcess } from "node:child_process";
import { promises as fs, existsSync } from "node:fs";
import path from "node:path";
import type {
  Experimental_SandboxProcess,
  Experimental_SandboxSession,
  Experimental_SandboxSpawnOptions as SandboxSpawnOptions,
  Experimental_SandboxSpawnOptionsWithStdin as SandboxSpawnOptionsWithStdin,
} from "@ai-sdk/provider-utils";

/**
 * Execution substrate for Code Studio's "host" runtime mode: a harness
 * `SandboxSession` backed directly by the machine hosting the app (local PC,
 * VPS, phone) — no Vercel Sandbox required. Pi's builtin tools (read, write,
 * edit, bash, grep, find, ls) and the workspace file/terminal ops all run
 * through this object, exactly as they would against a sandbox VM.
 *
 * Security boundary: every path (relative or absolute) is clamped inside the
 * workspace root; an escaping path throws. Shell commands run with the app
 * process's user — that is the point of host mode, so approval modes
 * (strict = ask per call) and owner-gated routes are the guards.
 */

type SandboxSession = Experimental_SandboxSession;

const MAX_RUN_OUTPUT_BYTES = 8 * 1024 * 1024;

/** Windows lacks a POSIX shell at `cmd /c`; Git Bash is the common substitute.
 * Detect once per process and reuse. */
let cachedWinShell: "bash" | "cmd" | null = null;
async function resolveWindowsShell(): Promise<"bash" | "cmd"> {
  if (cachedWinShell) return cachedWinShell;
  const probe = nodeSpawn("bash", ["-lc", "echo ok"], { shell: false, windowsHide: true });
  const found = await new Promise<boolean>((resolve) => {
    probe.once("error", () => resolve(false));
    probe.once("exit", (code) => resolve(code === 0));
  });
  cachedWinShell = found ? "bash" : "cmd";
  return cachedWinShell;
}

export class LocalHostSandboxSession implements SandboxSession {
  readonly id: string;
  readonly defaultWorkingDirectory: string;
  readonly description: string;
  private readonly root: string;

  /** Overload surface mirrors the harness SandboxSession contract so the
   * adapter's call sites type-check against either substrate. */
  readonly spawn: {
    (options: SandboxSpawnOptionsWithStdin): Promise<Experimental_SandboxProcess & { stdin: WritableStream<Uint8Array> }>;
    (options: SandboxSpawnOptions): Promise<Experimental_SandboxProcess>;
    (options: SandboxSpawnOptions): Promise<Experimental_SandboxProcess>;
  };

  constructor(root: string, id: string) {
    this.root = path.resolve(root);
    this.id = id;
    this.defaultWorkingDirectory = this.root;
    this.description =
      `Local host workspace at ${this.root} on ${process.platform}. ` +
      "Commands run directly on the host machine with the app process's user.";
    // The runtime impl returns the process union; the property carries the
    // contract's overload surface (structurally identical, unifiable only by
    // assertion).
    const spawnUnion = (options: SandboxSpawnOptions) => this.spawnImpl(options);
    this.spawn = spawnUnion as typeof this.spawn;
  }

  /** Absolute path clamped inside the workspace root. */
  private resolve(relPath: string): string {
    const abs = path.resolve(this.root, relPath);
    if (abs !== this.root && !abs.startsWith(this.root + path.sep)) {
      console.error("[host-sandbox] resolve-THROW", JSON.stringify({ in: relPath, root: this.root, abs }));
      throw new Error(`Path escapes the workspace root: ${relPath}`);
    }
    return abs;
  }

  private resolveWorkingDirectory(workingDirectory?: string): string {
    const dir = this.resolve(workingDirectory ?? ".");
    return dir;
  }

  async ensureRoot(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
  }

  async readFile(options: { path: string }) {
    const abs = this.resolve(options.path);
    try {
      const buf = await fs.readFile(abs);
      return new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(buf));
          controller.close();
        },
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async readBinaryFile(options: { path: string }) {
    const abs = this.resolve(options.path);
    try {
      return new Uint8Array(await fs.readFile(abs));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async readTextFile(options: { path: string; encoding?: string; startLine?: number; endLine?: number }) {
    console.error("[host-sandbox] readTextFile", JSON.stringify(options));
    const abs = this.resolve(options.path);
    try {
      let text = await fs.readFile(abs, (options.encoding as BufferEncoding | undefined) ?? "utf-8");
      if (options.startLine !== undefined || options.endLine !== undefined) {
        const lines = text.split("\n");
        const start = Math.max(1, options.startLine ?? 1);
        const end = Math.min(lines.length, options.endLine ?? lines.length);
        text = lines.slice(start - 1, end).join("\n");
      }
      return text;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async writeFile(options: { path: string; content: ReadableStream<Uint8Array> }) {
    // Drain the stream to bytes; workspace writes are small by contract.
    const reader = options.content.getReader();
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    await this.writeBinaryFile({ path: options.path, content: concatChunks(chunks) });
  }

  async writeBinaryFile(options: { path: string; content: Uint8Array }) {
    console.error("[host-sandbox] writeBinaryFile", JSON.stringify({ in: options.path }));
    const abs = this.resolve(options.path);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, options.content);
  }

  async writeTextFile(options: { path: string; content: string; encoding?: string }) {
    const abs = this.resolve(options.path);
    console.error("[host-sandbox] writeTextFile", JSON.stringify({ in: options.path, abs, cwd: process.cwd() }));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, options.content, (options.encoding as BufferEncoding | undefined) ?? "utf-8");
    console.error("[host-sandbox] writeTextFile OK", abs);
  }

  async stat(options: { path: string }) {
    console.error("[host-sandbox] stat", JSON.stringify(options));
    const abs = this.resolve(options.path);
    try {
      const s = await fs.stat(abs);
      return {
        type: s.isDirectory() ? ("directory" as const) : s.isFile() ? ("file" as const) : ("other" as const),
        size: s.size,
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async listDirectory(options: { path: string }) {
    console.error("[host-sandbox] listDirectory", JSON.stringify(options));
    const abs = this.resolve(options.path);
    try {
      const entries = await fs.readdir(abs, { withFileTypes: true });
      return await Promise.all(
        entries.map(async (entry) => {
          let type: "file" | "directory" | "other" = "other";
          if (entry.isFile()) type = "file";
          else if (entry.isDirectory()) type = "directory";
          else {
            try {
              const s = await fs.stat(path.join(abs, entry.name));
              type = s.isDirectory() ? "directory" : s.isFile() ? "file" : "other";
            } catch {
              // Unreadable entry: report as other.
            }
          }
          return { name: entry.name, type };
        }),
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async deleteFile(options: { path: string }) {
    const abs = this.resolve(options.path);
    try {
      const s = await fs.stat(abs);
      if (s.isDirectory()) throw new Error(`Refusing to delete a directory with deleteFile: ${options.path}`);
      await fs.unlink(abs);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw err;
    }
  }

  private async spawnImpl(options: {
    command: string;
    workingDirectory?: string;
    env?: Record<string, string>;
    abortSignal?: AbortSignal;
    stdin?: boolean;
  }) {
    const cwd = this.resolveWorkingDirectory(options.workingDirectory);
    await fs.mkdir(cwd, { recursive: true });
    const env = { ...process.env, ...options.env };

    let child: ChildProcess;
    if (process.platform === "win32" && (await resolveWindowsShell()) === "bash") {
      child = nodeSpawn("bash", ["-lc", options.command], { cwd, env, windowsHide: true });
    } else {
      child = nodeSpawn(options.command, { cwd, env, shell: true, windowsHide: true });
    }

    const abort = () => void child.kill();
    options.abortSignal?.addEventListener("abort", abort, { once: true });

    const stdout = child.stdout ? readableToWeb(child.stdout) : webEmptyStream();
    const stderr = child.stderr ? readableToWeb(child.stderr) : webEmptyStream();

    const wait = () =>
      new Promise<{ exitCode: number }>((resolve, reject) => {
        child.once("error", (err) => reject(err));
        child.once("close", (code) => {
          options.abortSignal?.removeEventListener("abort", abort);
          // code === null means the process was killed by a signal — never a
          // clean exit; report 130 (128+SIGTERM convention).
          resolve({ exitCode: code ?? 130 });
        });
      });

    if (options.stdin) {
      if (!child.stdin) throw new Error(`Command does not expose a writable stdin: ${options.command}`);
      const stdin = webWritableFromNode(child.stdin);
      return {
        pid: child.pid,
        stdout,
        stderr,
        wait,
        kill: () => killChild(child),
        stdin,
      };
    }
    child.stdin?.end();
    return {
      pid: child.pid,
      stdout,
      stderr,
      wait,
      kill: () => killChild(child),
    };
  }

  async run(options: { command: string; workingDirectory?: string; env?: Record<string, string>; abortSignal?: AbortSignal }) {
    const proc = await this.spawn(options);
    const [stdout, stderr, result] = await Promise.all([
      streamToText(proc.stdout, MAX_RUN_OUTPUT_BYTES),
      streamToText(proc.stderr, MAX_RUN_OUTPUT_BYTES),
      // Windows cmd may fail to spawn exotic commands; surface as exit 127.
      proc.wait().then(
        (r) => r,
        () => ({ exitCode: 127 }),
      ),
    ]);
    return { exitCode: result.exitCode, stdout, stderr };
  }
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function killChild(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise<void>((resolve) => {
    child.once("close", () => resolve());
    child.kill();
    // Force after a grace period; some Windows processes ignore SIGTERM.
    setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      resolve();
    }, 2_000).unref();
  });
}

function readableToWeb(stream: NonNullable<ChildProcess["stdout"]>): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      stream.on("data", (chunk: Buffer) => controller.enqueue(new Uint8Array(chunk)));
      stream.on("end", () => controller.close());
      stream.on("error", (err) => controller.error(err));
    },
    cancel() {
      stream.destroy();
    },
  });
}

function webWritableFromNode(stream: NonNullable<ChildProcess["stdin"]>): WritableStream<Uint8Array> {
  return new WritableStream<Uint8Array>({
    write(chunk) {
      return new Promise<void>((resolve, reject) => {
        stream.write(chunk, (err) => (err ? reject(err) : resolve()));
      });
    },
    close() {
      stream.end();
    },
    abort() {
      stream.destroy();
    },
  });
}

function webEmptyStream(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({ start(controller) { controller.close(); } });
}

async function streamToText(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total < maxBytes) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

/** True when the platform can host workspaces (always true — this is the
 * machine the app already runs on). Exported for route gating symmetry. */
export function isHostRuntimeAvailable(): boolean {
  return typeof existsSync === "function";
}
