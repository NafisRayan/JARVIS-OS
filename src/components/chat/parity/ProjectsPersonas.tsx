"use client";

import { useCallback, useEffect, useState } from "react";
import { api, rowCls, type Kit } from "./kit";
import { VOICE_OPTIONS } from "@/lib/voices";
import { useConfirm } from "./ui";
import { Button } from "@/components/ui/button";

type Project = { id: number; name: string; systemPrompt: string; providerId: number | null; personaId: number | null };
type Persona = {
  id: number;
  name: string;
  avatar: string;
  systemPrompt: string;
  ttsVoice: string;
  providerId: number | null;
  memoryScope: "shared" | "own";
};
type ProviderLite = { id: number; name: string };
type Doc = { id: number; name: string; projectId: number | null };

function useList<T>(url: string, key: string) {
  const [items, setItems] = useState<T[]>([]);
  const reload = useCallback(async () => {
    try {
      const data = await api<Record<string, T[]>>(url);
      setItems(data[key] ?? []);
    } catch {
      setItems([]);
    }
  }, [url, key]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount-time fetch / external sync
    void reload();
  }, [reload]);
  return [items, reload] as const;
}

/** Projects: own instructions, provider, persona and knowledge (Task 3.2). */
export function ProjectsSection({ kit }: { kit: Kit }) {
  const { Card, Field, TextInput, TextArea, Select, Hint, Status, Pill, List, SubLabel } = kit;
  const confirm = useConfirm();
  const [projects, reload] = useList<Project>("/api/projects", "projects");
  const [personas] = useList<Persona>("/api/personas", "personas");
  const [providers] = useList<ProviderLite>("/api/providers", "providers");
  const [docs, reloadDocs] = useList<Doc>("/api/documents", "documents");
  const [edit, setEdit] = useState<Partial<Project> | null>(null);
  const [note, setNote] = useState({ title: "", body: "" });
  const [preview, setPreview] = useState<{ name: string; text: string } | null>(null);
  const [status, setStatus] = useState("");

  async function save() {
    if (!edit?.name?.trim()) return setStatus("Name required");
    try {
      const body = {
        name: edit.name,
        systemPrompt: edit.systemPrompt ?? "",
        providerId: edit.providerId ?? null,
        personaId: edit.personaId ?? null,
      };
      await api("/api/projects", { method: edit.id ? "PATCH" : "POST", json: edit.id ? { id: edit.id, ...body } : body });
      setEdit(null);
      setStatus("Saved");
      await reload();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function remove(p: Project) {
    if (!(await confirm({ title: "Delete project?", body: `“${p.name}” will be deleted. Its documents move to global knowledge.`, confirmLabel: "Delete", danger: true }))) return;
    await api(`/api/projects?id=${p.id}`, { method: "DELETE" }).catch(() => {});
    await reload();
    await reloadDocs();
  }

  async function pasteNote() {
    if (!edit?.id || !note.body.trim()) return;
    const form = new FormData();
    const name = `${(note.title.trim() || "Note").replace(/[^\w\- ]/g, "")}.md`;
    form.append("file", new File([note.body], name, { type: "text/markdown" }));
    form.append("projectId", String(edit.id));
    const res = await fetch("/api/documents", { method: "POST", body: form });
    setStatus(res.ok ? `Saved “${name}” to ${edit.name}` : "Could not save note");
    setNote({ title: "", body: "" });
    await reloadDocs();
  }

  async function moveDoc(d: Doc, projectId: number | null) {
    await api(`/api/documents/${d.id}`, { method: "PATCH", json: { projectId } }).catch(() => {});
    await reloadDocs();
  }

  async function openPreview(d: Doc) {
    try {
      setPreview(await api<{ name: string; text: string }>(`/api/documents/${d.id}`));
    } catch {
      setStatus("Preview failed");
    }
  }

  const projectDocs = edit?.id ? docs.filter((d) => d.projectId === edit.id) : [];
  const globalDocs = docs.filter((d) => d.projectId === null);

  return (
    <Card title="Projects">
      <Hint>Each project has its own instructions, provider, persona and knowledge. Pick one from the chat header.</Hint>
      <List>
        {projects.length === 0 && <li className="px-4 py-3 text-sm opacity-60">No projects yet.</li>}
        {projects.map((p) => (
          <li key={p.id} className={rowCls}>
            <span className="min-w-0 truncate">{p.name}</span>
            <span className="flex gap-2">
              <Pill onClick={() => setEdit(p)}>Edit</Pill>
              <Pill onClick={() => void remove(p)}>Delete</Pill>
            </span>
          </li>
        ))}
      </List>
      {!edit && (
        <div className="mt-4">
          <Pill variant="primary" onClick={() => setEdit({ name: "", systemPrompt: "" })}>
            New project
          </Pill>
        </div>
      )}
      {edit && (
        <div className="mt-6">
          <Field label="NAME">
            <TextInput value={edit.name ?? ""} maxLength={128} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </Field>
          <Field label="INSTRUCTIONS">
            <TextArea
              rows={4}
              value={edit.systemPrompt ?? ""}
              placeholder="e.g. You are helping me plan the house renovation. Keep budgets in BDT."
              onChange={(e) => setEdit({ ...edit, systemPrompt: e.target.value })}
            />
          </Field>
          <Field label="PROVIDER">
            <Select
              value={edit.providerId ?? ""}
              onChange={(e) => setEdit({ ...edit, providerId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Active provider</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="PERSONA">
            <Select
              value={edit.personaId ?? ""}
              onChange={(e) => setEdit({ ...edit, personaId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">JARVIS</option>
              {personas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="mt-4 flex gap-2">
            <Pill variant="primary" onClick={() => void save()}>
              Save
            </Pill>
            <Pill onClick={() => setEdit(null)}>Cancel</Pill>
          </div>
          {edit.id && (
            <>
              <SubLabel>PROJECT KNOWLEDGE</SubLabel>
              <List>
                {projectDocs.length === 0 && <li className="px-4 py-3 text-sm opacity-60">No documents in this project.</li>}
                {projectDocs.map((d) => (
                  <li key={d.id} className={rowCls}>
                    <Button variant="bare" size="none" type="button" className="min-w-0 truncate text-left underline-offset-2 hover:underline" onClick={() => void openPreview(d)}>
                      {d.name}
                    </Button>
                    <Pill onClick={() => void moveDoc(d, null)}>Make global</Pill>
                  </li>
                ))}
                {globalDocs.slice(0, 50).map((d) => (
                  <li key={`g${d.id}`} className={rowCls}>
                    <span className="min-w-0 truncate opacity-60">{d.name} (global)</span>
                    <Pill onClick={() => void moveDoc(d, edit.id ?? null)}>Add</Pill>
                  </li>
                ))}
              </List>
              <SubLabel>PASTE A NOTE INTO THIS PROJECT</SubLabel>
              <TextInput placeholder="Title" value={note.title} onChange={(e) => setNote({ ...note, title: e.target.value })} />
              <TextArea
                rows={4}
                className="mt-2"
                placeholder="Paste text…"
                value={note.body}
                onChange={(e) => setNote({ ...note, body: e.target.value })}
              />
              <div className="mt-2">
                <Pill onClick={() => void pasteNote()} disabled={!note.body.trim()}>
                  Save note
                </Pill>
              </div>
            </>
          )}
        </div>
      )}
      {preview && (
        <div className="mt-6 rounded-xl border border-white/15 p-4">
          <div className="mb-2 flex items-center justify-between">
            <strong className="truncate">{preview.name}</strong>
            <Pill onClick={() => setPreview(null)}>Close</Pill>
          </div>
          <pre className="max-h-80 overflow-auto text-xs whitespace-pre-wrap opacity-80">{preview.text}</pre>
        </div>
      )}
      <Status>{status}</Status>
    </Card>
  );
}

/** Personas: own prompt, voice, provider and optionally isolated memory (Task 3.3). */
export function PersonasSection({ kit }: { kit: Kit }) {
  const { Card, Field, TextInput, TextArea, Select, Hint, Status, Pill, List, Check } = kit;
  const confirm = useConfirm();
  const [personas, reload] = useList<Persona>("/api/personas", "personas");
  const [providers] = useList<ProviderLite>("/api/providers", "providers");
  const [edit, setEdit] = useState<Partial<Persona> | null>(null);
  const [status, setStatus] = useState("");

  async function save() {
    if (!edit?.name?.trim()) return setStatus("Name required");
    const body = {
      name: edit.name,
      avatar: edit.avatar ?? "",
      systemPrompt: edit.systemPrompt ?? "",
      ttsVoice: edit.ttsVoice ?? "",
      providerId: edit.providerId ?? null,
      memoryScope: edit.memoryScope ?? "shared",
    };
    try {
      await api("/api/personas", { method: edit.id ? "PATCH" : "POST", json: edit.id ? { id: edit.id, ...body } : body });
      setEdit(null);
      setStatus("Saved");
      await reload();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Save failed");
    }
  }

  async function remove(p: Persona) {
    if (!(await confirm({ title: "Delete persona?", body: `“${p.name}” will be deleted. Chats fall back to JARVIS.`, confirmLabel: "Delete", danger: true }))) return;
    await api(`/api/personas?id=${p.id}`, { method: "DELETE" }).catch(() => {});
    await reload();
  }

  return (
    <Card title="Personas">
      <Hint>JARVIS is the built-in default. Custom personas can speak with their own voice and keep their own memories.</Hint>
      <List>
        <li className={rowCls}>
          <span>🤵 JARVIS (default)</span>
        </li>
        {personas.map((p) => (
          <li key={p.id} className={rowCls}>
            <span className="min-w-0 truncate">
              {p.avatar || "◆"} {p.name}
              {p.memoryScope === "own" ? " · own memory" : ""}
            </span>
            <span className="flex gap-2">
              <Pill onClick={() => setEdit(p)}>Edit</Pill>
              <Pill onClick={() => void remove(p)}>Delete</Pill>
            </span>
          </li>
        ))}
      </List>
      {!edit && (
        <div className="mt-4">
          <Pill variant="primary" onClick={() => setEdit({ name: "", memoryScope: "shared" })}>
            New persona
          </Pill>
        </div>
      )}
      {edit && (
        <div className="mt-6">
          <Field label="NAME">
            <TextInput value={edit.name ?? ""} maxLength={64} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          </Field>
          <Field label="AVATAR (EMOJI)">
            <TextInput value={edit.avatar ?? ""} maxLength={4} onChange={(e) => setEdit({ ...edit, avatar: e.target.value })} />
          </Field>
          <Field label="PERSONALITY & INSTRUCTIONS">
            <TextArea rows={4} value={edit.systemPrompt ?? ""} onChange={(e) => setEdit({ ...edit, systemPrompt: e.target.value })} />
          </Field>
          <Field label="VOICE">
            <Select value={edit.ttsVoice ?? ""} onChange={(e) => setEdit({ ...edit, ttsVoice: e.target.value })}>
              <option value="">Default voice</option>
              {VOICE_OPTIONS.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.name} — {v.desc}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="PROVIDER">
            <Select
              value={edit.providerId ?? ""}
              onChange={(e) => setEdit({ ...edit, providerId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Active provider</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <div className="mt-4">
            <Check
              label="Own memory (isolated from JARVIS)"
              checked={edit.memoryScope === "own"}
              onChange={(e) => setEdit({ ...edit, memoryScope: e.target.checked ? "own" : "shared" })}
            />
          </div>
          <div className="mt-4 flex gap-2">
            <Pill variant="primary" onClick={() => void save()}>
              Save
            </Pill>
            <Pill onClick={() => setEdit(null)}>Cancel</Pill>
          </div>
        </div>
      )}
      <Status>{status}</Status>
    </Card>
  );
}
