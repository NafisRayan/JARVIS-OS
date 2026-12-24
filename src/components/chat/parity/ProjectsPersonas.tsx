"use client";

import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/shared/confirm";
import { CheckField, Field, List, ListRow, SectionCard, Status, SubHeading } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { VOICE_OPTIONS } from "@/lib/voices";
import { api } from "./kit";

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

/** Provider a project or persona answers with; null follows the active one. */
function ProviderField({ value, providers, onChange }: { value: number | null | undefined; providers: ProviderLite[]; onChange: (id: number | null) => void }) {
  return (
    <Field label="Provider">
      {(id) => (
        <SelectMenu id={id} className="w-full" value={String(value ?? "")} onChange={(v) => onChange(v ? Number(v) : null)}>
          {/* One flat array: SelectMenu does not look inside nested ones. */}
          {[{ id: "", name: "Active provider" }, ...providers].map((p) => (
            <Option key={p.id} value={String(p.id)}>
              {p.name}
            </Option>
          ))}
        </SelectMenu>
      )}
    </Field>
  );
}

function RowActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <Button variant="secondary" size="sm" aria-label={`Edit ${name}`} onClick={onEdit}>
        Edit
      </Button>
      <Button variant="ghost" size="sm" aria-label={`Delete ${name}`} onClick={onDelete}>
        Delete
      </Button>
    </>
  );
}

function SaveCancel({ onSave, onCancel }: { onSave: () => void; onCancel: () => void }) {
  return (
    <div className="flex gap-2">
      <Button onClick={onSave}>Save</Button>
      <Button variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** Projects: own instructions, provider, persona and knowledge (Task 3.2). */
export function ProjectsSection() {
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
    <SectionCard
      title="Projects"
      description="Each project has its own instructions, provider, persona and knowledge. Pick one from the chat header."
    >
      <List>
        {projects.length === 0 && <ListRow className="text-muted-foreground">No projects yet.</ListRow>}
        {projects.map((p) => (
          <ListRow key={p.id}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <RowActions name={p.name} onEdit={() => setEdit(p)} onDelete={() => void remove(p)} />
          </ListRow>
        ))}
      </List>
      {!edit && (
        <Button className="self-start" onClick={() => setEdit({ name: "", systemPrompt: "" })}>
          New project
        </Button>
      )}
      {edit && (
        <>
          <Field label="Name">
            {(id) => <Input id={id} value={edit.name ?? ""} maxLength={128} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}
          </Field>
          <Field label="Instructions">
            {(id) => (
              <Textarea
                id={id}
                rows={4}
                value={edit.systemPrompt ?? ""}
                placeholder="e.g. You are helping me plan the house renovation. Keep budgets in BDT."
                onChange={(e) => setEdit({ ...edit, systemPrompt: e.target.value })}
              />
            )}
          </Field>
          <ProviderField value={edit.providerId} providers={providers} onChange={(providerId) => setEdit({ ...edit, providerId })} />
          <Field label="Persona">
            {(id) => (
              <SelectMenu
                id={id}
                className="w-full"
                value={String(edit.personaId ?? "")}
                onChange={(v) => setEdit({ ...edit, personaId: v ? Number(v) : null })}
              >
                {[{ id: "", name: "JARVIS" }, ...personas].map((p) => (
                  <Option key={p.id} value={String(p.id)}>
                    {p.name}
                  </Option>
                ))}
              </SelectMenu>
            )}
          </Field>
          <SaveCancel onSave={() => void save()} onCancel={() => setEdit(null)} />
          {edit.id && (
            <>
              <SubHeading>Project knowledge</SubHeading>
              <List>
                {projectDocs.length === 0 && <ListRow className="text-muted-foreground">No documents in this project.</ListRow>}
                {projectDocs.map((d) => (
                  <ListRow key={d.id}>
                    <Button variant="link" size="sm" className="min-w-0 flex-1 justify-start" onClick={() => void openPreview(d)}>
                      <span className="truncate">{d.name}</span>
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => void moveDoc(d, null)}>
                      Make global
                    </Button>
                  </ListRow>
                ))}
                {globalDocs.slice(0, 50).map((d) => (
                  <ListRow key={`g${d.id}`}>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{d.name} (global)</span>
                    <Button variant="secondary" size="sm" onClick={() => void moveDoc(d, edit.id ?? null)}>
                      Add
                    </Button>
                  </ListRow>
                ))}
              </List>
              <SubHeading>Paste a note into this project</SubHeading>
              <Input aria-label="Note title" placeholder="Title" value={note.title} onChange={(e) => setNote({ ...note, title: e.target.value })} />
              <Textarea
                aria-label="Note text"
                rows={4}
                placeholder="Paste text…"
                value={note.body}
                onChange={(e) => setNote({ ...note, body: e.target.value })}
              />
              <Button variant="secondary" className="self-start" onClick={() => void pasteNote()} disabled={!note.body.trim()}>
                Save note
              </Button>
            </>
          )}
        </>
      )}
      {preview && (
        <div className="grid min-w-0 gap-2 rounded-md bg-control p-4">
          <div className="flex items-center justify-between gap-2">
            <SubHeading className="truncate">{preview.name}</SubHeading>
            <Button variant="secondary" size="sm" onClick={() => setPreview(null)}>
              Close
            </Button>
          </div>
          <pre className="max-h-80 overflow-auto font-mono text-xs break-words whitespace-pre-wrap text-muted-foreground">{preview.text}</pre>
        </div>
      )}
      <Status>{status}</Status>
    </SectionCard>
  );
}

/** Personas: own prompt, voice, provider and optionally isolated memory (Task 3.3). */
export function PersonasSection() {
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
    <SectionCard
      title="Personas"
      description="JARVIS is the built-in default. Custom personas can speak with their own voice and keep their own memories."
    >
      <List>
        <ListRow>🤵 JARVIS (default)</ListRow>
        {personas.map((p) => (
          <ListRow key={p.id}>
            <span className="min-w-0 flex-1 truncate">
              {p.avatar || "◆"} {p.name}
              {p.memoryScope === "own" ? " · own memory" : ""}
            </span>
            <RowActions name={p.name} onEdit={() => setEdit(p)} onDelete={() => void remove(p)} />
          </ListRow>
        ))}
      </List>
      {!edit && (
        <Button className="self-start" onClick={() => setEdit({ name: "", memoryScope: "shared" })}>
          New persona
        </Button>
      )}
      {edit && (
        <>
          <Field label="Name">
            {(id) => <Input id={id} value={edit.name ?? ""} maxLength={64} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}
          </Field>
          <Field label="Avatar (emoji)">
            {(id) => <Input id={id} value={edit.avatar ?? ""} maxLength={4} onChange={(e) => setEdit({ ...edit, avatar: e.target.value })} />}
          </Field>
          <Field label="Personality and instructions">
            {(id) => (
              <Textarea id={id} rows={4} value={edit.systemPrompt ?? ""} onChange={(e) => setEdit({ ...edit, systemPrompt: e.target.value })} />
            )}
          </Field>
          <Field label="Voice">
            {(id) => (
              <SelectMenu id={id} className="w-full" value={edit.ttsVoice ?? ""} onChange={(ttsVoice) => setEdit({ ...edit, ttsVoice })}>
                {[{ value: "", label: "Default voice" }, ...VOICE_OPTIONS.map((v) => ({ value: v.value, label: `${v.name} — ${v.desc}` }))].map((v) => (
                  <Option key={v.value} value={v.value}>
                    {v.label}
                  </Option>
                ))}
              </SelectMenu>
            )}
          </Field>
          <ProviderField value={edit.providerId} providers={providers} onChange={(providerId) => setEdit({ ...edit, providerId })} />
          <CheckField
            label="Own memory (isolated from JARVIS)"
            checked={edit.memoryScope === "own"}
            onCheckedChange={(own) => setEdit({ ...edit, memoryScope: own ? "own" : "shared" })}
          />
          <SaveCancel onSave={() => void save()} onCancel={() => setEdit(null)} />
        </>
      )}
      <Status>{status}</Status>
    </SectionCard>
  );
}
