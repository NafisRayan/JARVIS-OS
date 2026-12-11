import type { QuizData } from "@/lib/chat-sessions";

/**
 * Global style skins for the shared QuizPlayer, defined beside the token
 * layer in globals.css — one entry per design language. Skins stay strictly
 * separate (no cross-token leakage): /basic uses its border/accent/knob
 * tokens, /os uses hairline/bright/mono tokens. The DOM structure QuizPlayer
 * renders is identical in both; only classes differ. Adding a third chat UI
 * means adding a skin here, not editing the renderer.
 */
export const QUIZ_SKINS = {
  basic: {
    card: "rounded-2xl border border-border bg-surface p-6",
    progressDone: "bg-accent",
    progressTodo: "bg-border",
    counter: "text-sm font-medium text-muted",
    scoreWrong: "bg-accent-soft text-muted",
    scoreRight: "bg-foreground/10 text-foreground",
    question: "text-base font-medium leading-6 text-foreground",
    option: "border-border bg-background text-foreground hover:bg-surface-hover",
    optionCorrectRing: "ring-2 ring-foreground",
    optionPickedRing: "ring-2 ring-accent",
    explanation: "text-muted",
    wrongLabel: "text-muted",
    rightLabel: "text-foreground",
    back: "border-border py-3 text-sm font-medium text-foreground hover:bg-surface-hover",
    next: "bg-accent-deep py-3 text-sm font-medium text-on-brand hover:opacity-90",
    finished: "rounded-2xl border border-border bg-surface p-8",
    finishedScore: "text-xl font-semibold text-foreground",
    finishedSub: "text-sm text-muted",
    again: "bg-accent-deep px-6 py-2.5 text-sm font-medium text-on-brand hover:opacity-90",
  },
  os: {
    card: "rounded-[18px] border border-os-hairline bg-os-panel p-5",
    progressDone: "bg-os-bright",
    progressTodo: "bg-os-hairline",
    counter: "font-os-mono text-[11px] tracking-[0.08em] text-os-soft",
    scoreWrong: "bg-os-tag text-os-soft",
    scoreRight: "bg-os-bright text-os-ink",
    question: "text-base font-medium leading-6 text-os-bright",
    option: "border-os-hairline bg-transparent text-os-bright hover:bg-os-bright/[0.07]",
    optionCorrectRing: "ring-2 ring-os-bright",
    optionPickedRing: "ring-2 ring-os-bright/40",
    explanation: "text-os-soft",
    wrongLabel: "text-os-soft",
    rightLabel: "text-os-bright",
    back: "border-os-hairline py-3 text-sm font-medium text-os-soft hover:border-os-bright hover:text-os-bright",
    next: "bg-os-bright py-3 text-sm font-medium text-os-ink hover:opacity-90",
    finished: "rounded-[18px] border border-os-hairline bg-os-panel p-8",
    finishedScore: "text-xl font-semibold text-os-bright",
    finishedSub: "text-sm text-os-soft",
    again: "bg-os-bright px-6 py-2.5 text-sm font-medium text-os-ink hover:opacity-90",
  },
} as const;

export type QuizSkinName = keyof typeof QUIZ_SKINS;
export type QuizSkin = (typeof QUIZ_SKINS)[QuizSkinName];
export type QuizDataForSkins = QuizData;
