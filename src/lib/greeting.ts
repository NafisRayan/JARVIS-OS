import type { NewsItem } from "@/lib/tools/news";

export function timeOfDay(hour: number): "morning" | "afternoon" | "evening" | "night" {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

export function buildGreeting(now: Date, headlines: NewsItem[], name = "sir"): string {
  const part = timeOfDay(now.getHours());
  const salutation =
    part === "night"
      ? `Good evening, ${name}. Working late, I see.`
      : `Good ${part}, ${name}.`;

  if (!headlines.length) {
    return `${salutation} All systems are online. I wasn't able to pull the news just now — shall I try again, or is there something else you need?`;
  }

  const summary = headlines
    .slice(0, 3)
    .map((h, i) => `${i + 1}. ${h.title}`)
    .join(" ");
  return `${salutation} All systems are online. Three notable stories today: ${summary}. Shall I read the full news?`;
}
