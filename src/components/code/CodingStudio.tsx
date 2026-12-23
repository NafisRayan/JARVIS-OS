"use client";

import { useState } from "react";
import { Code2, ExternalLink, FolderOpen, GitCompare, Menu, Terminal } from "lucide-react";
import { IconButton, SegmentedTabs } from "@/components/shared/kit";
import { StudioBanner, StudioHeader, StudioShell, type StudioTheme } from "@/components/studio/StudioShell";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useCloseOnLeave, useCloseWhenDocked } from "@/hooks/useCloseOnLeave";
import { cn } from "@/lib/cn";
import { AgentPane } from "./AgentPane";
import { CodingControls } from "./CodingControls";
import { DiffPane, FilesPane, PreviewPane, TerminalPane } from "./InspectorPanes";
import type { InspectorTab, MobilePane } from "./types";
import { useCodingStudio } from "./useCodingStudio";
import { WorkspaceList, WorkspaceStatusBadge } from "./WorkspaceList";

const INSPECTOR_TABS = [
  { id: "terminal", label: "Terminal", icon: Terminal },
  { id: "files", label: "Files", icon: FolderOpen },
  { id: "diff", label: "Diff", icon: GitCompare },
  { id: "preview", label: "Preview", icon: ExternalLink },
] as const;
const MOBILE_TABS = [{ id: "chat", label: "Agent", icon: Code2 }, ...INSPECTOR_TABS] as const;

export default function CodingStudio({
  theme = "os",
  active = true,
  backHref,
}: {
  /** Layout only: "os" keeps room for the floating nav. */
  theme?: StudioTheme;
  active?: boolean;
  backHref?: string;
}) {
  const { chatEndRef, ...s } = useCodingStudio(active);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("terminal");
  const [mobilePane, setMobilePane] = useState<MobilePane>("chat");
  const noWorkspace = !s.selectedId;
  const pane = mobilePane === "chat" ? inspectorTab : mobilePane;

  const workspaceList = (
    <WorkspaceList
      workspaces={s.workspaces}
      selectedId={s.selectedId}
      loading={s.loadingWorkspaces}
      status={s.status}
      creating={s.creating}
      setCreating={s.setCreating}
      draft={s.draft}
      setDraft={s.setDraft}
      onCreate={s.handleCreateWorkspace}
      onSelect={(id) => {
        s.selectWorkspace(id);
        s.setDrawerOpen(false);
      }}
      onDelete={s.handleDeleteWorkspace}
    />
  );

  const closeDrawer = () => s.setDrawerOpen(false);
  useCloseOnLeave(s.drawerOpen, closeDrawer);
  useCloseWhenDocked(s.drawerOpen, closeDrawer);

  return (
    <StudioShell theme={theme}>
      <StudioHeader
        theme={theme}
        backHref={backHref}
        leading={
          <IconButton label="Open workspaces" variant="outline" className="lg:hidden" onClick={() => s.setDrawerOpen(true)}>
            <Menu aria-hidden />
          </IconButton>
        }
        title={s.selectedWorkspace ? s.selectedWorkspace.name : "JARVIS Code Studio"}
        badge={s.selectedWorkspace && <WorkspaceStatusBadge status={s.selectedWorkspace.status} />}
        subtitle={`Pi Coding Agent · ${s.runtimeMode === "host" ? "Host machine" : "Vercel Sandbox"}`}
      >
        <CodingControls
          hasWorkspace={s.selectedWorkspace !== null}
          streaming={s.streaming}
          runtimeMode={s.runtimeMode}
          onRuntimeMode={(mode) => void s.setWorkspaceRuntimeMode(mode)}
          approvalMode={s.approvalMode}
          onApprovalMode={s.setApprovalMode}
          thinkingLevel={s.thinkingLevel}
          onThinkingLevel={s.setThinkingLevel}
          onSnapshot={s.handleStopSandbox}
        />
      </StudioHeader>

      {s.error ? (
        <StudioBanner message={s.error} onDismiss={() => s.setError(null)} />
      ) : (
        s.status && !s.status.sandboxConfigured && <StudioBanner message={s.status.sandboxMessage ?? "Sandbox is not configured."} />
      )}

      {/* Mobile pane switcher (< lg) */}
      <div className="shrink-0 border-b p-2 lg:hidden">
        <SegmentedTabs
          aria-label="Pane"
          items={MOBILE_TABS}
          active={mobilePane}
          onSelect={(id) => {
            setMobilePane(id);
            if (id !== "chat") setInspectorTab(id);
          }}
        />
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside aria-label="Workspaces" className="hidden w-64 shrink-0 border-r lg:block">
          {workspaceList}
        </aside>

        <Sheet open={s.drawerOpen} onOpenChange={s.setDrawerOpen}>
          <SheetContent side="left" aria-describedby={undefined} className="pt-[env(safe-area-inset-top)]">
            <SheetHeader>
              <SheetTitle>Workspaces</SheetTitle>
            </SheetHeader>
            <div className="min-h-0 flex-1">{workspaceList}</div>
          </SheetContent>
        </Sheet>

        <section
          aria-label="Agent chat"
          className={cn("flex min-h-0 min-w-0 flex-1 flex-col", mobilePane !== "chat" && "hidden lg:flex")}
        >
          <AgentPane
            messages={s.messages}
            streaming={s.streaming}
            liveStatus={s.liveStatus}
            liveReasoning={s.liveReasoning}
            liveEvents={s.liveEvents}
            pendingApprovals={s.pendingApprovals}
            onRespond={(id, approved) => void s.respondToApproval(id, approved)}
            prompt={s.prompt}
            setPrompt={s.setPrompt}
            onSend={(override) => void s.handleSendPrompt(override)}
            onStop={s.stopStreaming}
            endRef={chatEndRef}
          />
        </section>

        <section
          aria-label="Inspector"
          className={cn(
            "min-h-0 min-w-0 flex-col border-l lg:w-[44%] xl:w-[46%]",
            mobilePane === "chat" ? "hidden lg:flex" : "flex flex-1 lg:flex-none",
          )}
        >
          <div className="hidden shrink-0 border-b p-2 lg:block">
            <SegmentedTabs aria-label="Inspector pane" items={INSPECTOR_TABS} active={inspectorTab} onSelect={setInspectorTab} />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {pane === "terminal" && (
              <TerminalPane
                logs={s.terminalLogs}
                command={s.cmdInput}
                setCommand={s.setCmdInput}
                running={s.runningCmd}
                disabled={noWorkspace}
                onRun={s.handleRunCommand}
              />
            )}
            {pane === "files" && (
              <FilesPane
                files={s.files}
                selectedFile={s.selectedFile}
                loading={s.loadingFiles}
                disabled={noWorkspace}
                onRefresh={s.handleRefreshFiles}
                onOpen={s.handleReadFile}
              />
            )}
            {pane === "diff" && (
              <DiffPane data={s.diffData} loading={s.loadingDiff} disabled={noWorkspace} onRefresh={s.handleRefreshDiff} />
            )}
            {pane === "preview" && (
              <PreviewPane
                port={s.previewPortInput}
                setPort={s.setPreviewPortInput}
                url={s.previewUrl}
                disabled={noWorkspace}
                onResolve={s.handleRefreshPreview}
              />
            )}
          </div>
        </section>
      </div>
    </StudioShell>
  );
}
