"use client";

import { ChevronDown, Mic, MicOff, Sparkle, Volume2, VolumeX, X } from "lucide-react";
import { Hint, IconButton, RadioField } from "@/components/shared/kit";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/radio-group";
import { VOICE_OPTIONS } from "@/lib/voices";
import { cn } from "@/lib/cn";

export type VoiceStage = "onboarding" | "picker" | "session";

const INTRO = [
  ["Just start talking", "Speak naturally — JARVIS listens and answers out loud."],
  ["Hands-free", "The conversation keeps going until you end it."],
  ["Pick a voice", "Ryan, Sonia, Guy, Aria and more — change it any time."],
] as const;

type Props = {
  stage: VoiceStage;
  setStage: (s: VoiceStage) => void;
  voice: string;
  setVoice: (v: string) => void;
  /** Saves the picked voice and starts the session. */
  onBegin: () => void;
  onEnd: () => void;
  listening: boolean;
  speaking: boolean;
  muted: boolean;
  onToggleSound: () => void;
  micPaused: boolean;
  onToggleMic: () => void;
  /** Speech or chat error, shown instead of the live status. */
  error: string;
  phase: string;
  interim: string;
};

/** Full-screen voice mode: onboarding, voice picker, then the live session. */
export function VoiceOverlay(props: Props) {
  if (props.stage === "onboarding") return <Onboarding setStage={props.setStage} />;
  if (props.stage === "picker") return <Picker {...props} />;
  return <Session {...props} />;
}

const screen = "fixed inset-0 z-50 flex flex-col items-center overflow-y-auto bg-background px-6 py-10";

function Orb({ live, label, className }: { live: boolean; label: string; className?: string }) {
  return (
    <div className={cn("relative shrink-0", className)}>
      <div className="orb-halo" />
      <div className={cn("orb absolute inset-[9%] rounded-full", live ? "orb-live" : "orb-idle")} role="img" aria-label={label} />
    </div>
  );
}

function Onboarding({ setStage }: Pick<Props, "setStage">) {
  return (
    <div className={screen}>
      <h2 className="text-2xl font-semibold tracking-tight">Chat with voice</h2>
      <ul className="grid w-full max-w-sm gap-6 py-10">
        {INTRO.map(([title, desc]) => (
          <li key={title} className="grid gap-1">
            <p className="font-medium">{title}</p>
            <Hint>{desc}</Hint>
          </li>
        ))}
      </ul>
      <div className="mt-auto grid w-full max-w-sm gap-2">
        <Button size="lg" onClick={() => setStage("picker")}>
          Choose a voice
        </Button>
        <Button variant="outline" size="lg" onClick={() => setStage("session")}>
          Just start
        </Button>
      </div>
    </div>
  );
}

function Picker({ voice, setVoice, onBegin, listening, speaking }: Props) {
  return (
    <div className={cn(screen, "gap-8")}>
      <div className="grid gap-1 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">Choose a voice</h2>
        <Hint>You can change this later.</Hint>
      </div>
      <Orb live={listening || speaking} label="Voice preview" className="size-20" />
      <RadioGroup aria-label="Voice" value={voice} onValueChange={setVoice} className="w-full max-w-sm">
        {VOICE_OPTIONS.map((v) => (
          <RadioField
            key={v.value}
            value={v.value}
            label={
              <span className="grid">
                <span className="font-medium">{v.name}</span>
                <span className="text-muted-foreground">{v.desc}</span>
              </span>
            }
          />
        ))}
      </RadioGroup>
      <Button size="lg" className="mt-auto w-full max-w-sm" onClick={onBegin}>
        Confirm
      </Button>
    </div>
  );
}

function sessionStatus({ error, phase, interim, listening, speaking, micPaused }: Props) {
  if (error) return error;
  if (phase === "transcribing") return "Transcribing, one moment…";
  if (phase === "loading") return "Loading the on-device speech model (first time only, ~40 MB)…";
  if (interim) return interim;
  if (listening) return "I'm listening, sir…";
  if (speaking) return "One moment, sir…";
  if (micPaused) return "Microphone paused — tap the mic to resume.";
  return "Starting the microphone…";
}

function Session(props: Props) {
  const { setStage, voice, onEnd, listening, speaking, muted, onToggleSound, micPaused, onToggleMic, error } = props;
  return (
    // A click on the empty backdrop ends the session; the control groups stop it.
    <div className={cn(screen, "justify-between gap-8")} onClick={onEnd}>
      <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <Sparkle className="size-5" aria-hidden />
        <span className="font-semibold">JARVIS</span>
        <Button variant="outline" size="sm" aria-label="Change voice" onClick={() => setStage("picker")}>
          {VOICE_OPTIONS.find((v) => v.value === voice)?.name ?? "Voice"}
          <ChevronDown aria-hidden />
        </Button>
      </div>

      <div className="flex flex-col items-center gap-10" onClick={(e) => e.stopPropagation()}>
        <Orb live={listening || speaking} label={listening ? "Listening" : speaking ? "Speaking" : "Voice idle"} className="size-44" />
        <p className={cn("min-h-16 max-w-sm text-center", error && "text-destructive")}>{sessionStatus(props)}</p>
      </div>

      <div className="flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
        <IconButton label={muted ? "Unmute spoken replies" : "Mute spoken replies"} variant="outline" size="icon-lg" onClick={onToggleSound}>
          {muted ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        </IconButton>
        <IconButton
          label={micPaused ? "Resume microphone" : "Mute microphone"}
          variant={micPaused ? "secondary" : "default"}
          size="icon-lg"
          onClick={onToggleMic}
        >
          {micPaused ? <MicOff aria-hidden /> : <Mic aria-hidden />}
        </IconButton>
        <IconButton label="End conversation" variant="outline" size="icon-lg" onClick={onEnd}>
          <X aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
