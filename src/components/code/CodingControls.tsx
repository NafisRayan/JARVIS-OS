"use client";

import { Camera } from "lucide-react";
import { SegmentedTabs, Tip } from "@/components/shared/kit";
import { Option, SelectMenu } from "@/components/shared/select-menu";
import { Button } from "@/components/ui/button";
import type { CodingApprovalMode, CodingThinkingLevel } from "@/lib/coding-agent";
import type { RuntimeMode } from "./types";

/** Header controls: where the agent runs, how much it may do, how hard it thinks. */
export function CodingControls({
  hasWorkspace,
  streaming,
  runtimeMode,
  onRuntimeMode,
  approvalMode,
  onApprovalMode,
  thinkingLevel,
  onThinkingLevel,
  onSnapshot,
}: {
  hasWorkspace: boolean;
  streaming: boolean;
  runtimeMode: RuntimeMode;
  onRuntimeMode: (mode: RuntimeMode) => void;
  approvalMode: CodingApprovalMode;
  onApprovalMode: (mode: CodingApprovalMode) => void;
  thinkingLevel: CodingThinkingLevel;
  onThinkingLevel: (level: CodingThinkingLevel) => void;
  onSnapshot: () => void;
}) {
  return (
    <>
      {hasWorkspace && (
        <Tip label="Sandbox: agent runs in an isolated Vercel Sandbox VM · Host: agent runs directly on this machine (PC, VPS, or phone hosting the app)">
          {/* The fieldset disables the tabs while a turn streams. */}
          <fieldset disabled={streaming} className="min-w-0">
            <SegmentedTabs
              aria-label="Runtime"
              manual
              items={[
                { id: "sandbox", label: "Sandbox" },
                { id: "host", label: "Host" },
              ]}
              active={runtimeMode}
              onSelect={onRuntimeMode}
            />
          </fieldset>
        </Tip>
      )}
      <Tip label="Safe: auto-approves edits & routine commands, denies destructive commands · Auto: allow all · Strict: approve edits & bash">
        <div className="min-w-0">
          <SelectMenu aria-label="Approval mode" value={approvalMode} onChange={(v) => onApprovalMode(v as CodingApprovalMode)}>
            <Option value="safe">Safe (deny destructive)</Option>
            <Option value="auto">Auto</Option>
            <Option value="strict">Strict (ask edits/bash)</Option>
          </SelectMenu>
        </div>
      </Tip>
      <Tip label="Thinking effort">
        <div className="min-w-0">
          <SelectMenu aria-label="Thinking effort" value={thinkingLevel} onChange={(v) => onThinkingLevel(v as CodingThinkingLevel)}>
            <Option value="low">Low</Option>
            <Option value="medium">Medium</Option>
            <Option value="high">High</Option>
          </SelectMenu>
        </div>
      </Tip>
      {hasWorkspace && runtimeMode === "sandbox" && (
        <Tip label="Stop & snapshot sandbox">
          <Button variant="secondary" aria-label="Stop & snapshot sandbox" onClick={onSnapshot}>
            <Camera aria-hidden /> Snapshot
          </Button>
        </Tip>
      )}
    </>
  );
}
