const DAILY_TOTALS_KEY = "siteTimeDailyTotals";
const LEGACY_TOTALS_KEY = "siteTimeTotals";
const siteList = document.querySelector("#site-list");
const totalTime = document.querySelector("#total-time");
const emptyState = document.querySelector("#empty-state");
const clearButton = document.querySelector("#clear-data");
const periodLabel = document.querySelector("#period-label");
const monthControls = document.querySelector("#month-controls");
const monthPicker = document.querySelector("#month-picker");
const previousMonthButton = document.querySelector("#previous-month");
const nextMonthButton = document.querySelector("#next-month");
const allTimeButton = document.querySelector("#all-time");
const expandButton = document.querySelector("#expand-view");
const status = document.querySelector("#status");
const expandedView =
  new URLSearchParams(location.search).get("view") === "full";
const currentMonth = toMonthValue(new Date());
let selectedMonth = currentMonth;
let showAllTime = false;

document.body.classList.toggle("expanded", expandedView);
expandButton.hidden = expandedView;
monthPicker.value = selectedMonth;
monthPicker.max = currentMonth;

function toMonthValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonth(monthValue) {
  const [year, month] = monthValue.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, 1));
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

async function renderTotals() {
  const {
    [DAILY_TOTALS_KEY]: dailyTotals = {},
    [LEGACY_TOTALS_KEY]: legacyTotals = {},
  } = await chrome.storage.local.get([DAILY_TOTALS_KEY, LEGACY_TOTALS_KEY]);
  const totalsBySite = new Map();
  const addTotals = (totals) => {
    for (const [site, milliseconds] of Object.entries(totals || {})) {
      if (site && Number.isFinite(milliseconds) && milliseconds > 0) {
        totalsBySite.set(site, (totalsBySite.get(site) || 0) + milliseconds);
      }
    }
  };

  if (showAllTime) {
    for (const dailyTotalsForDate of Object.values(dailyTotals)) {
      addTotals(dailyTotalsForDate);
    }
    addTotals(legacyTotals);
    periodLabel.textContent = "All recorded time";
  } else {
    for (const [date, dailyTotalsForDate] of Object.entries(dailyTotals)) {
      if (date.startsWith(selectedMonth)) addTotals(dailyTotalsForDate);
    }
    periodLabel.textContent = formatMonth(selectedMonth);
  }

  const entries = [...totalsBySite.entries()]
    .filter(
      ([site, milliseconds]) =>
        site && Number.isFinite(milliseconds) && milliseconds > 0,
    )
    .sort((left, right) => right[1] - left[1]);

  const total = entries.reduce(
    (sum, [, milliseconds]) => sum + milliseconds,
    0,
  );
  totalTime.textContent = formatDuration(total);
  siteList.replaceChildren();
  emptyState.hidden = entries.length > 0;
  emptyState.textContent = showAllTime
    ? "No site time recorded yet."
    : `No site time recorded for ${formatMonth(selectedMonth)}.`;
  monthControls.hidden = showAllTime;
  allTimeButton.textContent = showAllTime ? "Month view" : "All time";
  nextMonthButton.disabled = selectedMonth >= currentMonth;

  for (const [site, milliseconds] of entries) {
    const row = document.createElement("li");
    row.className = "site-row";
    const name = document.createElement("span");
    name.className = "site-name";
    name.textContent = site;
    const time = document.createElement("span");
    time.className = "site-time";
    time.textContent = formatDuration(milliseconds);
    row.append(name, time);
    siteList.append(row);
  }
}

function shiftMonth(amount) {
  const [year, month] = selectedMonth.split("-").map(Number);
  selectedMonth = toMonthValue(new Date(year, month - 1 + amount, 1));
  monthPicker.value = selectedMonth;
  showAllTime = false;
  renderTotals();
}

previousMonthButton.addEventListener("click", () => shiftMonth(-1));
nextMonthButton.addEventListener("click", () => shiftMonth(1));
monthPicker.addEventListener("change", () => {
  if (!monthPicker.value) return;
  selectedMonth = monthPicker.value;
  showAllTime = false;
  renderTotals();
});
allTimeButton.addEventListener("click", () => {
  showAllTime = !showAllTime;
  renderTotals();
});

expandButton.addEventListener("click", () => {
  const dashboardUrl = new URL(chrome.runtime.getURL("site-time/tracker.html"));
  dashboardUrl.searchParams.set("view", "full");
  chrome.tabs.create({ url: dashboardUrl.href });
});

clearButton.addEventListener("click", async () => {
  clearButton.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: "site-time:clear" });
    await renderTotals();
    status.textContent = "History cleared";
  } catch {
    status.textContent = "Could not clear history";
  } finally {
    clearButton.disabled = false;
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (
    area === "local" &&
    (changes[DAILY_TOTALS_KEY] || changes[LEGACY_TOTALS_KEY])
  ) {
    renderTotals();
  }
});

renderTotals().catch(() => {
  emptyState.hidden = false;
  emptyState.textContent = "Could not load site history.";
});
