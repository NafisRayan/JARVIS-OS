import { z } from "zod";
import { ownerOnly, requireOwner, requireSession, unauthorized } from "@/lib/route-auth";
import { getActiveProvider, isProviderConfigured } from "@/lib/providers";
import {
  isSandboxConfigured,
  listWorkspaces,
  SANDBOX_NOT_CONFIGURED,
  streamCodingTurn,
} from "@/lib/coding-agent";

export const maxDuration = 300;

const RunBody = z.object({
  workspaceId: z.number().int().positive(),
  prompt: z.string().trim().min(1).max(32_000),
  approvalMode: z.enum(["safe", "auto", "strict"]).optional(),
  thinkingLevel: z.enum(["low", "medium", "high"]).optional(),
  autoStop: z.boolean().optional(),
});

export async function GET(req?: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();

  const [provider, workspaces] = await Promise.all([
    getActiveProvider(),
    listWorkspaces().catch(() => []),
  ]);

  const sandboxConfigured = isSandboxConfigured(process.env, req?.headers);
  const providerConfigured = isProviderConfigured(provider);

  return Response.json({
    sandboxConfigured,
    sandboxMessage: sandboxConfigured ? null : SANDBOX_NOT_CONFIGURED,
    providerConfigured,
    providerName: provider.name,
    model: provider.model,
    workspaceCount: workspaces.length,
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

  const parsed = RunBody.safeParse(json);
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
        for await (const event of streamCodingTurn({
          ...parsed.data,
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
