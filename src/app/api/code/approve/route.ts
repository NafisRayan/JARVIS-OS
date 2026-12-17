import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import { streamApprovalTurn } from "@/lib/coding-agent";

export const maxDuration = 300;

const ApproveBody = z.object({
  workspaceId: z.number().int().positive(),
  approvalId: z.string().min(1).max(200),
  approved: z.boolean(),
  thinkingLevel: z.enum(["low", "medium", "high"]).optional(),
  autoStop: z.boolean().optional(),
});

/** POST — record a user decision on a strict-mode approval and stream the
 * resumed turn (same NDJSON event format as POST /api/code). */
export async function POST(req: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ApproveBody.safeParse(json);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid request.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const { workspaceId, approvalId, approved, thinkingLevel, autoStop } = parsed.data;
        for await (const event of streamApprovalTurn({
          workspaceId,
          approval: { approvalId, approved },
          thinkingLevel,
          autoStop,
          abortSignal: req.signal,
        })) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Coding stream error.";
        controller.enqueue(encoder.encode(`${JSON.stringify({ type: "error", message })}\n`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
