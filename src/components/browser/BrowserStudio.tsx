"use client";

import { useState } from "react";
import { SegmentedTabs } from "@/components/shared/kit";
import { StudioBanner, StudioHeader, StudioShell, type StudioTheme } from "@/components/studio/StudioShell";
import { cn } from "@/lib/cn";
import { BrowserAgentPane } from "./BrowserAgentPane";
import { BrowserToolbar, BrowserViewport, ManualInputBar } from "./BrowserViewport";
import { SessionBar } from "./SessionBar";
import { useBrowserStudio } from "./useBrowserStudio";

type Props = {
  /** Layout only: "os" keeps room for the floating nav. */
  theme: StudioTheme;
  active?: boolean;
  backHref?: string;
};

export default function BrowserStudio({ theme, active = true, backHref }: Props) {
  const { imgRef, messagesEndRef, ...s } = useBrowserStudio(active);
  const [mobilePane, setMobilePane] = useState<"agent" | "viewport">("agent");
  const { selected, status } = s;
  const working = s.busyAction || s.streaming;

  return (
    <StudioShell theme={theme}>
      <StudioHeader theme={theme} backHref={backHref} title="Agent Browser" subtitle={status && (status.model || "No model")}>
        {selected && (
          // The fieldset disables the tabs while a turn streams.
          <fieldset disabled={s.streaming} className="flex min-w-0 flex-wrap gap-2">
            <SegmentedTabs
              aria-label="Browser runtime mode"
              manual
              items={[
                { id: "host", label: "Host" },
                { id: "cloud", label: "Cloud" },
              ]}
              active={selected.runtimeMode}
              onSelect={(mode) => void s.patchSession({ runtimeMode: mode })}
            />
            <SegmentedTabs
              aria-label="Approval policy"
              manual
              items={[
                { id: "safe", label: "Safe" },
                { id: "auto", label: "Auto" },
                { id: "strict", label: "Strict" },
              ]}
              active={selected.approvalMode}
              onSelect={(tier) => void s.patchSession({ approvalMode: tier })}
            />
          </fieldset>
        )}
        <SegmentedTabs
          aria-label="Pane"
          className="lg:hidden"
          items={[
            { id: "agent", label: "Agent" },
            { id: "viewport", label: "Viewport" },
          ]}
          active={mobilePane}
          onSelect={setMobilePane}
        />
      </StudioHeader>

      {s.error && <StudioBanner message={s.error} onDismiss={() => s.setError(null)} />}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <section
          aria-label="Agent controls"
          className={cn(
            "min-h-0 w-full min-w-0 flex-col border-r lg:flex lg:w-[400px] lg:shrink-0",
            mobilePane === "agent" ? "flex" : "hidden",
          )}
        >
          <SessionBar
            sessions={s.sessions}
            selectedId={selected?.id ?? null}
            newName={s.newName}
            setNewName={s.setNewName}
            creating={s.creating}
            onCreate={() => void s.handleCreateSession()}
            onSelect={s.selectSession}
            onDelete={(id) => void s.handleDeleteSession(id)}
          />
          <BrowserAgentPane
            selected={selected}
            messages={s.messages}
            activityLog={s.activityLog}
            streaming={s.streaming}
            prompt={s.prompt}
            setPrompt={s.setPrompt}
            onSend={(e) => void s.handleSend(e)}
            onStop={s.stopStreaming}
            onResume={() => void s.streamTurn({ resumeHuman: true })}
            onDecide={(actionId, approved) => void s.streamTurn({ approvalDecision: { actionId, approved } })}
            endRef={messagesEndRef}
          />
        </section>

        <section
          aria-label="Live browser viewport"
          className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", mobilePane === "viewport" ? "flex" : "hidden")}
        >
          <BrowserToolbar
            url={s.urlInput}
            setUrl={s.setUrlInput}
            hasSession={selected !== null}
            busy={s.busyAction}
            streaming={s.streaming}
            runManual={s.runManual}
          />
          <BrowserViewport
            selected={selected}
            working={working}
            needsSetup={!!status && !status.cloudConfigured && !status.hostChromeDetected}
            imgRef={imgRef}
            onViewportClick={s.handleViewportClick}
          />
          {selected && <ManualInputBar text={s.typeInput} setText={s.setTypeInput} disabled={working} runManual={s.runManual} />}
        </section>
      </div>
    </StudioShell>
  );
}
