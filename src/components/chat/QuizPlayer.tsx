"use client";

import { useState } from "react";
import type { QuizData } from "@/lib/chat-sessions";
import { QUIZ_SKINS, type QuizSkinName } from "@/lib/quiz-skins";
import { Button } from "@/components/ui/button";

const LETTERS = ["A", "B", "C", "D"];

export default function QuizPlayer({ quiz, variant = "basic" }: { quiz: QuizData; variant?: QuizSkinName }) {
  const t = QUIZ_SKINS[variant];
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
        <Button
          variant="bare"
          size="none"
          onClick={restart}
          className={`rounded-full ${t.again}`}
        >
          Try again
        </Button>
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
        <span className={t.counter}>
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
      <p className={`mt-5 ${t.question}`}>
        <span className="mr-3">{index + 1}.</span>
        {q.question}
      </p>

      {/* options */}
      <div className="mt-4 space-y-3">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answerIndex;
          const isPicked = picked === i;
          let ring = "";
          const cls = t.option;
          if (answered && isAnswer) {
            ring = t.optionCorrectRing;
          } else if (answered && isPicked) {
            ring = t.optionPickedRing;
          }
          return (
            <Button
              key={i}
              variant="bare"
              size="none"
              onClick={() => pick(i)}
              disabled={answered}
              className={`w-full rounded-xl border px-5 py-4 text-left disabled:opacity-100 ${cls} ${ring}`}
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
            </Button>
          );
        })}
      </div>

      {/* controls */}
      <div className="mt-6 flex justify-between gap-3">
        <Button
          variant="bare"
          size="none"
          onClick={back}
          disabled={index === 0}
          className={`flex-1 rounded-full border disabled:opacity-40 ${t.back}`}
        >
          Back
        </Button>
        <Button
          variant="bare"
          size="none"
          onClick={next}
          disabled={!answered}
          className={`flex-1 rounded-full disabled:opacity-40 ${t.next}`}
        >
          {index + 1 >= quiz.questions.length ? "Finish" : "Next"}
        </Button>
      </div>
    </div>
  );
}
