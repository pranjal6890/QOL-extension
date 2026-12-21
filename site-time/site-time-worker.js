const DAILY_TOTALS_KEY = "siteTimeDailyTotals";
const LEGACY_TOTALS_KEY = "siteTimeTotals";
const STATE_KEY = "siteTimeState";
const MAX_HEARTBEAT_GAP_MS = 30_000;

let messageQueue = Promise.resolve();

function enqueue(operation) {
  const result = messageQueue.then(operation);
  messageQueue = result.catch(() => {});
  return result;
}

function getHostname(senderUrl) {
  try {
    const url = new URL(senderUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function localDateKey(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addElapsed(dailyTotals, state, now) {
  if (!state?.active || !state.site || !Number.isFinite(state.lastAt)) return;
  const elapsed = Math.max(
    0,
    Math.min(now - state.lastAt, MAX_HEARTBEAT_GAP_MS),
  );
  let cursor = now - elapsed;
  while (cursor < now) {
    const date = new Date(cursor);
    const nextMidnight = new Date(date);
    nextMidnight.setHours(24, 0, 0, 0);
    const segmentEnd = Math.min(now, nextMidnight.getTime());
    const dateKey = localDateKey(cursor);
    dailyTotals[dateKey] ||= {};
    dailyTotals[dateKey][state.site] =
      (dailyTotals[dateKey][state.site] || 0) + segmentEnd - cursor;
    cursor = segmentEnd;
  }
}

async function handleActivity(message, sender) {
  if (sender.frameId !== 0 || !sender.tab || sender.tab.incognito) return;
  if (typeof message.pageToken !== "string") return;

  const now = Date.now();
  const site = message.active
    ? getHostname(sender.url || sender.tab.url)
    : null;
  const { [DAILY_TOTALS_KEY]: savedTotals, [STATE_KEY]: savedState } =
    await chrome.storage.local.get([DAILY_TOTALS_KEY, STATE_KEY]);
  const dailyTotals =
    savedTotals && typeof savedTotals === "object" ? savedTotals : {};
  let state = savedState;

  addElapsed(dailyTotals, state, now);

  if (site) {
    state = {
      active: true,
      site,
      tabId: sender.tab.id,
      pageToken: message.pageToken,
      lastAt: now,
    };
  } else if (
    state?.active &&
    state.tabId === sender.tab.id &&
    state.pageToken === message.pageToken
  ) {
    state = null;
  } else if (state?.active) {
    state = { ...state, lastAt: now };
  }

  await chrome.storage.local.set({
    [DAILY_TOTALS_KEY]: dailyTotals,
    [STATE_KEY]: state,
  });
}

async function clearTotals() {
  const now = Date.now();
  const { [STATE_KEY]: state } = await chrome.storage.local.get(STATE_KEY);
  await chrome.storage.local.set({
    [DAILY_TOTALS_KEY]: {},
    [LEGACY_TOTALS_KEY]: {},
    [STATE_KEY]: state?.active ? { ...state, lastAt: now } : null,
  });
}

async function refreshTotals() {
  const now = Date.now();
  const { [DAILY_TOTALS_KEY]: savedTotals, [STATE_KEY]: savedState } =
    await chrome.storage.local.get([DAILY_TOTALS_KEY, STATE_KEY]);
  const dailyTotals =
    savedTotals && typeof savedTotals === "object" ? savedTotals : {};
  addElapsed(dailyTotals, savedState, now);
  const state = savedState?.active
    ? { ...savedState, lastAt: now }
    : savedState;
  await chrome.storage.local.set({
    [DAILY_TOTALS_KEY]: dailyTotals,
    [STATE_KEY]: state,
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  let operation;
  if (message?.type === "site-time:activity") {
    operation = () => handleActivity(message, sender);
  } else if (message?.type === "site-time:clear") {
    operation = clearTotals;
  } else if (message?.type === "site-time:refresh") {
    operation = refreshTotals;
  } else {
    return;
  }
  enqueue(operation).then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});
