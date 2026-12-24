"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { QuizData } from "@/lib/chat-sessions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/cn";

const LETTERS = ["A", "B", "C", "D"];

/** Playable quiz, shared by both chat UIs. */
export default function QuizPlayer({ quiz }: { quiz: QuizData }) {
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
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia className="text-4xl">{perfect ? "🏆" : score.right >= total / 2 ? "👏" : "📚"}</EmptyMedia>
            <EmptyTitle>
              {score.right} / {total} correct
            </EmptyTitle>
            <EmptyDescription>
              {perfect ? "Flawless, sir." : score.right >= total / 2 ? "Solid work." : "Keep practising, sir."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={restart}>Try again</Button>
          </EmptyContent>
        </Empty>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        {/* progress dashes + score */}
        <div className="flex items-center gap-3">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {quiz.questions.map((_, i) => (
              <span key={i} className={cn("h-1 flex-1 rounded-sm", i <= index ? "bg-primary" : "bg-control")} />
            ))}
          </div>
          <span className="text-sm text-muted-foreground">
            {index + 1} / {quiz.questions.length}
          </span>
          {score.wrong > 0 && (
            <Badge variant="outline">
              <X aria-label="Wrong" /> {score.wrong}
            </Badge>
          )}
          {score.right > 0 && (
            <Badge variant="secondary">
              <Check aria-label="Right" /> {score.right}
            </Badge>
          )}
        </div>

        <p className="font-medium">
          {index + 1}. {q.question}
        </p>

        <div className="grid gap-3">
          {q.options.map((opt, i) => {
            const right = answered && i === q.answerIndex;
            const wrong = answered && picked === i && i !== q.answerIndex;
            return (
              <div key={i} className="grid min-w-0 gap-2">
                <Button
                  variant={right ? "default" : "secondary"}
                  onClick={() => pick(i)}
                  // The right and the picked answer stay at full strength; the
                  // rest dim. pick() ignores clicks once answered.
                  disabled={answered && !right && !wrong}
                  aria-disabled={answered}
                  // Options can run over several lines.
                  className="h-auto min-h-11 w-full items-start justify-start rounded-xl py-3 text-left text-row whitespace-normal"
                >
                  <span>{LETTERS[i]}.</span>
                  <span className="min-w-0 flex-1 font-normal">{opt}</span>
                  {right && <Check aria-hidden className="text-success" />}
                  {wrong && <X aria-hidden className="text-destructive" />}
                </Button>
                {(right || wrong) && (
                  <div role="status" className="grid gap-1 px-4 text-sm">
                    <p className="font-medium">{right ? "Right answer" : "Not quite"}</p>
                    {q.explanation && <p className="text-muted-foreground">{q.explanation}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-between gap-3">
          <Button variant="secondary" className="flex-1" onClick={back} disabled={index === 0}>
            Back
          </Button>
          <Button className="flex-1" onClick={next} disabled={!answered}>
            {index + 1 >= quiz.questions.length ? "Finish" : "Next"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
