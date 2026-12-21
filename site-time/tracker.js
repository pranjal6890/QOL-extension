const DAILY_TOTALS_KEY = "siteTimeDailyTotals";
const LEGACY_TOTALS_KEY = "siteTimeTotals";
const siteList = document.querySelector("#site-list");
const totalTime = document.querySelector("#total-time");
const emptyState = document.querySelector("#empty-state");
const clearButton = document.querySelector("#clear-data");
const periodLabel = document.querySelector("#period-label");
const dateControls = document.querySelector("#date-controls");
const datePicker = document.querySelector("#date-picker");
const previousDayButton = document.querySelector("#previous-day");
const nextDayButton = document.querySelector("#next-day");
const allTimeButton = document.querySelector("#all-time");
const expandButton = document.querySelector("#expand-view");
const refreshButton = document.querySelector("#refresh-data");
const status = document.querySelector("#status");
const expandedView =
  new URLSearchParams(location.search).get("view") === "full";
const today = toDateValue(new Date());
let selectedDate = today;
let showAllTime = false;

document.body.classList.toggle("expanded", expandedView);
expandButton.hidden = expandedView;
datePicker.value = selectedDate;
datePicker.max = today;

function toDateValue(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(dateValue) {
  const [year, month, day] = dateValue.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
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
  const addTotals = (totals, target = new Map()) => {
    for (const [site, milliseconds] of Object.entries(totals || {})) {
      if (site && Number.isFinite(milliseconds) && milliseconds > 0) {
        target.set(site, (target.get(site) || 0) + milliseconds);
      }
    }
    return target;
  };

  let total = 0;
  siteList.replaceChildren();
  if (showAllTime) {
    const months = new Map();
    for (const [date, dailyTotalsForDate] of Object.entries(dailyTotals).sort(
      ([left], [right]) => right.localeCompare(left),
    )) {
      const month = date.slice(0, 7);
      const sites = months.get(month) || new Map();
      addTotals(dailyTotalsForDate, sites);
      months.set(month, sites);
    }

    const years = new Map();
    for (const [month, sites] of months) {
      const year = month.slice(0, 4);
      const yearTotal = years.get(year) || new Map();
      for (const [site, milliseconds] of sites) {
        yearTotal.set(site, (yearTotal.get(site) || 0) + milliseconds);
        total += milliseconds;
      }
      years.set(year, yearTotal);
    }

    const legacySites = addTotals(legacyTotals);
    for (const [site, milliseconds] of legacySites) {
      total += milliseconds;
    }

    periodLabel.textContent = "All recorded time";
    for (const [year, yearSites] of years) {
      const yearTotal = [...yearSites.values()].reduce(
        (sum, value) => sum + value,
        0,
      );
      appendHeading(year, yearTotal, "year-heading");
      for (const [month, sites] of months) {
        if (!month.startsWith(year)) continue;
        const monthTotal = [...sites.values()].reduce(
          (sum, value) => sum + value,
          0,
        );
        appendHeading(formatMonth(month), monthTotal, "month-heading");
        appendSiteRows(sites);
      }
    }
    if (legacySites.size) {
      const legacyTotal = [...legacySites.values()].reduce(
        (sum, value) => sum + value,
        0,
      );
      appendHeading("Earlier saved totals", legacyTotal, "year-heading");
      appendSiteRows(legacySites);
    }
  } else {
    const selectedTotals = addTotals(dailyTotals[selectedDate]);
    total = [...selectedTotals.values()].reduce((sum, value) => sum + value, 0);
    periodLabel.textContent = formatDate(selectedDate);
    appendSiteRows(selectedTotals);
  }

  totalTime.textContent = formatDuration(total);
  emptyState.hidden = total > 0;
  emptyState.textContent = showAllTime
    ? "No site time recorded yet."
    : `No site time recorded for ${formatDate(selectedDate)}.`;
  dateControls.hidden = showAllTime;
  allTimeButton.textContent = showAllTime ? "Daily view" : "All time";
  nextDayButton.disabled = selectedDate >= today;
  status.textContent = `Updated ${new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date())}`;
}

function appendHeading(label, milliseconds, className) {
  const heading = document.createElement("li");
  heading.className = className;
  const name = document.createElement("span");
  name.textContent = label;
  const time = document.createElement("span");
  time.textContent = formatDuration(milliseconds);
  heading.append(name, time);
  siteList.append(heading);
}

function appendSiteRows(sites) {
  const entries = [...sites.entries()].sort(
    (left, right) => right[1] - left[1],
  );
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

function shiftDay(amount) {
  const [year, month, day] = selectedDate.split("-").map(Number);
  selectedDate = toDateValue(new Date(year, month - 1, day + amount));
  datePicker.value = selectedDate;
  showAllTime = false;
  renderTotals();
}

previousDayButton.addEventListener("click", () => shiftDay(-1));
nextDayButton.addEventListener("click", () => shiftDay(1));
datePicker.addEventListener("change", () => {
  if (!datePicker.value) return;
  selectedDate = datePicker.value;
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

refreshButton.addEventListener("click", async () => {
  refreshButton.disabled = true;
  try {
    await chrome.runtime.sendMessage({ type: "site-time:refresh" });
    await renderTotals();
  } catch {
    status.textContent = "Could not refresh site time";
  } finally {
    refreshButton.disabled = false;
  }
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
