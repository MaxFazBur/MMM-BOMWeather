/*
  MMM-BOMWeather
  MagicMirror2 module that displays current weather and forecast
  using the Bureau of Meteorology (BOM) public API.

  Shows current temperature, feels-like, wind, humidity and a
  multi-day forecast — styled to match the built-in weather module.
*/

Module.register("MMM-BOMWeather", {
  defaults: {
    location: "mooroolbark",  // search term — or set geohash directly
    geohash: null,            // e.g. "r3gx2f" — skips the location search
    updateInterval: 10 * 60 * 1000, // 10 minutes
    animationSpeed: 1000,
    showWind: true,
    showHumidity: true,
    showFeelsLike: true,
    showForecast: true,
    forecastDays: 6,
    showPrecipitationProbability: true,
    tableClass: "small",
    fade: false
  },

  start: function () {
    Log.info(`Starting module: ${this.name}`);
    this.currentWeather = null;
    this.forecast = null;
    this.loaded = false;
    this.error = null;

    this.fetchData();
    setInterval(() => this.fetchData(), this.config.updateInterval);
  },

  fetchData: function () {
    this.sendSocketNotification("FETCH_BOM_WEATHER", {
      location: this.config.location,
      geohash: this.config.geohash
    });
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "BOM_WEATHER_DATA") {
      this.currentWeather = payload.current;
      this.forecast = payload.forecast;
      this.loaded = true;
      this.error = null;
      this.updateDom(this.config.animationSpeed);
    } else if (notification === "BOM_WEATHER_ERROR") {
      this.error = payload.error;
      this.updateDom(this.config.animationSpeed);
    }
  },

  getDom: function () {
    const wrapper = document.createElement("div");
    wrapper.className = "MMM-BOMWeather";

    if (this.error) {
      wrapper.innerHTML = `<div class="dimmed light small">BOM Weather Error:<br>${this.error}</div>`;
      return wrapper;
    }

    if (!this.loaded) {
      wrapper.innerHTML = `<div class="dimmed light small">Loading BOM weather...</div>`;
      return wrapper;
    }

    // ── Current Weather ───────────────────────────────────────────
    if (this.currentWeather) {
      const c = this.currentWeather;
      const isNight = this.isNightTime();

      // Wind + humidity row
      if (this.config.showWind && c.wind) {
        const windRow = document.createElement("div");
        windRow.className = "normal medium";

        let html = `<span class="wi wi-strong-wind dimmed"></span> `;
        html += `<span>${Math.round(c.wind.speed_kilometre)} km/h`;
        if (c.wind.direction) {
          html += ` <sup>${c.wind.direction}&nbsp;</sup>`;
        }
        html += `</span>`;

        if (this.config.showHumidity && c.humidity != null) {
          html += ` <span class="humidity">`;
          html += `<span>${c.humidity}%</span>`;
          html += `<sup>&nbsp;<i class="wi wi-humidity humidity-icon"></i></sup>`;
          html += `</span>`;
        }

        windRow.innerHTML = html;
        wrapper.appendChild(windRow);
      }

      // Weather icon + temperature row
      const tempRow = document.createElement("div");
      tempRow.className = "flex large type-temp";
      // is_night comes from hourly forecast (more accurate than a time check)
      const nightFlag = c.is_night !== undefined ? c.is_night : isNight;
      const icon = this.getWeatherIcon(c.icon_descriptor, nightFlag);
      tempRow.innerHTML =
        `<span class="light wi weathericon wi-${icon}"></span>` +
        `<span class="light bright">${Math.round(c.temp)}°</span>`;
      wrapper.appendChild(tempRow);

      // Feels like row
      // Check for different possible BOM API property names
      const feelsLikeTemp = c.temp_feels_like ?? c.apparent_t ?? c.apparent_temperature ?? c.feels_like;
      if (this.config.showFeelsLike && feelsLikeTemp != null) {
        const feelsRow = document.createElement("div");
        feelsRow.className = "dimmed light small feelslike";
        feelsRow.innerHTML = `Feels like ${Math.round(feelsLikeTemp)}°`;
        wrapper.appendChild(feelsRow);
      }
    }

    // ── Forecast Table ────────────────────────────────────────────
    if (this.config.showForecast && this.forecast && this.forecast.length > 0) {
      const table = document.createElement("table");
      table.className = this.config.tableClass;

      this.forecast.slice(0, this.config.forecastDays).forEach((day, i) => {
        const row = document.createElement("tr");

        // Day label
        const dayCell = document.createElement("td");
        dayCell.className = "day";
        if (i === 0) {
          dayCell.textContent = "Today";
        } else if (i === 1) {
          dayCell.textContent = "Tomorrow";
        } else {
          dayCell.textContent = new Date(day.date)
            .toLocaleDateString("en-AU", { weekday: "short" });
        }
        row.appendChild(dayCell);

        // Weather icon
        const iconCell = document.createElement("td");
        iconCell.className = "bright weather-icon";
        iconCell.innerHTML =
          `<span class="wi weathericon wi-${this.getWeatherIcon(day.icon_descriptor, false)}"></span>`;
        row.appendChild(iconCell);

        // Max temp
        const maxCell = document.createElement("td");
        maxCell.className = "align-right bright max-temp";
        maxCell.textContent = day.temp_max != null ? `${Math.round(day.temp_max)}°` : "--°";
        row.appendChild(maxCell);

        // Min temp
        const minCell = document.createElement("td");
        minCell.className = "align-right min-temp";
        minCell.textContent = day.temp_min != null ? `${Math.round(day.temp_min)}°` : "--°";
        row.appendChild(minCell);

        // Rain probability
        if (this.config.showPrecipitationProbability) {
          const rainCell = document.createElement("td");
          rainCell.className = "align-right bright precipitation-prob";
          const chance = day.rain ? day.rain.chance : 0;
          rainCell.textContent = `${chance}%`;
          row.appendChild(rainCell);
        }

        table.appendChild(row);
      });

      wrapper.appendChild(table);
    }

    return wrapper;
  },

  // Simple day/night check — good enough for icon selection
  isNightTime: function () {
    const hour = new Date().getHours();
    return hour < 6 || hour >= 20;
  },

  // Map BOM icon_descriptor strings to weather-icons (wi-*) class names
  getWeatherIcon: function (descriptor, isNight) {
    if (!descriptor) return isNight ? "night-clear" : "day-sunny";
    // BOM uses both hyphens and underscores — normalise to hyphens
    descriptor = descriptor.replace(/_/g, "-");

    const map = {
      "sunny":            isNight ? "night-clear"            : "day-sunny",
      "clear":            isNight ? "night-clear"            : "day-sunny",
      "mostly-sunny":     isNight ? "night-alt-partly-cloudy": "day-sunny-overcast",
      "partly-cloudy":    isNight ? "night-alt-partly-cloudy": "day-cloudy",
      "mostly-cloudy":    "cloudy",
      "cloudy":           "cloudy",
      "overcast":         "cloudy",
      "haze":             isNight ? "night-fog"              : "day-haze",
      "hazy":             isNight ? "night-fog"              : "day-haze",
      "light-rain":       "sprinkle",
      "windy":            "strong-wind",
      "fog":              "fog",
      "shower":           isNight ? "night-alt-showers"      : "day-showers",
      "showers":          isNight ? "night-alt-showers"      : "day-showers",
      "rain":             "rain",
      "dusty":            "dust",
      "dust":             "dust",
      "frost":            "snowflake-cold",
      "snow":             isNight ? "night-snow"             : "day-snow",
      "storm":            isNight ? "night-thunderstorm"     : "day-thunderstorm",
      "thunderstorm":     isNight ? "night-thunderstorm"     : "day-thunderstorm",
      "light-shower":     isNight ? "night-alt-sprinkle"     : "day-sprinkle",
      "light-showers":    isNight ? "night-alt-sprinkle"     : "day-sprinkle",
      "heavy-shower":     isNight ? "night-alt-rain"         : "day-rain",
      "heavy-showers":    isNight ? "night-alt-rain"         : "day-rain",
      "cyclone":          "hurricane",
      "tropical-cyclone": "hurricane"
    };

    return map[descriptor] || (isNight ? "night-clear" : "day-sunny");
  },

  getStyles: function () {
    return ["font-awesome.css", "weather-icons.css", "MMM-BOMWeather.css"];
  }
});
