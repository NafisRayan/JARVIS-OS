import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import { getActiveProvider, isProviderConfigured } from "@/lib/providers";
import { getBrowserRuntimeStatus } from "@/lib/browser-runtime";
import { listBrowserSessions, streamBrowserTurn } from "@/lib/browser-agent";
import { publicErrorMessage } from "@/lib/route-errors";

export const maxDuration = 300;

const RunBrowserBody = z.object({
  sessionId: z.number().int().positive(),
  prompt: z.string().trim().min(1).max(16_000).optional(),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
  maxSteps: z.number().int().min(2).max(30).optional(),
  approvalDecision: z
    .object({
      actionId: z.string().min(1).max(200),
      approved: z.boolean(),
    })
    .optional(),
  resumeHuman: z.boolean().optional(),
});

export async function GET() {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const [provider, sessions] = await Promise.all([
    getActiveProvider(),
    listBrowserSessions().catch(() => []),
  ]);

  const runtime = getBrowserRuntimeStatus();
  return Response.json({
    ...runtime,
    providerConfigured: isProviderConfigured(provider),
    providerName: provider.name,
    model: provider.model,
    sessionCount: sessions.length,
  });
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

  const parsed = RunBrowserBody.safeParse(json);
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
        for await (const event of streamBrowserTurn({
          ...parsed.data,
          abortSignal: req.signal,
        })) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        }
      } catch (err) {
        console.error(err);
        const message = publicErrorMessage(err, "Browser stream error.");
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
