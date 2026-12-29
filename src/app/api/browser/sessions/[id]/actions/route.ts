import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import { getBrowserSession, runManualBrowserAction } from "@/lib/browser-agent";

export const maxDuration = 60;

/** Which screenshot the user was looking at; input aimed at an older one is refused. */
const viewId = z.string().max(200).nullish();

const ActionBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("navigate"), url: z.string().trim().min(1).max(2048) }),
  z.object({ action: z.literal("screenshot") }),
  z.object({
    action: z.literal("clickAt"),
    x: z.number().finite().min(0).max(4000),
    y: z.number().finite().min(0).max(4000),
    viewId,
  }),
  z.object({
    action: z.literal("typeText"),
    text: z.string().min(1).max(2000),
    submit: z.boolean().optional(),
    viewId,
  }),
  z.object({ action: z.literal("back") }),
  z.object({ action: z.literal("reload") }),
  z.object({ action: z.literal("stop") }),
  z.object({ action: z.literal("clear") }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const { id: rawId } = await ctx.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Invalid session id." }, { status: 400 });
  }

  const session = await getBrowserSession(id);
  if (!session) return Response.json({ error: "Session not found." }, { status: 404 });

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ActionBody.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid browser action.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const result = await runManualBrowserAction(session, parsed.data);
    return Response.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Browser action failed.";
    return Response.json({ error: message }, { status: 500 });
  }
}
