(() => {
  const MIN_RATE = 0.1;
  const MAX_RATE = 16;
  const STEP = 0.1;
  const CONTROL_HIDE_DELAY_MS = 5000;
  const KEY_REPEAT_DELAY_MS = 350;
  const KEY_REPEAT_INTERVAL_MS = 100;
  const SPEED_PREFIX = "video-speed:";
  const DEFAULT_SHORTCUTS = {
    increase: "D",
    decrease: "S",
  };
  const LEGACY_SHORTCUTS = {
    increase: "Ctrl+Shift+ArrowUp",
    decrease: "Ctrl+Shift+ArrowDown",
  };

  const records = new WeakMap();
  const activeVideos = new Set();
  let shortcuts = { ...DEFAULT_SHORTCUTS };
  let animationFrame = 0;
  let lastActiveVideo = null;
  let heldShortcutCode = "";
  let repeatDelayTimer = 0;
  let repeatIntervalTimer = 0;

  const style = document.createElement("style");
  style.textContent = `
    .controls {
      align-items: center;
      background:
        linear-gradient(145deg, rgba(170, 190, 205, 0.1), rgba(100, 120, 135, 0.025) 42%, rgba(12, 18, 25, 0.06)),
        rgba(28, 34, 42, 0.14);
      backdrop-filter: blur(10px) saturate(145%);
      border: 1px solid rgba(164, 184, 198, 0.2);
      border-radius: 9px;
      box-sizing: border-box;
      box-shadow: inset 0 1px 0 rgba(190, 205, 216, 0.12), 0 3px 12px rgba(0, 0, 0, 0.12);
      color: #fff;
      display: flex;
      font: 500 12px/1 system-ui, sans-serif;
      gap: 2px;
      height: 30px;
      opacity: 0;
      padding: 3px;
      pointer-events: none;
      transform: translateY(-2px);
      transition: opacity 130ms ease, transform 130ms ease;
      visibility: hidden;
      width: max-content;
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
      white-space: nowrap;
    }
    :host(.visible) .controls,
    .controls:hover {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
      visibility: visible;
    }
    button {
      align-items: center;
      background: transparent;
      border: 0;
      border-radius: 4px;
      color: inherit;
      cursor: pointer;
      display: inline-flex;
      font: inherit;
      height: 22px;
      justify-content: center;
      min-width: 24px;
      padding: 0 5px;
    }
    button:hover { background: rgba(255, 255, 255, 0.18); }
    button:focus-visible { outline: 2px solid #a7e6cb; outline-offset: 1px; }
    .rate { min-width: 34px; text-align: center; }
  `;

  function hashIdentity(identity) {
    let first = 0x811c9dc5;
    let second = 0x9e3779b9;
    for (let index = 0; index < identity.length; index += 1) {
      const code = identity.charCodeAt(index);
      first = Math.imul(first ^ code, 0x01000193);
      second = Math.imul(second ^ code, 0x85ebca6b);
    }
    return `${(first >>> 0).toString(16)}${(second >>> 0).toString(16)}`;
  }

  function stablePageUrl() {
    try {
      const url = new URL(location.href);
      url.hash = "";
      return url.href;
    } catch {
      return location.href;
    }
  }

  function videoIdentity(video) {
    const source =
      video.currentSrc ||
      video.src ||
      video.querySelector("source[src]")?.src ||
      "";
    const marker =
      video.dataset.videoId ||
      video.id ||
      source ||
      video.poster ||
      "unidentified";
    const sameMarker = [...document.querySelectorAll("video")].filter(
      (candidate) =>
        (candidate.dataset.videoId ||
          candidate.id ||
          candidate.currentSrc ||
          candidate.src ||
          candidate.poster ||
          "unidentified") === marker,
    );
    const occurrence = Math.max(0, sameMarker.indexOf(video));
    return `${stablePageUrl()}|${marker}|${occurrence}`;
  }

  function storageKey(identity) {
    return `${SPEED_PREFIX}${hashIdentity(identity)}`;
  }

  function formatRate(rate) {
    return `${Number(rate.toFixed(2))}x`;
  }

  function clampRate(rate) {
    return Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(rate * 100) / 100));
  }

  function resolveShortcuts(stored = {}) {
    const resolved = { ...DEFAULT_SHORTCUTS, ...stored };
    for (const action of Object.keys(DEFAULT_SHORTCUTS)) {
      if (resolved[action] === LEGACY_SHORTCUTS[action]) {
        resolved[action] = DEFAULT_SHORTCUTS[action];
      }
    }
    return resolved;
  }

  function setRate(record, rate, persist = true) {
    const nextRate = clampRate(rate);
    record.video.playbackRate = nextRate;
    record.rateLabel.textContent = formatRate(nextRate);
    record.userChanged = true;
    lastActiveVideo = record.video;
    record.showControls?.();
    if (persist) saveRate(record, nextRate);
  }

  function saveRate(record, rate) {
    const key = storageKey(record.identity);
    try {
      chrome.storage.local
        .set({ [key]: { identity: record.identity, rate } })
        .catch(() => {});
    } catch {
      // The page can outlive an extension reload; keep local playback controls working.
    }
  }

  async function restoreRate(record, identity = record.identity) {
    const key = storageKey(identity);
    try {
      const saved = (await chrome.storage.local.get(key))[key];
      if (saved?.identity === identity && Number.isFinite(saved.rate)) {
        record.identity = identity;
        if (!record.userChanged && record.video.isConnected) {
          record.video.playbackRate = clampRate(saved.rate);
          record.rateLabel.textContent = formatRate(record.video.playbackRate);
        }
      }
    } catch {
      // Storage can be unavailable in restricted frames; playback still works for this page.
    }
  }

  function createRecord(video) {
    if (records.has(video)) return records.get(video);

    const identity = videoIdentity(video);
    const host = document.createElement("div");
    host.className = "video-speed-control-host";
    const shadow = host.attachShadow({ mode: "open" });
    shadow.append(style.cloneNode(true));
    const controls = document.createElement("div");
    controls.className = "controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Video playback speed");

    const decrease = document.createElement("button");
    decrease.type = "button";
    decrease.textContent = "−";
    decrease.title = "Decrease speed by 0.1x";
    decrease.setAttribute("aria-label", "Decrease playback speed");
    const rateLabel = document.createElement("span");
    rateLabel.className = "rate";
    rateLabel.textContent = formatRate(video.playbackRate || 1);
    const increase = document.createElement("button");
    increase.type = "button";
    increase.textContent = "+";
    increase.title = "Increase speed by 0.1x";
    increase.setAttribute("aria-label", "Increase playback speed");
    controls.append(decrease, rateLabel, increase);
    shadow.append(controls);
    document.documentElement.append(host);

    const record = {
      video,
      host,
      controls,
      rateLabel,
      identity,
      userChanged: false,
      hoverTimer: 0,
    };
    records.set(video, record);
    activeVideos.add(record);

    const adjust = (direction) =>
      setRate(record, video.playbackRate + direction * STEP);
    for (const [button, direction] of [
      [decrease, -1],
      [increase, 1],
    ]) {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        adjust(direction);
      });
    }

    const show = () => {
      window.clearTimeout(record.hoverTimer);
      host.classList.add("visible");
      lastActiveVideo = video;
      hideSoon();
    };
    record.showControls = show;
    const hideSoon = () => {
      window.clearTimeout(record.hoverTimer);
      record.hoverTimer = window.setTimeout(() => {
        if (controls.matches(":hover")) {
          hideSoon();
          return;
        }
        host.classList.remove("visible");
      }, CONTROL_HIDE_DELAY_MS);
    };
    video.addEventListener("pointerenter", show);
    video.addEventListener("pointerleave", hideSoon);
    video.addEventListener(
      "pointerdown",
      () => {
        lastActiveVideo = video;
      },
      { passive: true },
    );
    controls.addEventListener("pointerenter", show);
    controls.addEventListener("pointerleave", hideSoon);
    video.addEventListener("play", () => {
      lastActiveVideo = video;
    });
    video.addEventListener("ratechange", () => {
      const rate = clampRate(video.playbackRate);
      if (rate !== video.playbackRate) video.playbackRate = rate;
      rateLabel.textContent = formatRate(rate);
      saveRate(record, rate);
    });
    video.addEventListener("loadedmetadata", () => {
      const nextIdentity = videoIdentity(video);
      if (nextIdentity !== record.identity) {
        record.identity = nextIdentity;
        if (!record.userChanged) restoreRate(record, nextIdentity);
      }
    });

    const initialRate = video.playbackRate;
    restoreRate(record).then(() => {
      if (!record.userChanged && video.playbackRate !== initialRate) {
        rateLabel.textContent = formatRate(video.playbackRate);
      }
    });
    schedulePositionUpdates();
    return record;
  }

  function positionRecord(record) {
    const { video, host } = record;
    const fullscreen = document.fullscreenElement;
    if (!video.isConnected || fullscreen === video) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const parent = fullscreen?.contains(video)
      ? fullscreen
      : document.documentElement;
    if (host.parentElement !== parent) parent.append(host);
    const rect = video.getBoundingClientRect();
    const visible =
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < innerHeight &&
      rect.left < innerWidth;
    host.hidden = !visible;
    if (visible) {
      host.style.setProperty(
        "left",
        `${Math.max(0, rect.left + 8)}px`,
        "important",
      );
      host.style.setProperty(
        "top",
        `${Math.max(0, rect.top + 8)}px`,
        "important",
      );
    }
  }

  function schedulePositionUpdates() {
    if (animationFrame) return;
    animationFrame = requestAnimationFrame(() => {
      animationFrame = 0;
      for (const record of activeVideos) {
        if (!record.video.isConnected) {
          record.host.remove();
          activeVideos.delete(record);
          if (lastActiveVideo === record.video) lastActiveVideo = null;
          continue;
        }
        positionRecord(record);
      }
    });
  }

  function scan(root = document) {
    if (root instanceof HTMLVideoElement) createRecord(root);
    root.querySelectorAll?.("video").forEach(createRecord);
  }

  function normalizeKey(event) {
    const parts = [];
    if (event.ctrlKey) parts.push("Ctrl");
    if (event.altKey) parts.push("Alt");
    if (event.shiftKey) parts.push("Shift");
    if (event.metaKey) parts.push("Meta");
    const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
    if (!["Control", "Alt", "Shift", "Meta"].includes(key)) parts.push(key);
    return parts.join("+");
  }

  function isEditable(target) {
    return (
      target instanceof Element &&
      Boolean(
        target.closest(
          "input, textarea, select, [contenteditable='true'], [role='textbox']",
        ),
      )
    );
  }

  function targetVideo(event) {
    const direct =
      event.target instanceof Element ? event.target.closest("video") : null;
    if (direct && records.has(direct)) return direct;
    if (lastActiveVideo?.isConnected) return lastActiveVideo;
    return (
      [...activeVideos].find(({ video }) => !video.paused && video.isConnected)
        ?.video || null
    );
  }

  function stopRateRepeat() {
    window.clearTimeout(repeatDelayTimer);
    window.clearInterval(repeatIntervalTimer);
    repeatDelayTimer = 0;
    repeatIntervalTimer = 0;
    heldShortcutCode = "";
  }

  document.addEventListener(
    "keydown",
    (event) => {
      if (isEditable(event.target)) {
        stopRateRepeat();
        return;
      }
      const key = normalizeKey(event);
      const direction =
        key === shortcuts.increase ? 1 : key === shortcuts.decrease ? -1 : 0;
      if (!direction) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const video = targetVideo(event);
      const record = video && records.get(video);
      if (!record) return;
      setRate(record, video.playbackRate + direction * STEP);
      stopRateRepeat();
      heldShortcutCode = event.code || key;
      repeatDelayTimer = window.setTimeout(() => {
        repeatIntervalTimer = window.setInterval(() => {
          if (!record.video.isConnected || isEditable(document.activeElement)) {
            stopRateRepeat();
            return;
          }
          setRate(record, record.video.playbackRate + direction * STEP);
        }, KEY_REPEAT_INTERVAL_MS);
      }, KEY_REPEAT_DELAY_MS);
    },
    true,
  );

  window.addEventListener(
    "keyup",
    (event) => {
      if (event.code === heldShortcutCode) stopRateRepeat();
    },
    true,
  );
  window.addEventListener("blur", stopRateRepeat);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopRateRepeat();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.shortcuts?.newValue) {
      shortcuts = resolveShortcuts(changes.shortcuts.newValue);
      chrome.storage.local.set({ shortcuts }).catch(() => {});
    }
  });
  chrome.storage.local
    .get("shortcuts")
    .then(({ shortcuts: stored }) => {
      if (stored) {
        shortcuts = resolveShortcuts(stored);
        chrome.storage.local.set({ shortcuts }).catch(() => {});
      }
    })
    .catch(() => {});

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "childList")
        mutation.addedNodes.forEach((node) => {
          if (node instanceof Element) scan(node);
        });
      if (
        mutation.type === "attributes" &&
        mutation.target instanceof HTMLVideoElement &&
        !records.has(mutation.target)
      ) {
        createRecord(mutation.target);
      }
    }
    schedulePositionUpdates();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["src", "poster"],
  });
  window.addEventListener("scroll", schedulePositionUpdates, true);
  window.addEventListener("resize", schedulePositionUpdates);
  document.addEventListener("fullscreenchange", schedulePositionUpdates);
  scan();
})();
