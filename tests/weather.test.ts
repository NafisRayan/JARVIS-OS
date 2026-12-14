import type * as WeatherModule from "@/lib/tools/weather";
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";

process.env.DATABASE_URL = "pglite:";

const DDL = `CREATE TABLE settings (id INTEGER PRIMARY KEY DEFAULT 1, base_url TEXT NOT NULL DEFAULT '', api_key TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', vision_capable BOOLEAN NOT NULL DEFAULT FALSE, tool_capable BOOLEAN NOT NULL DEFAULT TRUE, tts_voice TEXT NOT NULL DEFAULT 'bm_daniel', stt_api_key TEXT NOT NULL DEFAULT '', code_execution BOOLEAN NOT NULL DEFAULT FALSE, rss_feeds TEXT NOT NULL DEFAULT '[]', location TEXT NOT NULL DEFAULT '', embeddings_model TEXT NOT NULL DEFAULT '', vapid_public_key TEXT NOT NULL DEFAULT '', vapid_private_key TEXT NOT NULL DEFAULT '', image_mode TEXT NOT NULL DEFAULT 'programmatic', image_model TEXT NOT NULL DEFAULT '', video_model TEXT NOT NULL DEFAULT '', hook_secret TEXT NOT NULL DEFAULT '', disabled_skills TEXT NOT NULL DEFAULT '[]', active_provider_id INTEGER, search_provider TEXT NOT NULL DEFAULT 'ddg', search_api_key TEXT NOT NULL DEFAULT '', image_enhance BOOLEAN NOT NULL DEFAULT TRUE, image_safety BOOLEAN NOT NULL DEFAULT TRUE, stt_model TEXT NOT NULL DEFAULT 'whisper-base', stt_language TEXT NOT NULL DEFAULT 'en', mic_mode TEXT NOT NULL DEFAULT 'auto', idle_lock_minutes INTEGER NOT NULL DEFAULT 0, setup_done BOOLEAN NOT NULL DEFAULT FALSE, feature_picks TEXT NOT NULL DEFAULT '[]', theme TEXT NOT NULL DEFAULT 'dark', ui_language TEXT NOT NULL DEFAULT 'en', updated_at TIMESTAMPTZ NOT NULL)`;

const geocodeJson = {
  results: [{ latitude: 23.7104, longitude: 90.4074, name: "Dhaka" }],
};
const forecastJson = {
  current: { temperature_2m: 31.2, weather_code: 95, wind_speed_10m: 12.4 },
  daily: { temperature_2m_max: [34], temperature_2m_min: [26], precipitation_probability_max: [65] },
};

let weather: typeof WeatherModule;
const fetchMock = vi.fn();

beforeAll(async () => {
  const { db } = await import("@/db");
  await db.execute(sql.raw(DDL));
  weather = await import("@/lib/tools/weather");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function mockSequence(ok: boolean, geocodeBody: unknown, forecastBody?: unknown) {
  fetchMock
    .mockResolvedValueOnce(new Response(JSON.stringify(geocodeBody), { status: ok ? 200 : 500 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(forecastBody ?? {}), { status: 200 }));
}

describe("weather tool", () => {
  it("geocodes the saved location and returns today's summary", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ location: "Dhaka" });
    mockSequence(true, geocodeJson, forecastJson);
    const w = await weather.getWeather();
    expect(w.city).toBe("Dhaka");
    expect(w.temp).toBe(31.2);
    expect(w.precipChance).toBe(65);
    expect(w.min).toBe(26);
    expect(w.max).toBe(34);
    // First call is geocoding, second is the forecast.
    expect(fetchMock.mock.calls[0][0]).toContain("geocoding-api.open-meteo.com");
    expect(fetchMock.mock.calls[1][0]).toContain("api.open-meteo.com");
  });

  it("prefers the explicit city argument over the saved location", async () => {
    mockSequence(true, { results: [{ latitude: 35.68, longitude: 139.69, name: "Tokyo" }] }, forecastJson);
    const w = await weather.getWeather("Tokyo");
    expect(w.city).toBe("Tokyo");
    expect(fetchMock.mock.calls[0][0]).toContain("Tokyo");
  });

  it("errors when no location is saved and none given", async () => {
    const { updateSettings } = await import("@/lib/settings");
    await updateSettings({ location: "" });
    await expect(weather.getWeather()).rejects.toThrow("No location set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("errors for unknown cities", async () => {
    mockSequence(true, {});
    await expect(weather.getWeather("Nowhereville")).rejects.toThrow('Could not find a city called "Nowhereville"');
  });

  it("errors when the geocoder fails", async () => {
    mockSequence(false, null);
    await expect(weather.getWeather("Dhaka")).rejects.toThrow("Geocoding failed");
  });
});
