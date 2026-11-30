import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = "pglite:";

vi.mock("@/lib/tools/gmail", () => ({
  getAuthorizedClient: vi.fn(async () => ({ fake: "client" })),
  isConnected: vi.fn(async () => connected),
}));

const calendarApi = {
  events: {
    list: vi.fn(async () => ({
      data: {
        items: [
          {
            id: "evt1",
            summary: "Suit calibration",
            start: { dateTime: "2026-11-04T10:00:00Z" },
            end: { dateTime: "2026-11-04T11:00:00Z" },
            location: "Malibu",
            description: "Repulsors",
          },
          { id: "evt2", summary: null, start: { date: "2026-11-05" }, end: null },
        ],
      },
    })),
    insert: vi.fn(async ({ requestBody }: { requestBody: { summary: string; start: { dateTime: string }; end: { dateTime: string } } }) => ({
      data: { id: "evt9", summary: requestBody.summary, start: requestBody.start, end: requestBody.end },
    })),
  },
};
const tasksApi = {
  tasklists: { list: vi.fn(async () => ({ data: { items: [{ id: "list1" }] } })) },
  tasks: {
    list: vi.fn(async () => ({
      data: { items: [{ id: "t1", title: "Feed the cat", due: "2026-11-04T09:00:00Z", notes: "wet food" }] },
    })),
    insert: vi.fn(async ({ requestBody }: { requestBody: { title: string } }) => ({
      data: { id: "t2", title: requestBody.title, due: null, notes: null },
    })),
  },
};

vi.mock("googleapis", () => ({
  google: {
    calendar: () => calendarApi,
    tasks: () => tasksApi,
  },
}));

let connected = true;
let googleTools: typeof import("@/lib/tools/google");

beforeAll(async () => {
  googleTools = await import("@/lib/tools/google");
});

beforeEach(() => {
  calendarApi.events.list.mockClear();
  calendarApi.events.insert.mockClear();
  tasksApi.tasklists.list.mockClear();
  tasksApi.tasks.list.mockClear();
  tasksApi.tasks.insert.mockClear();
});

describe("google calendar + tasks tools", () => {
  it("throws a helpful error when Google is not connected", async () => {
    connected = false;
    await expect(googleTools.listCalendarEvents()).rejects.toThrow("Calendar is not connected. Connect Google in Settings.");
    await expect(googleTools.addTask({ title: "x" })).rejects.toThrow("Calendar is not connected");
    connected = true;
  });

  it("maps calendar events to compact summaries", async () => {
    const events = await googleTools.listCalendarEvents(7);
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      id: "evt1",
      title: "Suit calibration",
      start: "2026-11-04T10:00:00Z",
      end: "2026-11-04T11:00:00Z",
      location: "Malibu",
      notes: "Repulsors",
    });
    // All-day event: date fallback, null-tolerant.
    expect(events[1].start).toBe("2026-11-05");
    expect(events[1].title).toBe("(no title)");
    expect(events[1].end).toBe("");
  });

  it("passes a query through when searching events", async () => {
    await googleTools.searchCalendarEvents("suit", 14);
    expect(calendarApi.events.list).toHaveBeenLastCalledWith(expect.objectContaining({ q: "suit", maxResults: 25 }));
  });

  it("creates an event with computed end time from the duration", async () => {
    const created = await googleTools.createCalendarEvent({
      title: "Arc reactor check",
      startAt: "2026-11-04T08:00:00Z",
      durationMinutes: 45,
    });
    expect(created.title).toBe("Arc reactor check");
    expect(created.end).toBe("2026-11-04T08:45:00.000Z");
  });

  it("rejects an invalid startAt before calling the API", async () => {
    await expect(googleTools.createCalendarEvent({ title: "x", startAt: "not-a-date" })).rejects.toThrow("Invalid startAt");
    expect(calendarApi.events.insert).not.toHaveBeenCalled();
  });

  it("lists tasks from the first task list", async () => {
    const tasks = await googleTools.listTasks(5);
    expect(tasks).toEqual([{ id: "t1", title: "Feed the cat", due: "2026-11-04T09:00:00Z", notes: "wet food" }]);
  });

  it("returns empty when no task list exists", async () => {
    tasksApi.tasklists.list.mockResolvedValueOnce({ data: { items: [] } });
    expect(await googleTools.listTasks()).toEqual([]);
  });

  it("adds a task and errors when there is no task list to add to", async () => {
    const added = await googleTools.addTask({ title: "Water plants", dueAt: "2026-11-05T08:00:00Z" });
    expect(added.title).toBe("Water plants");
    tasksApi.tasklists.list.mockResolvedValueOnce({ data: { items: [] } });
    await expect(googleTools.addTask({ title: "x" })).rejects.toThrow("No task list found");
  });
});
