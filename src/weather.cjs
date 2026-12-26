// Forecasts from Open-Meteo, which needs no account. Only the place that was chosen is sent.
const { net } = require("electron");
const { readWeather } = require("./logic.cjs");

const get = async (url) => {
  const res = await net.fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return res.json();
};

async function findCity(name) {
  const q = String(name).trim().slice(0, 80);
  if (q.length < 2) return [];
  const got = await get(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: q, count: "6", language: "en", format: "json" })}`);
  return (got.results ?? []).map((r) => ({ name: r.name, area: [r.admin1, r.country].filter((x) => x && x !== r.name).join(", "), lat: r.latitude, lon: r.longitude }));
}

let kept = null;
/** The forecast for a place, asked for again after 15 minutes. Always in °C. */
async function forecast(city, fresh = false) {
  const key = `${city.lat},${city.lon}`;
  if (!fresh && kept?.key === key && Date.now() - kept.at < 15 * 60_000) return kept.value;
  // For testing without the service.
  const raw = process.env.PANES_FORECAST ? JSON.parse(require("node:fs").readFileSync(process.env.PANES_FORECAST, "utf8")) : await get(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
    latitude: city.lat, longitude: city.lon, timezone: "auto", forecast_days: "7",
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
  })}`);
  kept = { key, at: Date.now(), value: { ...readWeather(raw), city: city.name, at: Date.now() } };
  return kept.value;
}
module.exports = { findCity, forecast };
