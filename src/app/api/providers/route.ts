import { requireSession, unauthorized, requireOwner, ownerOnly } from "@/lib/route-auth";
import { NextResponse, connection } from "next/server";
import { z } from "zod";
import {
  InvalidProviderError,
  ProviderInput,
  createProvider,
  deleteProvider,
  getActiveProvider,
  listProviders,
  setActiveProvider,
  toPublicProvider,
  updateProvider,
} from "@/lib/providers";

const Id = z.number().int().positive();

/** GET → { providers, activeId, active }. API keys are masked (write-only).
 * `active` is the resolved provider (legacy settings when id is null), so the
 * chat header can re-sync its model label and image button. */
export async function GET() {
  await connection();
  if (!(await requireSession())) return unauthorized();
  const [all, active] = await Promise.all([listProviders(), getActiveProvider()]);
  return NextResponse.json({
    providers: all.map((p) => toPublicProvider(p, active.id)),
    activeId: active.id,
    active: {
      id: active.id,
      name: active.name,
      model: active.model,
      visionCapable: active.visionCapable,
      toolCapable: active.toolCapable,
    },
  });
}

/** POST { name, kind, baseUrl, ... } → creates a profile. Omitted fields take
 * the column defaults (tools on, vision off, 8192 context). */
export async function POST(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = ProviderInput.partial()
    .required({ name: true, kind: true })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }
  let created;
  try {
    created = await createProvider(parsed.data);
  } catch (err) {
    if (err instanceof InvalidProviderError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
  const active = await getActiveProvider();
  return NextResponse.json({ provider: toPublicProvider(created, active.id) }, { status: 201 });
}

/** PATCH { id, ...fields } → partial update; a blank apiKey keeps the stored key. */
export async function PATCH(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = ProviderInput.partial()
    .extend({ id: Id })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body", issues: parsed.error.issues }, { status: 400 });
  }
  const { id, ...patch } = parsed.data;
  let updated;
  try {
    updated = await updateProvider(id, patch);
  } catch (err) {
    if (err instanceof InvalidProviderError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
  if (!updated) return NextResponse.json({ error: "provider not found" }, { status: 404 });
  const active = await getActiveProvider();
  return NextResponse.json({ provider: toPublicProvider(updated, active.id) });
}

/** PUT { activeId } → switches the active profile; returns it so the composer
 * can update its model label and image button without a reload. */
export async function PUT(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = z.object({ activeId: Id }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "activeId is required" }, { status: 400 });
  try {
    await setActiveProvider(parsed.data.activeId);
  } catch {
    return NextResponse.json({ error: "provider not found" }, { status: 404 });
  }
  const active = await getActiveProvider();
  return NextResponse.json({ provider: toPublicProvider(active as typeof active & { id: number }, active.id) });
}

/** DELETE { id } → removes a profile; deleting the active one falls back to
 * the first remaining profile (or the legacy settings). */
export async function DELETE(request: Request) {
  if (!(await requireSession())) return unauthorized();
  if (!(await requireOwner())) return ownerOnly();
  const parsed = z.object({ id: Id }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "id is required" }, { status: 400 });
  if (!(await deleteProvider(parsed.data.id))) {
    return NextResponse.json({ error: "provider not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
