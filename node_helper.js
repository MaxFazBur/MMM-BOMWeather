/*
  Node Helper for MMM-BOMWeather
  Fetches current observations and daily forecasts from the
  Bureau of Meteorology public API (api.weather.bom.gov.au).
  No API key required.
*/
const NodeHelper = require("node_helper");
const Log = require("logger");

module.exports = NodeHelper.create({
  start: function () {
    Log.info(`${this.name} node_helper started`);
    this.geohashCache = {};
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "FETCH_BOM_WEATHER") {
      this.fetchWeather(payload);
    }
  },

  get: function (url) {
    return fetch(url, {
      headers: {
        "User-Agent": "MagicMirror/2.0 BOMWeather module",
        "Accept": "application/json"
      }
    }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
      return res.json();
    });
  },

  getGeohash: async function (config) {
    // If geohash is hardcoded in config, use it directly
    if (config.geohash) return config.geohash;

    const cacheKey = config.location.toLowerCase().trim();
    if (this.geohashCache[cacheKey]) return this.geohashCache[cacheKey];

    const searchUrl = `https://api.weather.bom.gov.au/v1/locations?search=${encodeURIComponent(config.location)}`;
    Log.info(`${this.name}: searching for location "${config.location}"`);

    const data = await this.get(searchUrl);
    if (!data.data || data.data.length === 0) {
      throw new Error(`No BOM location found for: "${config.location}"`);
    }

    // BOM endpoints use a 6-char geohash (search returns 7)
    const geohash = data.data[0].geohash.slice(0, 6);
    Log.info(`${this.name}: resolved "${config.location}" -> geohash "${geohash}" (${data.data[0].name}, ${data.data[0].state})`);
    this.geohashCache[cacheKey] = geohash;
    return geohash;
  },

  fetchWeather: async function (config) {
    try {
      const geohash = await this.getGeohash(config);

      const [obsResult, forecastResult, hourlyResult] = await Promise.all([
        this.get(`https://api.weather.bom.gov.au/v1/locations/${geohash}/observations`),
        this.get(`https://api.weather.bom.gov.au/v1/locations/${geohash}/forecasts/daily`),
        this.get(`https://api.weather.bom.gov.au/v1/locations/${geohash}/forecasts/hourly`)
      ]);

      // Observations give real measured values (temp, feels like, humidity, wind)
      // but no icon. Pull icon and is_night from the current hourly slot instead.
      const current = obsResult.data;
      if (hourlyResult.data && hourlyResult.data.length > 0) {
        const nowHourly = hourlyResult.data[0];
        current.icon_descriptor = nowHourly.icon_descriptor;
        current.is_night = nowHourly.is_night;
      }

      Log.debug(`${this.name}: temp=${current.temp} feels=${current.temp_feels_like} icon=${current.icon_descriptor}`);

      this.sendSocketNotification("BOM_WEATHER_DATA", {
        current: current,
        forecast: forecastResult.data
      });
    } catch (error) {
      Log.error(`[MMM-BOMWeather] fetchWeather error: ${error.message}`);
      this.sendSocketNotification("BOM_WEATHER_ERROR", { error: error.message });
    }
  }
});
