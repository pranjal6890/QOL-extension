const DEFAULT_SHORTCUTS = {
  increase: "Ctrl+Shift+ArrowUp",
  decrease: "Ctrl+Shift+ArrowDown",
};

const status = document.querySelector("#status");
const buttons = [...document.querySelectorAll(".shortcut")];
let shortcuts = { ...DEFAULT_SHORTCUTS };
let recordingAction = null;

function render() {
  for (const button of buttons) {
    const action = button.dataset.action;
    button.textContent =
      recordingAction === action ? "Press a shortcut…" : shortcuts[action];
    button.dataset.recording = String(recordingAction === action);
  }
}

function shortcutFromEvent(event) {
  if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) return null;
  const modifiers = [];
  if (event.ctrlKey) modifiers.push("Ctrl");
  if (event.altKey) modifiers.push("Alt");
  if (event.shiftKey) modifiers.push("Shift");
  if (event.metaKey) modifiers.push("Meta");
  if (!modifiers.length) return null;
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  if (["Escape", "Backspace", "Tab"].includes(key)) return null;
  return [...modifiers, key].join("+");
}

async function saveShortcuts() {
  await chrome.storage.local.set({ shortcuts });
  status.textContent = "Shortcuts saved";
  window.setTimeout(() => {
    status.textContent = "";
  }, 1800);
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    recordingAction = button.dataset.action;
    status.textContent = "Use a modifier key with another key";
    render();
  });
}

document.addEventListener(
  "keydown",
  async (event) => {
    if (!recordingAction) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      recordingAction = null;
      status.textContent = "Shortcut unchanged";
      render();
      return;
    }
    const shortcut = shortcutFromEvent(event);
    if (!shortcut) return;
    const otherAction =
      recordingAction === "increase" ? "decrease" : "increase";
    if (shortcuts[otherAction] === shortcut) {
      status.textContent = "That shortcut is already assigned";
      return;
    }
    shortcuts[recordingAction] = shortcut;
    recordingAction = null;
    render();
    try {
      await saveShortcuts();
    } catch {
      status.textContent = "Could not save shortcut settings";
    }
  },
  true,
);

chrome.storage.local
  .get("shortcuts")
  .then(({ shortcuts: stored }) => {
    if (stored) shortcuts = { ...DEFAULT_SHORTCUTS, ...stored };
    render();
  })
  .catch(() => {
    render();
    status.textContent = "Could not load shortcut settings";
  });

render();
