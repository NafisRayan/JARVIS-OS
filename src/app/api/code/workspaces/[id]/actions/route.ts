import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import {
  clearWorkspaceMessages,
  getWorkspace,
  getWorkspaceDiff,
  getWorkspacePreview,
  listWorkspaceFiles,
  readWorkspaceFile,
  runWorkspaceCommand,
  stopWorkspaceSandbox,
} from "@/lib/coding-agent";

export const maxDuration = 120;

const ActionBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("files") }),
  z.object({ action: z.literal("read"), path: z.string().min(1).max(512) }),
  z.object({ action: z.literal("diff") }),
  z.object({ action: z.literal("command"), command: z.string().trim().min(1).max(4000) }),
  z.object({ action: z.literal("preview"), port: z.number().int().min(1024).max(65535).optional() }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("clear") }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Invalid workspace id." }, { status: 400 });
  }

  const workspace = await getWorkspace(id);
  if (!workspace) {
    return Response.json({ error: "Workspace not found." }, { status: 404 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ActionBody.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid action payload.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    switch (parsed.data.action) {
      case "files": {
        const files = await listWorkspaceFiles(workspace);
        return Response.json({ files });
      }
      case "read": {
        const file = await readWorkspaceFile(workspace, parsed.data.path);
        return Response.json(file);
      }
      case "diff": {
        const result = await getWorkspaceDiff(workspace);
        return Response.json(result);
      }
      case "command": {
        const result = await runWorkspaceCommand(workspace, parsed.data.command);
        return Response.json(result);
      }
      case "preview": {
        const result = await getWorkspacePreview(workspace, parsed.data.port);
        return Response.json(result);
      }
      case "stop": {
        const result = await stopWorkspaceSandbox(workspace);
        return Response.json({ stopped: true, ...result });
      }
      case "clear": {
        await clearWorkspaceMessages(workspace.id);
        return Response.json({ cleared: true });
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Action failed.";
    return Response.json({ error: message }, { status: 500 });
  }
}
