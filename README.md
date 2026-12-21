# Video Speed Controls

A Chrome Manifest V3 extension that adds a compact speed control to HTML5 videos. Each video has its own playback rate, clamped from 0.1x to 4x in 0.1x steps. Speeds are saved per page and media identity when those can be identified consistently.

## Install for development

1. Open `chrome://extensions` in Chrome.
2. Enable Developer mode.
3. Choose **Load unpacked** and select this folder.
4. Open the extension's **Details** page and choose **Extension options** to customize shortcuts.

The content script runs in matching pages and frames, including dynamically added videos. The overlay follows videos during scrolling and resizing, and is moved into fullscreen containers when the browser permits it. A browser does not render webpage overlays on top of a `<video>` element that itself is the fullscreen element; keyboard shortcuts continue to work in that case.

Shortcuts are handled by the webpage content script, so they apply while the page/frame has focus. They adjust the last hovered or interacted-with video, falling back to a playing video. Chrome's internal pages and protected media surfaces cannot be modified by extensions.
