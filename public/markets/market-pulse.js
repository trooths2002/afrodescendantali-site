(() => {
  const DATA_URL = "/markets/market-pulse-data.json";
  const API_BASE = "https://api.worldbank.org/v2";
  const FALLBACK_YEAR = "2025";

  const qs = (selector, root = document) => root.querySelector(selector);
  const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const finite = value => Number.isFinite(Number(value));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const formatNumber = value => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value);
  const formatPercent = value => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}`;
  const formatRefreshTime = () => new Intl.DateTimeFormat("en-KE", {
    timeZone: "Africa/Nairobi",
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date());

  async function fetchJson(url, timeoutMs = 7000) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function fetchIndicator(indicator) {
    const url = `${API_BASE}/country/ZAF;NGA;GHA;KEN;JAM/indicator/${indicator}?date=${FALLBACK_YEAR}&format=json&per_page=100`;
    const payload = await fetchJson(url);
    const rows = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
    return new Map(rows
      .filter(row => row && row.countryiso3code && finite(row.value))
      .map(row => [String(row.countryiso3code).toUpperCase(), Number(row.value)]));
  }

  function populationMean(values) {
    return values.reduce((total, value) => total + value, 0) / values.length;
  }

  function populationSd(values, mean) {
    return Math.sqrt(values.reduce((total, value) => total + ((value - mean) ** 2), 0) / values.length);
  }

  function renderMeta(mode, data) {
    const label = qs("#data-refresh-label");
    const badge = qs("#data-source-badge");
    const snapshot = qs("#data-snapshot-date");
    const note = qs("#data-snapshot-note");
    if (label) label.textContent = `${mode} · ${formatRefreshTime()} EAT`;
    if (badge) badge.textContent = mode === "World Bank API refreshed" ? "Open API · CC BY 4.0" : "Open snapshot · CC BY 4.0";
    if (snapshot) snapshot.textContent = `World Bank · ${data.marketSnapshotYear}`;
    if (note) note.textContent = `${mode}. Latest indicator observations are labelled by year; no exchange quote values are loaded.`;
  }

  function renderMarkets(data, mode) {
    const gdpValues = data.markets.map(market => Number(market.gdpGrowth));
    const inflationValues = data.markets.map(market => Number(market.inflation));
    const gdpMean = populationMean(gdpValues);
    const inflationMean = populationMean(inflationValues);
    const gdpSd = populationSd(gdpValues, gdpMean) || 1;
    const inflationSd = populationSd(inflationValues, inflationMean) || 1;

    data.markets.forEach(market => {
      const card = qs(`.pulse-score-card[data-market="${market.code}"]`);
      if (!card) return;
      const score = (0.6 * ((market.gdpGrowth - gdpMean) / gdpSd)) -
        (0.4 * ((market.inflation - inflationMean) / inflationSd));
      const direction = score >= 0 ? "positive" : "negative";
      const scoreNode = qs(".pulse-score-value", card);
      const stats = qsa(".pulse-score-stats strong", card);
      const bar = qs(".pulse-bar span", card);
      card.dataset.signal = direction;
      card.dataset.dataState = mode === "World Bank API refreshed" ? "refreshed" : "fallback";
      if (scoreNode) {
        scoreNode.classList.remove("positive", "negative");
        scoreNode.classList.add(direction);
        scoreNode.textContent = formatPercent(score);
      }
      if (stats[0]) stats[0].textContent = `${market.gdpGrowth.toFixed(2)}%`;
      if (stats[1]) stats[1].textContent = `${market.inflation.toFixed(2)}%`;
      if (bar) bar.style.width = `${Math.round(clamp(50 + (score * 27), 14, 86))}%`;
    });

    const gdpMeanNode = qs("#gdp-mean");
    const gdpSdNode = qs("#gdp-sd");
    const inflationMeanNode = qs("#inflation-mean");
    const inflationSdNode = qs("#inflation-sd");
    if (gdpMeanNode) gdpMeanNode.textContent = `${gdpMean.toFixed(3)}%`;
    if (gdpSdNode) gdpSdNode.textContent = gdpSd.toFixed(3);
    if (inflationMeanNode) inflationMeanNode.textContent = `${inflationMean.toFixed(3)}%`;
    if (inflationSdNode) inflationSdNode.textContent = inflationSd.toFixed(3);
  }

  function createCommodityCard(item) {
    const article = document.createElement("article");
    article.className = "commodity-card";
    article.dataset.commodity = item.id;

    const kicker = document.createElement("p");
    kicker.className = "commodity-kicker";
    kicker.textContent = "Monthly open-data snapshot";

    const title = document.createElement("h3");
    title.textContent = item.name;

    const value = document.createElement("strong");
    value.className = "commodity-value";
    value.textContent = `${item.unit} ${formatNumber(item.value)}`;

    const delta = document.createElement("span");
    delta.className = "commodity-change";
    const change = item.previous ? ((item.value - item.previous) / item.previous) * 100 : 0;
    delta.classList.add(change >= 0 ? "positive" : "negative");
    delta.textContent = `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}% vs Oct 2026`;

    const context = document.createElement("p");
    context.className = "commodity-context";
    context.textContent = item.context;

    article.append(kicker, title, value, delta, context);
    return article;
  }

  function renderCommodities(snapshot) {
    const grid = qs("[data-commodity-grid]");
    if (!grid || !snapshot || !Array.isArray(snapshot.items)) return;
    grid.replaceChildren(...snapshot.items.map(createCommodityCard));
    const asOf = qs("[data-commodity-as-of]");
    const release = qs("[data-commodity-release]");
    const source = qs("[data-commodity-source]");
    const license = qs("[data-commodity-license]");
    if (asOf) asOf.textContent = snapshot.asOf;
    if (release) release.textContent = `Release ${snapshot.releaseDate}`;
    if (source) {
      source.href = snapshot.sourceUrl;
      source.textContent = "World Bank Pink Sheet";
    }
    if (license) {
      license.href = snapshot.licenseUrl;
      license.textContent = "CC BY 4.0 dataset terms";
    }
  }

  async function load() {
    try {
      const data = await fetchJson(DATA_URL);
      let mode = "Snapshot fallback";
      renderMeta(mode, data);
      renderMarkets(data, mode);
      renderCommodities(data.commoditySnapshot);
      try {
        const [gdp, inflation] = await Promise.all([
          fetchIndicator(data.worldBank.indicators.gdpGrowth),
          fetchIndicator(data.worldBank.indicators.inflation)
        ]);
        const refreshed = data.markets.map(market => ({
          ...market,
          gdpGrowth: gdp.get(market.code),
          inflation: inflation.get(market.code)
        }));
        if (refreshed.every(market => finite(market.gdpGrowth) && finite(market.inflation))) {
          data.markets = refreshed;
          mode = "World Bank API refreshed";
        }
      } catch (error) {
        console.info("World Bank API refresh unavailable; using the attributed fallback snapshot.", error);
      }
      renderMeta(mode, data);
      renderMarkets(data, mode);
      renderCommodities(data.commoditySnapshot);
    } catch (error) {
      const label = qs("#data-refresh-label");
      if (label) label.textContent = "Open-data snapshot unavailable";
      console.error("Market Pulse open-data payload could not be loaded.", error);
    }
  }

  load();
})();
