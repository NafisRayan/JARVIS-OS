import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";
import { loadSkills } from "@/lib/skills";
import { getSettings } from "@/lib/settings";

const SKILLS_DIR = join(process.cwd(), "skills");

async function requireSession(): Promise<NextResponse | null> {
  await connection(); // request-time guard: never prerender (cacheComponents)
  const ok = await isValidSession((await cookies()).get(SESSION_COOKIE)?.value);
  return ok ? null : NextResponse.json({ error: "unauthorized" }, { status: 401 });
}

/** Frontmatter `name` from a SKILL.md body, or null if there is none. */
function frontmatterName(raw: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw);
  if (!match) return null;
  const name = new RegExp("^name\\s*:\\s*(.+)$", "m").exec(match[1])?.[1]?.trim() ?? "";
  return name || null;
}

/** Frontmatter name -> safe directory slug (lowercase, [a-z0-9-]). */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function GET() {
  const unauthorized = await requireSession();
  if (unauthorized) return unauthorized;
  const [skills, settings] = await Promise.all([loadSkills(), getSettings()]);
  let disabled: string[] = [];
  try {
    const parsed = JSON.parse(settings.disabledSkills);
    if (Array.isArray(parsed)) disabled = parsed.filter((s) => typeof s === "string");
  } catch {
    // keep empty
  }
  return NextResponse.json({ skills, disabled });
}

export async function POST(request: Request) {
  const unauthorized = await requireSession();
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as {
    repo?: unknown;
    ref?: unknown;
    path?: unknown;
  } | null;
  const repo = typeof body?.repo === "string" ? body.repo.trim() : "";
  const ref = typeof body?.ref === "string" && body.ref.trim() ? body.ref.trim() : "main";
  const path = typeof body?.path === "string" && body.path.trim() ? body.path.trim() : "SKILL.md";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+$/.test(repo)) {
    return NextResponse.json({ error: "repo must look like owner/repo" }, { status: 400 });
  }
  // Build raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>, encoding each
  // path segment but keeping real "/" separators (branch names contain them).
  const [owner, name] = repo.split("/");
  const url = [
    "https://raw.githubusercontent.com",
    encodeURIComponent(owner),
    encodeURIComponent(name),
    ...ref.split("/").map(encodeURIComponent),
    ...path.split("/").map(encodeURIComponent),
  ].join("/");

  let raw: string;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) {
      return NextResponse.json(
        { error: `fetch failed: ${res.status} ${res.statusText} for ${url}` },
        { status: 502 },
      );
    }
    raw = await res.text();
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out after 30s" : "network error";
    return NextResponse.json({ error: `fetch failed: ${reason}` }, { status: 502 });
  }

  const skillName = frontmatterName(raw);
  if (!skillName) {
    return NextResponse.json(
      { error: "not a skill: missing --- frontmatter with a name: field" },
      { status: 400 },
    );
  }
  const slug = slugify(skillName);
  if (!slug) {
    return NextResponse.json({ error: `skill name "${skillName}" has no usable characters` }, { status: 400 });
  }

  const dir = join(SKILLS_DIR, slug);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "SKILL.md"), raw, "utf8");
  return NextResponse.json({ installed: skillName }, { status: 201 });
}

export async function DELETE(request: Request) {
  const unauthorized = await requireSession();
  if (unauthorized) return unauthorized;

  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || /[/\\]/.test(name) || name.includes("..")) {
    return NextResponse.json({ error: "invalid skill name" }, { status: 400 });
  }
  const dir = join(SKILLS_DIR, name);
  if (!(await stat(dir).then(
    () => true,
    () => false,
  ))) {
    return NextResponse.json({ error: `skill "${name}" is not installed` }, { status: 404 });
  }
  await rm(dir, { recursive: true, force: true });
  return NextResponse.json({ deleted: name });
}
