import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { documents, personas, projects } from "@/db/schema";

/* Projects (own instructions, provider, persona and knowledge scope) and
 * personas (own prompt, voice, provider and optionally isolated memory).
 * JARVIS itself is the built-in default persona: id null, never stored. */

export const ProjectInput = z.object({
  name: z.string().trim().min(1).max(128),
  systemPrompt: z.string().max(20_000).default(""),
  providerId: z.number().int().nullable().default(null),
  personaId: z.number().int().nullable().default(null),
});

export const PersonaInput = z.object({
  name: z.string().trim().min(1).max(64),
  avatar: z.string().max(16).default(""),
  systemPrompt: z.string().max(20_000).default(""),
  ttsVoice: z.string().max(64).default(""),
  providerId: z.number().int().nullable().default(null),
  memoryScope: z.enum(["shared", "own"]).default("shared"),
});

export type Project = typeof projects.$inferSelect;
export type Persona = typeof personas.$inferSelect;

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    // table missing before `drizzle-kit push`: degrade
    return fallback;
  }
}

export const listProjects = () => safe(() => db.select().from(projects).orderBy(asc(projects.name)), [] as Project[]);
export const listPersonas = () => safe(() => db.select().from(personas).orderBy(asc(personas.name)), [] as Persona[]);

export async function getProject(id: number): Promise<Project | null> {
  return safe(async () => (await db.select().from(projects).where(eq(projects.id, id)))[0] ?? null, null);
}
export async function getPersona(id: number): Promise<Persona | null> {
  return safe(async () => (await db.select().from(personas).where(eq(personas.id, id)))[0] ?? null, null);
}

export async function createProject(input: z.input<typeof ProjectInput>) {
  const v = ProjectInput.parse(input);
  return (await db.insert(projects).values(v).returning())[0];
}
export async function updateProject(id: number, patch: Partial<z.input<typeof ProjectInput>>) {
  const v = ProjectInput.partial().parse(patch);
  return (await db.update(projects).set(v).where(eq(projects.id, id)).returning())[0] ?? null;
}
export async function deleteProject(id: number) {
  // documents fall back to global knowledge instead of disappearing
  await db.update(documents).set({ projectId: null }).where(eq(documents.projectId, id));
  return (await db.delete(projects).where(eq(projects.id, id)).returning()).length > 0;
}

export async function createPersona(input: z.input<typeof PersonaInput>) {
  const v = PersonaInput.parse(input);
  return (await db.insert(personas).values(v).returning())[0];
}
export async function updatePersona(id: number, patch: Partial<z.input<typeof PersonaInput>>) {
  const v = PersonaInput.partial().parse(patch);
  return (await db.update(personas).set(v).where(eq(personas.id, id)).returning())[0] ?? null;
}
export async function deletePersona(id: number) {
  await db.update(projects).set({ personaId: null }).where(eq(projects.personaId, id));
  return (await db.delete(personas).where(eq(personas.id, id)).returning()).length > 0;
}

export type ConversationContext = {
  projectId: number | null;
  projectName: string | null;
  systemPrompt: string;
  providerId: number | null;
  personaId: number | null;
  personaName: string | null;
  ttsVoice: string | null;
  /** persona id whose memories are isolated, or null for shared memory */
  memoryPersonaId: number | null;
};

/** Resolve the effective context for a request. An explicit persona wins
 * over the project's persona; unknown ids fall back to JARVIS / no project. */
export async function getConversationContext(
  projectId?: number | null,
  personaId?: number | null,
): Promise<ConversationContext> {
  const project = projectId ? await getProject(projectId) : null;
  const effPersonaId = personaId ?? project?.personaId ?? null;
  const persona = effPersonaId ? await getPersona(effPersonaId) : null;
  const prompts = [
    persona?.systemPrompt ? `You are acting as the persona "${persona.name}".\n${persona.systemPrompt}` : "",
    project?.systemPrompt ? `Project "${project.name}" instructions:\n${project.systemPrompt}` : "",
  ].filter(Boolean);
  return {
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
    systemPrompt: prompts.join("\n\n"),
    providerId: persona?.providerId ?? project?.providerId ?? null,
    personaId: persona?.id ?? null,
    personaName: persona?.name ?? null,
    ttsVoice: persona?.ttsVoice || null,
    memoryPersonaId: persona && persona.memoryScope === "own" ? persona.id : null,
  };
}
