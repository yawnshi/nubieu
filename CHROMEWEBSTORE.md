# Chrome Web Store Listing — Nubieu

> Last Updated: 2026-12-13

## Store Listing

**Extension Name** [REQUIRED]
Nubieu

**Short Description** [REQUIRED]
Switch between your most recently used tabs with keyboard shortcuts (Alt+Q / Alt+S). Fast, lightweight, and private by design.

**Detailed Description** [REQUIRED]
Jump effortlessly between your most recently used tabs in Chrome and Chromium-based browsers using simple keyboard shortcuts.

Key features:
Quick toggle between your last two tabs with Alt+Q, or tap rapidly to step further back
Cycle smoothly backward (Alt+S) and forward (Alt+Shift+S) through your recent tab stack
Switch strictly inside your current window anytime with Alt+Shift+Q
Choose whether switching spans all browser windows or stays inside your current window
Optionally return automatically to your last used tab whenever you close the active tab
Optional toolbar badge shows your position (#2, #3) while cycling
Choose whether clicking the toolbar icon opens the settings popup or triggers an instant quick switch
Customize commit delays and view your live shortcuts at a glance

How to use:
1. Install Nubieu and start switching immediately — no extra setup required.
2. Press Alt+Q to jump straight to your previous tab, or Alt+S / Alt+Shift+S to cycle through recent tabs.
3. Click the Nubieu toolbar icon to adjust scope, timing, or open Chrome's keyboard shortcut editor.

Private by design:
Nubieu works using temporary tab positions for your current session only. It never reads page URLs, page titles, or browsing history, and makes zero external network requests.

Open source:
View the source code or report issues at https://github.com/yawnshi/nubieu

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Switch between recently used open browser tabs using keyboard shortcuts.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-1-popup.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-2-options.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG | ✅ Ready | `store-assets/promo-tile-440x280.png` |

### Screenshot Notes
- Screenshot 1: Browser window showing the Nubieu popup open with recent tabs, active shortcuts, and quick settings.
- Screenshot 2: Nubieu Options page highlighting configurable switch scope, focus-on-close toggle, timing sliders, and privacy summary.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Stores user preferences (switch scope, commit timing delays, badge visibility, icon click behavior, focus-on-close option) and the temporary numeric recent-tab order for the current browser session so keyboard tab switching remains reliable even after background restarts. |

## Privacy & Data Use

### Data Collection

**Does the extension collect user data?** No

### Data Use Certification
- [x] Data is NOT sold to third parties
- [x] Data is NOT used for purposes unrelated to the extension's core functionality
- [x] Data is NOT used for creditworthiness or lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
https://dev.syamsulbahtiar.com/alpine/nubieu/privacy

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
Syamsul Bahtiar

**Contact Email** [REQUIRED]
*(Use your verified Chrome Web Store developer contact email)*

**Homepage URL** [RECOMMENDED]
https://dev.syamsulbahtiar.com/alpine/nubieu

**Support URL** [RECOMMENDED]
https://github.com/yawnshi/nubieu/issues

**Source Repository**
https://github.com/yawnshi/nubieu

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 1.0.0 | 2026-12-12 | Initial release of Nubieu with minimal-permission MRU switching, 4 keyboard commands, multi-window scope options, focus-MRU-on-close, and adaptive light/dark popup & options UI. | Draft |

## Review Notes

### Known Issues / Limitations
- Because Nubieu intentionally avoids requesting the `tabs` permission ("Read your browsing history"), the popup displays anonymous tab slots (`W1 · Tab 3`) rather than page titles or favicons.
- Keyboard shortcuts do not fire on restricted internal browser pages such as `chrome://extensions` due to Chromium security restrictions.
