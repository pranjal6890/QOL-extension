(() => {
  if (window.top !== window) return;

  const HEARTBEAT_INTERVAL_MS = 10_000;
  const pageToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let wasActive = false;
  let heartbeatTimer = 0;

  function sendActivity(active) {
    try {
      chrome.runtime
        .sendMessage({ type: "site-time:activity", active, pageToken })
        .catch(() => {});
    } catch {
      // The page can outlive an extension reload; refresh it to resume tracking.
    }
  }

  function stopTracking() {
    if (!wasActive) return;
    wasActive = false;
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = 0;
    sendActivity(false);
  }

  function updateActivity() {
    const active =
      document.visibilityState === "visible" && document.hasFocus();
    if (!active) {
      stopTracking();
      return;
    }

    wasActive = true;
    sendActivity(true);
    if (!heartbeatTimer) {
      heartbeatTimer = window.setInterval(
        updateActivity,
        HEARTBEAT_INTERVAL_MS,
      );
    }
  }

  window.addEventListener("focus", updateActivity);
  window.addEventListener("blur", stopTracking);
  window.addEventListener("pageshow", updateActivity);
  window.addEventListener("pagehide", stopTracking);
  document.addEventListener("visibilitychange", updateActivity);
  updateActivity();
  window.setTimeout(updateActivity, 250);
  window.setTimeout(updateActivity, 1000);
})();
