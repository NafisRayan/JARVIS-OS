import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import {
  createBrowserSession,
  deleteBrowserSession,
  getBrowserSession,
  getBrowserSessionMessages,
  listBrowserSessions,
  updateBrowserSession,
} from "@/lib/browser-agent";
import { withJsonErrors } from "@/lib/route-errors";

const CreateBody = z.object({
  name: z.string().trim().min(1).max(80),
  runtimeMode: z.enum(["host", "cloud"]).optional(),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
});

const PatchBody = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(80).optional(),
  runtimeMode: z.enum(["host", "cloud"]).optional(),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
});

const DeleteBody = z.object({
  id: z.number().int().positive(),
});

export const GET = withJsonErrors("Could not load browser sessions.", async (req: Request) => {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const { searchParams } = new URL(req.url);
  const idParam = searchParams.get("id");
  if (idParam) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) {
      return Response.json({ error: "Invalid session id." }, { status: 400 });
    }
    const session = await getBrowserSession(id);
    if (!session) return Response.json({ error: "Session not found." }, { status: 404 });
    const messages = await getBrowserSessionMessages(id);
    return Response.json({ session, messages });
  }

  const sessions = await listBrowserSessions();
  return Response.json({ sessions });
});

export const POST = withJsonErrors("Could not create the browser session.", async (req: Request) => {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = CreateBody.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid session payload.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const session = await createBrowserSession(parsed.data);
  return Response.json({ session }, { status: 201 });
});

export const PATCH = withJsonErrors("Could not update the browser session.", async (req: Request) => {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = PatchBody.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid update payload.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  const { id, ...patch } = parsed.data;
  const session = await updateBrowserSession(id, patch);
  if (!session) return Response.json({ error: "Session not found." }, { status: 404 });
  return Response.json({ session });
});

export const DELETE = withJsonErrors("Could not delete the browser session.", async (req: Request) => {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const { searchParams } = new URL(req.url);
  let id = Number(searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    try {
      const parsed = DeleteBody.safeParse(await req.json());
      if (parsed.success) id = parsed.data.id;
    } catch {
      // handled below
    }
  }
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Invalid session id." }, { status: 400 });
  }
  const ok = await deleteBrowserSession(id);
  if (!ok) return Response.json({ error: "Session not found." }, { status: 404 });
  return Response.json({ ok: true });
});
