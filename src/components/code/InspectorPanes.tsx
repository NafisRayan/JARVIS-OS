"use client";

import { useState, type FormEvent } from "react";
import { Check, Copy, ExternalLink, FileCode2, Play, RefreshCw } from "lucide-react";
import { Hint, SubHeading } from "@/components/shared/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import type { TerminalEntry } from "./types";

export function TerminalPane({
  logs,
  command,
  setCommand,
  running,
  disabled,
  onRun,
}: {
  logs: TerminalEntry[];
  command: string;
  setCommand: (value: string) => void;
  running: boolean;
  disabled: boolean;
  onRun: (e: FormEvent) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-3 overflow-y-auto p-[15px]">
        {logs.length === 0 ? (
          <Hint>Terminal output from Pi&apos;s bash tool and your manual commands appears here.</Hint>
        ) : (
          logs.map((entry) => (
            <div key={entry.id} className="grid min-w-0 grid-cols-1 gap-2 rounded-md bg-control p-[15px] font-mono text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">$ {entry.command}</span>
                {entry.exitCode !== undefined && (
                  <Badge variant={entry.isError ? "destructive" : "secondary"}>exit {entry.exitCode}</Badge>
                )}
              </div>
              <pre className="max-h-64 overflow-auto break-words whitespace-pre-wrap">{entry.output}</pre>
            </div>
          ))
        )}
      </div>
      <form onSubmit={onRun} className="flex shrink-0 items-center gap-2 border-t border-hairline-soft p-[15px]">
        <span aria-hidden className="font-mono text-sm text-muted-foreground">
          $
        </span>
        <Input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          disabled={disabled || running}
          aria-label="Sandbox command"
          placeholder="Run command in sandbox (e.g. npm test)..."
          className="flex-1 font-mono"
        />
        <Button type="submit" disabled={disabled || running || !command.trim()}>
          {running ? <Spinner /> : <Play aria-hidden />} Run
        </Button>
      </form>
    </div>
  );
}

function PaneToolbar({ title, loading, disabled, onRefresh }: { title: string; loading: boolean; disabled: boolean; onRefresh: () => void }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-hairline-soft px-3 py-2">
      <SubHeading>{title}</SubHeading>
      <Button variant="secondary" size="sm" onClick={onRefresh} disabled={disabled || loading}>
        {loading ? <Spinner /> : <RefreshCw aria-hidden />} Refresh
      </Button>
    </div>
  );
}

export function FilesPane({
  files,
  selectedFile,
  loading,
  disabled,
  onRefresh,
  onOpen,
}: {
  files: string[];
  selectedFile: { path: string; content: string } | null;
  loading: boolean;
  disabled: boolean;
  onRefresh: () => void;
  onOpen: (path: string) => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneToolbar title="Sandbox files" loading={loading} disabled={disabled} onRefresh={onRefresh} />
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-2 md:grid-cols-[200px_1fr] md:grid-rows-1">
        <div className="overflow-y-auto border-b border-hairline-soft p-2 md:border-r md:border-b-0">
          {files.length === 0 ? (
            <Hint className="p-2">Click Refresh to load files from the sandbox.</Hint>
          ) : (
            <ul>
              {files.map((f) => (
                <li key={f}>
                  <Button
                    size="sm"
                    variant={selectedFile?.path === f ? "secondary" : "ghost"}
                    aria-current={selectedFile?.path === f ? "true" : undefined}
                    onClick={() => onOpen(f)}
                    className="w-full justify-start"
                  >
                    <FileCode2 aria-hidden />
                    <span className="truncate font-mono text-xs">{f}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="min-w-0 overflow-auto p-[15px]">
          {selectedFile ? (
            <div className="grid grid-cols-1 gap-2 font-mono text-xs">
              <div className="break-all text-muted-foreground">{selectedFile.path}</div>
              <pre className="break-words whitespace-pre-wrap">{selectedFile.content}</pre>
            </div>
          ) : (
            <Hint>Select a file to inspect its contents.</Hint>
          )}
        </div>
      </div>
    </div>
  );
}

function DiffLines({ diff }: { diff: string }) {
  return (
    <div className="font-mono text-xs">
      {diff.split("\n").map((line, i) => (
        <div
          key={i}
          className={cn(
            "px-1.5 py-0.5 break-all whitespace-pre-wrap",
            line.startsWith("+") && !line.startsWith("+++") && "bg-success/15 text-success",
            line.startsWith("-") && !line.startsWith("---") && "bg-destructive/15 text-destructive",
            line.startsWith("@@") && "text-muted-foreground",
          )}
        >
          {line || " "}
        </div>
      ))}
    </div>
  );
}

export function DiffPane({
  data,
  loading,
  disabled,
  onRefresh,
}: {
  data: { status: string; diff: string } | null;
  loading: boolean;
  disabled: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneToolbar title="Git changes & diff" loading={loading} disabled={disabled} onRefresh={onRefresh} />
      <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-3 overflow-auto p-[15px]">
        {!data ? (
          <Hint>Click Refresh to inspect git status and modified file diffs.</Hint>
        ) : (
          <>
            {data.status && (
              <pre className="rounded-md bg-control p-[15px] font-mono text-xs break-words whitespace-pre-wrap">{data.status}</pre>
            )}
            {data.diff ? <DiffLines diff={data.diff} /> : <Hint>No uncommitted diff output.</Hint>}
          </>
        )}
      </div>
    </div>
  );
}

export function PreviewPane({
  port,
  setPort,
  url,
  disabled,
  onResolve,
}: {
  port: string;
  setPort: (value: string) => void;
  url: string | null;
  disabled: boolean;
  onResolve: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-hairline-soft p-[15px]">
        <Label htmlFor="preview-port">Port</Label>
        <Input
          id="preview-port"
          type="number"
          value={port}
          onChange={(e) => setPort(e.target.value)}
          min={1024}
          max={65535}
          className="w-24"
        />
        <Button onClick={onResolve} disabled={disabled}>
          Resolve URL
        </Button>
        {url && (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(url);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy URL"}
            </Button>
            <Button asChild variant="secondary">
              <a href={url} target="_blank" rel="noopener noreferrer">
                Open <ExternalLink aria-hidden />
              </a>
            </Button>
          </>
        )}
      </div>
      <div className="flex min-h-0 flex-1">
        {url ? (
          <iframe
            src={url}
            title="Sandbox Live Preview"
            className="h-full w-full border-0"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        ) : (
          <Empty>
            <EmptyDescription className="max-w-sm">
              Start a dev server in the sandbox (for example on port 3000 or 5173), then click Resolve URL to preview it here.
            </EmptyDescription>
          </Empty>
        )}
      </div>
    </div>
  );
}
