"use client";

import { useState } from "react";
import type { QuizData } from "@/lib/chat-sessions";

export type { QuizData };

type QuizQuestion = QuizData["questions"][number];

const LETTERS = ["A", "B", "C", "D"];

/**
 * Two independent theme skins — the /basic and /os design languages are kept
 * strictly separate (no shared/global token leakage). The DOM structure is
 * identical in both; only classes differ. /os: hairline panels, white primary
 * pills, mono micro-labels. /basic: its own border/accent tokens.
 */
const THEMES = {
  basic: {
    title: "text-lg font-medium text-foreground",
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
    next: "bg-accent-deep py-3 text-sm font-medium text-white hover:opacity-90",
    finished: "rounded-2xl border border-border bg-surface p-8",
    finishedScore: "text-xl font-semibold text-foreground",
    finishedSub: "text-sm text-muted",
    again: "bg-accent-deep px-6 py-2.5 text-sm font-medium text-white hover:opacity-90",
  },
  os: {
    title: "text-lg font-medium text-white",
    card: "rounded-[18px] border border-os-hairline bg-os-panel p-5",
    progressDone: "bg-white",
    progressTodo: "bg-os-hairline",
    counter: "font-os-mono text-[11px] tracking-[0.08em] text-os-soft",
    scoreWrong: "bg-os-tag text-os-soft",
    scoreRight: "bg-white text-os-ink",
    question: "text-base font-medium leading-6 text-white",
    option: "border-os-hairline text-white hover:bg-white/[0.07]",
    optionCorrectRing: "ring-2 ring-white",
    optionPickedRing: "ring-2 ring-white/40",
    explanation: "text-os-soft",
    wrongLabel: "text-os-soft",
    rightLabel: "text-white",
    back: "border-os-hairline py-3 text-sm font-medium text-os-soft hover:border-white hover:text-white",
    next: "bg-white py-3 text-sm font-medium text-os-ink hover:opacity-90",
    finished: "rounded-[18px] border border-os-hairline bg-os-panel p-8",
    finishedScore: "text-xl font-semibold text-white",
    finishedSub: "text-sm text-os-soft",
    again: "bg-white px-6 py-2.5 text-sm font-medium text-os-ink hover:opacity-90",
  },
} as const;

export type QuizVariant = keyof typeof THEMES;

export default function QuizPlayer({ quiz, variant = "basic" }: { quiz: QuizData; variant?: QuizVariant }) {
  const t = THEMES[variant];
  const [index, setIndex] = useState(0);
  // One chosen option per question index: navigating Back shows the earlier
  // answer and can never re-count it (score is derived, not incremented).
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);

  const q = quiz.questions[index];
  const picked = answers[index] ?? null;
  const answered = picked !== null;

  const score = (() => {
    let right = 0;
    let wrong = 0;
    for (const [idx, choice] of Object.entries(answers)) {
      if (quiz.questions[Number(idx)]?.answerIndex === choice) right++;
      else wrong++;
    }
    return { right, wrong };
  })();

  function pick(i: number) {
    if (answered) return;
    setAnswers((a) => ({ ...a, [index]: i }));
  }

  function next() {
    if (index + 1 >= quiz.questions.length) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
  }

  function back() {
    if (index === 0) return;
    setIndex((i) => i - 1);
  }

  function restart() {
    setIndex(0);
    setAnswers({});
    setFinished(false);
  }

  if (finished) {
    const total = quiz.questions.length;
    const perfect = score.right === total;
    return (
      <div className={`flex flex-col items-center gap-5 ${t.finished} text-center`}>
        <p className="text-4xl">{perfect ? "🏆" : score.right >= total / 2 ? "👏" : "📚"}</p>
        <p className={`text-xl font-semibold ${t.finishedScore}`}>
          {score.right} / {total} correct
        </p>
        <p className={`text-sm ${t.finishedSub}`}>
          {perfect ? "Flawless, sir." : score.right >= total / 2 ? "Solid work." : "Keep practising, sir."}
        </p>
        <button
          onClick={restart}
          className={`rounded-full py-2.5 text-sm font-medium ${t.again}`}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className={t.card}>
      {/* progress dashes + score chips */}
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5">
          {quiz.questions.map((_, i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full ${i <= index ? t.progressDone : t.progressTodo}`}
            />
          ))}
        </div>
        <span className={`text-sm font-medium ${t.counter}`}>
          {index + 1} / {quiz.questions.length}
        </span>
        {score.wrong > 0 && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.scoreWrong}`}>✕ {score.wrong}</span>
        )}
        {score.right > 0 && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.scoreRight}`}>✓ {score.right}</span>
        )}
      </div>

      {/* question */}
      <p className={`mt-5 font-medium leading-6 ${t.question}`}>
        <span className="mr-3">{index + 1}.</span>
        {q.question}
      </p>

      {/* options */}
      <div className="mt-4 space-y-3">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answerIndex;
          const isPicked = picked === i;
          let ring = "";
          const cls = `${t.option} border bg-transparent`;
          if (answered && isAnswer) {
            ring = t.optionCorrectRing;
          } else if (answered && isPicked) {
            ring = t.optionPickedRing;
          }
          return (
            <button
              key={i}
              onClick={() => pick(i)}
              disabled={answered}
              className={`w-full rounded-xl border px-5 py-4 text-left ${cls} ${ring}`}
            >
              <span className="flex gap-3">
                <span className="font-semibold">{LETTERS[i]}.</span>
                <span className="text-base leading-6">{opt}</span>
              </span>
              {answered && isPicked && i !== q.answerIndex && (
                <span className={`mt-3 flex items-start gap-2 text-sm ${t.wrongLabel}`}>
                  <span>✕</span>
                  <span className="font-medium">Not quite</span>
                </span>
              )}
              {answered && isAnswer && (
                <span className={`mt-3 flex items-start gap-2 text-sm ${t.rightLabel}`}>
                  <span>✓</span>
                  <span className="font-medium">Right answer</span>
                </span>
              )}
              {answered && (isAnswer || isPicked) && q.explanation && (
                <p className={`mt-2 text-sm leading-6 ${t.explanation}`}>{q.explanation}</p>
              )}
            </button>
          );
        })}
      </div>

      {/* controls */}
      <div className="mt-6 flex justify-between gap-3">
        <button
          onClick={back}
          disabled={index === 0}
          className={`flex-1 rounded-full border disabled:opacity-40 ${t.back}`}
        >
          Back
        </button>
        <button
          onClick={next}
          disabled={!answered}
          className={`flex-1 rounded-full disabled:opacity-40 ${t.next}`}
        >
          {index + 1 >= quiz.questions.length ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}
