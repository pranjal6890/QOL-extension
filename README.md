# All-in-One

A Chrome Manifest V3 extension with independent HTML5 video speed controls and on-device website time tracking.

## Project layout

- `video-speed/` contains the video overlay and shortcut settings.
- `site-time/` contains website activity tracking and the usage popup.
- `manifest.json` stays at the project root and wires both features together.

Load the project root, which contains `manifest.json`; do not load either feature folder by itself.

Video speed is adjustable from 0.1x to 16x in 0.1x steps. The selected speed is saved per website origin and restored for its videos, including when a site switches to another video. Website time is counted while a regular HTTP or HTTPS page is visible and focused, grouped by hostname, and stored locally in Chrome extension storage. The popup opens to today's totals; choose a date to inspect another day, or select **All time** to see lifetime totals grouped by year and month. **Refresh** flushes the latest tracked interval. New usage is retained in daily records with no automatic expiry. Existing aggregate records remain included in all-time totals. History stays on this device until cleared or the extension is uninstalled; incognito browsing is excluded, and no browsing data is sent to a server.

The default video shortcuts are `D` to increase speed and `S` to decrease it. They can be changed from the extension's **Options** page.

## Install for development

1. Open `chrome://extensions` in Chrome.
2. Enable Developer mode.
3. Choose **Load unpacked** and select the project root folder containing `manifest.json`.
4. Refresh any website tabs that were already open when the extension was loaded.
5. Open the extension popup to review today's site-time totals. Use the date picker to browse another day, **All time** for the yearly/monthly lifetime breakdown, **Refresh** to flush the latest interval, or **Expand** to open the full-page dashboard. Open the extension's **Details** page and choose **Extension options** to customize speed shortcuts.

The content script runs in matching pages and frames, including dynamically added videos. The overlay follows videos during scrolling and resizing, and is moved into fullscreen containers when the browser permits it. A browser does not render webpage overlays on top of a `<video>` element that itself is the fullscreen element; keyboard shortcuts continue to work in that case.

Shortcuts are handled by the webpage content script, so they apply while the page/frame has focus. They adjust the last hovered or interacted-with video, falling back to a playing video. Chrome's internal pages and protected media surfaces cannot be modified by extensions.
