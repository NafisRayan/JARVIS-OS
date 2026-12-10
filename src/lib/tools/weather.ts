import { getSettings } from "@/lib/settings";

export type WeatherNow = {
  temp: number;
  code: number;
  wind: number;
  precipChance: number;
  min: number;
  max: number;
  city: string;
};

/** Resolve a city name to coordinates via the free Open-Meteo geocoder. */
async function geocode(city: string) {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const json = (await res.json()) as { results?: Array<{ latitude: number; longitude: number; name: string }> };
  return json.results?.[0] ?? null;
}

/** Current conditions + today's summary from Open-Meteo (free, no API key). */
export async function getWeather(city?: string): Promise<WeatherNow> {
  const settings = await getSettings();
  const place = city?.trim() || settings.location.trim();
  if (!place) throw new Error("No location set. Add a city in Settings, or tell me which city you mean.");

  const loc = await geocode(place);
  if (!loc) throw new Error(`Could not find a city called "${place}".`);

  const res = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}` +
      `&current=temperature_2m,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=auto`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) throw new Error(`Weather lookup failed (${res.status})`);
  const json = (await res.json()) as {
    current?: { temperature_2m: number; weather_code: number; wind_speed_10m: number };
    daily?: {
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
    };
  };
  if (!json.current || !json.daily) throw new Error("Weather data was incomplete.");

  return {
    temp: json.current.temperature_2m,
    code: json.current.weather_code,
    wind: json.current.wind_speed_10m,
    precipChance: json.daily.precipitation_probability_max?.[0] ?? 0,
    min: json.daily.temperature_2m_min?.[0] ?? 0,
    max: json.daily.temperature_2m_max?.[0] ?? 0,
    city: loc.name,
  };
}
