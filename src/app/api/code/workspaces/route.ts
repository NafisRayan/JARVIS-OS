import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaceMessages,
  listWorkspaces,
  updateWorkspace,
} from "@/lib/coding-agent";

const CreateBody = z.object({
  name: z.string().trim().min(1).max(80),
  runtime: z.enum(["node24", "node22", "python3.13"]).optional(),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
  previewPort: z.number().int().min(1024).max(65535).optional(),
  runtimeMode: z.enum(["sandbox", "host"]).optional(),
});

const PatchBody = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(80).optional(),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
  previewPort: z.number().int().min(1024).max(65535).optional(),
  runtimeMode: z.enum(["sandbox", "host"]).optional(),
});

const DeleteBody = z.object({
  id: z.number().int().positive(),
});

export async function GET(req: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const url = new URL(req.url);
  const idParam = url.searchParams.get("id");
  if (idParam) {
    const id = Number(idParam);
    if (!Number.isInteger(id) || id <= 0) {
      return Response.json({ error: "Invalid workspace id." }, { status: 400 });
    }
    const workspace = await getWorkspace(id);
    if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const messages = await listWorkspaceMessages(id);
    return Response.json({ workspace, messages });
  }

  const workspaces = await listWorkspaces();
  return Response.json({ workspaces });
}

export async function POST(req: Request) {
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
      { error: "Invalid workspace payload.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const workspace = await createWorkspace(parsed.data);
  return Response.json({ workspace }, { status: 201 });
}

export async function PATCH(req: Request) {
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
  const workspace = await updateWorkspace(id, patch);
  if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 });
  return Response.json({ workspace });
}

export async function DELETE(req: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const url = new URL(req.url);
  let id = Number(url.searchParams.get("id") ?? "");
  if (!Number.isInteger(id) || id <= 0) {
    try {
      const parsed = DeleteBody.safeParse(await req.json());
      if (parsed.success) id = parsed.data.id;
    } catch {
      // handled below
    }
  }
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Invalid workspace id." }, { status: 400 });
  }

  const ok = await deleteWorkspace(id);
  if (!ok) return Response.json({ error: "Workspace not found." }, { status: 404 });
  return Response.json({ deleted: true, id });
}
