import { requireSession, unauthorized } from "@/lib/route-auth";
import { getSettings } from "@/lib/settings";
import { fetchFeeds } from "@/lib/tools/news";
import { buildGreeting } from "@/lib/greeting";

export async function GET(request: Request) {
  if (!(await requireSession())) return unauthorized();
  const params = new URL(request.url).searchParams;
  const localTime = params.get("local");
  const headlines = params.get("headlines") !== "0";
  const name = params.get("name") ?? "sir";

  const parsed = localTime ? new Date(localTime) : new Date();
  const now = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  let items: Awaited<ReturnType<typeof fetchFeeds>> = [];
  if (headlines) {
    try {
      const settings = await getSettings();
      items = await fetchFeeds(settings.rssFeeds, 3);
    } catch {
      items = [];
    }
  }

  return Response.json({ text: buildGreeting(now, items, name) });
}
