import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import { getAuthorizedClient, isConnected } from "./gmail";

async function requireConnected(): Promise<OAuth2Client> {
  if (!(await isConnected())) {
    throw new Error("Calendar is not connected. Connect Google in Settings.");
  }
  return getAuthorizedClient();
}

export type CalendarEventSummary = {
  id: string;
  title: string;
  start: string;
  end: string;
  location: string;
  notes: string;
};

function toSummary(event: {
  id?: string | null;
  summary?: string | null;
  start?: { dateTime?: string | null; date?: string | null } | null;
  end?: { dateTime?: string | null; date?: string | null } | null;
  location?: string | null;
  description?: string | null;
}): CalendarEventSummary {
  return {
    id: event.id ?? "",
    title: event.summary ?? "(no title)",
    start: event.start?.dateTime ?? event.start?.date ?? "",
    end: event.end?.dateTime ?? event.end?.date ?? "",
    location: event.location ?? "",
    notes: event.description ?? "",
  };
}

function window(startAt: Date, days: number) {
  const timeMax = new Date(startAt.getTime() + days * 24 * 60 * 60 * 1000);
  return {
    timeMin: startAt.toISOString(),
    timeMax: timeMax.toISOString(),
  };
}

export async function listCalendarEvents(days = 7): Promise<CalendarEventSummary[]> {
  const client = await requireConnected();
  const calendar = google.calendar({ version: "v3", auth: client });
  const { timeMin, timeMax } = window(new Date(), days);
  const list = await calendar.events.list({
    calendarId: "primary",
    timeMin,
    timeMax,
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 25,
  });
  return (list.data.items ?? []).map(toSummary);
}

export async function searchCalendarEvents(query: string, days = 30): Promise<CalendarEventSummary[]> {
  const client = await requireConnected();
  const calendar = google.calendar({ version: "v3", auth: client });
  const { timeMin, timeMax } = window(new Date(), days);
  const list = await calendar.events.list({
    calendarId: "primary",
    timeMin,
    timeMax,
    q: query,
    singleEvents: true,
    orderBy: "startTime",
    maxResults: 25,
  });
  return (list.data.items ?? []).map(toSummary);
}

export async function createCalendarEvent(input: {
  title: string;
  startAt: string;
  durationMinutes?: number;
  notes?: string;
}): Promise<CalendarEventSummary> {
  const client = await requireConnected();
  const calendar = google.calendar({ version: "v3", auth: client });
  const start = new Date(input.startAt);
  if (Number.isNaN(start.getTime())) throw new Error(`Invalid startAt: ${input.startAt}`);
  const durationMinutes = input.durationMinutes ?? 30;
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  const created = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: input.title,
      description: input.notes,
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
    },
  });
  return toSummary(created.data);
}

export type TaskSummary = {
  id: string;
  title: string;
  due: string;
  notes: string;
};

export async function listTasks(maxResults = 20): Promise<TaskSummary[]> {
  const client = await requireConnected();
  const tasks = google.tasks({ version: "v1", auth: client });
  const lists = await tasks.tasklists.list({ maxResults: 1 });
  const taskListId = lists.data.items?.[0]?.id;
  if (!taskListId) return [];
  const result = await tasks.tasks.list({
    tasklist: taskListId,
    showCompleted: false,
    maxResults,
  });
  return (result.data.items ?? []).map((t) => ({
    id: t.id ?? "",
    title: t.title ?? "",
    due: t.due ?? "",
    notes: t.notes ?? "",
  }));
}

export async function addTask(input: { title: string; dueAt?: string; notes?: string }): Promise<TaskSummary> {
  const client = await requireConnected();
  const tasks = google.tasks({ version: "v1", auth: client });
  const lists = await tasks.tasklists.list({ maxResults: 1 });
  const taskListId = lists.data.items?.[0]?.id;
  if (!taskListId) throw new Error("No task list found in Google Tasks");
  const created = await tasks.tasks.insert({
    tasklist: taskListId,
    requestBody: {
      title: input.title,
      notes: input.notes,
      due: input.dueAt,
    },
  });
  return {
    id: created.data.id ?? "",
    title: created.data.title ?? input.title,
    due: created.data.due ?? "",
    notes: created.data.notes ?? "",
  };
}
