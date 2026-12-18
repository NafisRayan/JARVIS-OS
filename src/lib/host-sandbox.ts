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

/** Windows lacks a POSIX shell at `cmd /c`. Pi's tools emit POSIX commands,
 * so route them through Git Bash when present. Bare `bash` on Windows
 * resolves to the WSL launcher (different filesystem, often unconfigured) —
 * probe known Git Bash install paths and `JARVIS_BASH_PATH` instead. */
let cachedWinBashPath: string | null | undefined;
async function resolveWindowsBash(): Promise<string | null> {
  if (cachedWinBashPath !== undefined) return cachedWinBashPath;
  const override = process.env.JARVIS_BASH_PATH;
  const candidates = [
    ...(override ? [override] : []),
    "C:\\Program Files\\Git\\bin\\bash.exe",
    "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
    "C:\\Program Files\\Git\\usr\\bin\\bash.exe",
  ];
  // Cache only hits: a miss (Git Bash not installed yet, or a bad override)
  // stays re-probeable, and existsSync on three fixed paths is cheap.
  const found = candidates.find((p) => existsSync(p)) ?? null;
  if (found) cachedWinBashPath = found;
  return found;
}

export class LocalHostSandboxSession implements SandboxSession {
  readonly id: string;
  readonly defaultWorkingDirectory: string;
  readonly description: string;
  private readonly root: string;
  private readonly rootPosix: string;
  private cachedRealRoot: string | undefined;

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
    // Pi resolves tool paths POSIX-style against this directory. A native
    // Windows path ("C:\\...") is not a valid POSIX cwd — report msys form
    // ("/c/...") and translate it back on every path that enters the session.
    this.rootPosix = toPosixPath(this.root);
    this.defaultWorkingDirectory = process.platform === "win32" ? this.rootPosix : this.root;
    this.description =
      `Local host workspace at ${this.root} on ${process.platform}. ` +
      "Commands run directly on the host machine with the app process's user.";
    // The runtime impl returns the process union; the property carries the
    // contract's overload surface (structurally identical, unifiable only by
    // assertion).
    const spawnUnion = (options: SandboxSpawnOptions) => this.spawnImpl(options);
    this.spawn = spawnUnion as typeof this.spawn;
  }

  /** Native absolute path clamped inside the workspace root. Accepts native
   * absolute, msys ("/c/..."), and relative paths; anything that would land
   * outside the root throws.
   *
   * On Windows pi joins tool paths with node's win32 path (backslashes),
   * while the harness resolves them onto the msys workDir — producing mixed
   * strings like "/c/.../pi-x/C:\\Users\\...\\file.txt". When a drive path is
   * embedded, restart resolution from that drive: it is the path pi meant. */
  private resolve(relPath: string): string {
    let candidate = relPath;
    if (process.platform === "win32") {
      // msys translation is a Windows-only concern: on Linux a literal
      // "/a/file.txt" is a real single-letter directory, not drive A.
      const msys = /^\/([a-z])(?:\/(.*))?$/i.exec(candidate);
      if (msys) {
        const drive = `${msys[1].toUpperCase()}:`;
        candidate = msys[2] ? path.posix.join(drive, msys[2]) : drive;
      }
      // The LAST drive reference wins: the msys-converted prefix contributes
      // its own "C:", while the embedded pi-joined path carries the real one.
      let lastDrive: RegExpExecArray | null = null;
      for (const m of candidate.matchAll(/([A-Za-z]):[\\/]/g)) lastDrive = m;
      if (lastDrive && lastDrive.index > 0) {
        candidate = candidate.slice(lastDrive.index);
      }
    }
    const abs = path.resolve(this.root, candidate);
    this.assertInside(abs, relPath);
    return abs;
  }

  private assertInside(abs: string, relPath: string): void {
    const rootAbs = path.resolve(this.root);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) {
      throw new Error(`Path escapes the workspace root: ${relPath}`);
    }
  }

  /** Realpath-verified resolve: catches symlinks inside the workspace that
   * point outside it, which the lexical clamp cannot see. Walks UP to the
   * deepest existing ancestor — a single dirname check misses nested writes
   * like "evil-dir-link/new-sub/pwned.txt", whose intermediate directories
   * do not exist yet but whose "evil-dir-link" symlink would be followed by
   * the subsequent recursive mkdir. The small TOCTOU window between check
   * and open remains (accepted; the workspace is user-owned code execution). */
  private async resolveReal(relPath: string): Promise<string> {
    const abs = this.resolve(relPath);
    const realRoot = await this.realRootPath();
    let probe = abs;
    for (;;) {
      const real = await fs.realpath(probe).catch(() => undefined);
      if (real) {
        this.assertInsideReal(real, realRoot, relPath);
        return abs;
      }
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    // Reached the filesystem root without resolving anything: the lexical
    // clamp already passed, so this can only happen if the workspace root
    // vanished mid-flight. Fail closed.
    throw new Error(`Path escapes the workspace root: ${relPath}`);
  }

  /** realpath of the workspace root, cached. macOS (/var → /private/var) and
   * symlinked workspace directories make lexical root comparisons reject
   * every legitimate operation, so realpath checks must compare real-to-real. */
  private async realRootPath(): Promise<string> {
    // Cache only a successful resolution: if the root does not exist yet
    // (early op before ensureRoot), caching the lexical fallback would stick
    // even after the root appears under a symlinked path, silently breaking
    // real-to-real comparison for the session's lifetime.
    if (this.cachedRealRoot === undefined) {
      const real = await fs.realpath(this.root).catch(() => undefined);
      if (real === undefined) return this.root;
      this.cachedRealRoot = real;
    }
    return this.cachedRealRoot;
  }

  private assertInsideReal(real: string, realRoot: string, relPath: string): void {
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) {
      throw new Error(`Path escapes the workspace root: ${relPath}`);
    }
  }

  private async resolveWorkingDirectory(workingDirectory?: string): Promise<string> {
    return this.resolveReal(workingDirectory ?? ".");
  }

  async ensureRoot(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
  }

  async readFile(options: { path: string }) {
    const abs = await this.resolveReal(options.path);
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
    const abs = await this.resolveReal(options.path);
    try {
      return new Uint8Array(await fs.readFile(abs));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async readTextFile(options: { path: string; encoding?: string; startLine?: number; endLine?: number }) {
    const abs = await this.resolveReal(options.path);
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
    const abs = await this.resolveReal(options.path);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, options.content);
  }

  async writeTextFile(options: { path: string; content: string; encoding?: string }) {
    const abs = await this.resolveReal(options.path);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, options.content, (options.encoding as BufferEncoding | undefined) ?? "utf-8");
  }

  async stat(options: { path: string }) {
    const abs = await this.resolveReal(options.path);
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
    const abs = await this.resolveReal(options.path);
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
    const abs = await this.resolveReal(options.path);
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
    const cwd = await this.resolveWorkingDirectory(options.workingDirectory);
    await fs.mkdir(cwd, { recursive: true });
    const env = { ...hostCommandEnv(), ...options.env } as NodeJS.ProcessEnv;

    let child: ChildProcess;
    if (process.platform === "win32") {
      const bashPath = await resolveWindowsBash();
      if (bashPath) {
        // Git Bash speaks msys paths ("/c/...") — the same form the session
        // reports as its default working directory, so commands stay coherent.
        child = nodeSpawn(bashPath, ["-lc", options.command], { cwd, env, windowsHide: true });
      } else {
        child = nodeSpawn(options.command, { cwd, env, shell: true, windowsHide: true });
      }
    } else {
      // Agent commands arrive as shell strings ("npm test", "ls -la | wc").
      // shell:false would treat the whole string as an executable filename
      // and ENOENT on every Linux/macOS command with arguments. Alpine and
      // other minimal images ship sh without bash.
      const shell = existsSync("/bin/bash") ? ["/bin/bash", "-lc"] : ["/bin/sh", "-c"];
      child = nodeSpawn(shell[0], [shell[1], options.command], { cwd, env });
    }

    const abort = () => void child.kill();
    options.abortSignal?.addEventListener("abort", abort, { once: true });

    const stdout = child.stdout ? readableToWeb(child.stdout) : webEmptyStream();
    const stderr = child.stderr ? readableToWeb(child.stderr) : webEmptyStream();

    const wait = () => {
      const { promise, resolve, reject } = Promise.withResolvers<{ exitCode: number }>();
      child.once("error", (err) => {
        options.abortSignal?.removeEventListener("abort", abort);
        reject(err);
      });
      child.once("close", (code) => {
        options.abortSignal?.removeEventListener("abort", abort);
        // code === null means the process was killed by a signal — never a
        // clean exit; report 130 (128+SIGTERM convention).
        resolve({ exitCode: code ?? 130 });
      });
      return promise;
    };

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

/** Environment for agent-spawned host commands. Explicit allowlist: the app
 * process carries secrets (DATABASE_URL, JARVIS_PASSPHRASE, provider keys)
 * that must not leak into model-authored commands. Intentional credentials
 * still flow through `options.env` per call. */
function hostCommandEnv(): NodeJS.ProcessEnv {
  const allow = process.platform === "win32"
    ? [
        "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "TEMP", "TMP",
        "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
        "PROGRAMFILES", "COMMONPROGRAMFILES", "NUMBER_OF_PROCESSORS", "OS",
        "PROCESSOR_ARCHITECTURE", "SYSTEMDRIVE", "ALLUSERSPROFILE",
      ]
    : ["PATH", "HOME", "TMPDIR", "LANG", "LC_ALL", "TERM", "NODE_ENV"];
  const env = {} as NodeJS.ProcessEnv;
  for (const key of allow) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  if (env.PATH === undefined && process.env.Path !== undefined) {
    env.PATH = process.env.Path;
  }
  return env;
}

/** "C:\\Users\\x" → "/c/Users/x" — the form Pi's POSIX path logic accepts. */
function toPosixPath(absPath: string): string {
  if (process.platform !== "win32") return absPath.replace(/\\/g, "/");
  const norm = absPath.replace(/\\/g, "/");
  const m = /^([A-Za-z]):(\/.*)$/.exec(norm);
  return m ? `/${m[1].toLowerCase()}${m[2]}` : norm;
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
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total < maxBytes) {
      chunks.push(value);
      total += value.byteLength;
    } else if (!truncated) {
      truncated = true;
    }
  }
  const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
  return truncated ? `${text}\n[output truncated at ${maxBytes} bytes]` : text;
}

/** True when the platform can host workspaces (always true — this is the
 * machine the app already runs on). Exported for route gating symmetry. */
export function isHostRuntimeAvailable(): boolean {
  return typeof existsSync === "function";
}
