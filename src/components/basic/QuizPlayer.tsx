"use client";

import { useState } from "react";

type QuizQuestion = {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

export type QuizData = {
  title: string;
  questions: QuizQuestion[];
};

const LETTERS = ["A", "B", "C", "D"];

export default function QuizPlayer({ quiz }: { quiz: QuizData }) {
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState({ right: 0, wrong: 0 });
  const [finished, setFinished] = useState(false);

  const q = quiz.questions[index];
  const answered = picked !== null;

  function pick(i: number) {
    if (answered) return;
    setPicked(i);
    if (i === q.answerIndex) setScore((s) => ({ ...s, right: s.right + 1 }));
    else setScore((s) => ({ ...s, wrong: s.wrong + 1 }));
  }

  function next() {
    if (index + 1 >= quiz.questions.length) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
  }

  function back() {
    if (index === 0) return;
    setIndex((i) => i - 1);
    setPicked(null);
  }

  function restart() {
    setIndex(0);
    setPicked(null);
    setScore({ right: 0, wrong: 0 });
    setFinished(false);
  }

  if (finished) {
    const total = quiz.questions.length;
    const perfect = score.right === total;
    return (
      <div className="flex flex-col items-center gap-5 rounded-2xl border border-border bg-surface p-8 text-center">
        <p className="text-4xl">{perfect ? "🏆" : score.right >= total / 2 ? "👏" : "📚"}</p>
        <p className="text-xl font-semibold text-foreground">
          {score.right} / {total} correct
        </p>
        <p className="text-sm text-muted">
          {perfect ? "Flawless, sir." : score.right >= total / 2 ? "Solid work." : "Keep practising, sir."}
        </p>
        <button
          onClick={restart}
          className="rounded-full bg-accent-deep px-6 py-2.5 text-sm font-medium text-white hover:opacity-90"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-surface p-6">
      {/* progress dashes + score chips */}
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1.5">
          {quiz.questions.map((_, i) => (
            <span
              key={i}
              className={`h-1 flex-1 rounded-full ${i <= index ? "bg-accent" : "bg-border"}`}
            />
          ))}
        </div>
        <span className="text-sm font-medium text-muted">
          {index + 1} / {quiz.questions.length}
        </span>
        {score.wrong > 0 && (
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-semibold text-muted">✕ {score.wrong}</span>
        )}
        {score.right > 0 && (
          <span className="rounded-full bg-foreground/10 px-2.5 py-0.5 text-xs font-semibold text-foreground">✓ {score.right}</span>
        )}
      </div>

      {/* question */}
      <p className="mt-5 text-base font-medium leading-6 text-foreground">
        <span className="mr-3">{index + 1}.</span>
        {q.question}
      </p>

      {/* options */}
      <div className="mt-4 space-y-3">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answerIndex;
          const isPicked = picked === i;
          let cls = "border-border bg-background hover:bg-surface-hover";
          let ring = "";
          if (answered && isAnswer) {
            cls = "border-border bg-background"; ring = "ring-2 ring-foreground";
          } else if (answered && isPicked) {
            cls = "border-border bg-background"; ring = "ring-2 ring-accent";
          }
          return (
            <button
              key={i}
              onClick={() => pick(i)}
              disabled={answered}
              className={`w-full rounded-xl border ${cls} ${ring} px-5 py-4 text-left text-foreground`}
            >
              <span className="flex gap-3">
                <span className="font-semibold">{LETTERS[i]}.</span>
                <span className="text-base leading-6">{opt}</span>
              </span>
              {answered && isPicked && i !== q.answerIndex && (
                <span className="mt-3 flex items-start gap-2 text-sm text-muted">
                  <span>✕</span>
                  <span className="font-medium">Not quite</span>
                </span>
              )}
              {answered && isAnswer && (
                <span className="mt-3 flex items-start gap-2 text-sm text-foreground">
                  <span>✓</span>
                  <span className="font-medium">Right answer</span>
                </span>
              )}
              {answered && (isAnswer || isPicked) && q.explanation && (
                <p className="mt-2 text-sm leading-6 text-muted">{q.explanation}</p>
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
          className="flex-1 rounded-full border border-border py-3 text-sm font-medium text-foreground hover:bg-surface-hover disabled:opacity-40"
        >
          Back
        </button>
        <button
          onClick={next}
          disabled={!answered}
          className="flex-1 rounded-full bg-accent-deep py-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40"
        >
          {index + 1 >= quiz.questions.length ? "Finish" : "Next"}
        </button>
      </div>
    </div>
  );
}
