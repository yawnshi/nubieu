# Nubieu — Fast Last-Tab Switcher

**Nubieu** is a lightweight Manifest V3 Chrome & Chromium extension for jumping between your most recently used (MRU) tabs with keyboard shortcuts.

Designed for speed and simplicity, Nubieu runs with only the `"storage"` permission — keeping your browsing private while delivering resilient Manifest V3 session tracking, multi-window scope controls, and a clean popup & options UI.

- **Repository:** https://github.com/yawnshi/nubieu
- **Homepage:** https://dev.syamsulbahtiar.com/alpine/nubieu
- **Privacy Policy:** https://dev.syamsulbahtiar.com/alpine/nubieu/privacy

## Key Capabilities & Comparison

| Feature | `open-last-tab-chrome` | **Nubieu** |
|---|---|---|
| Permissions required | `"tabs"` + `"storage"` | **`"storage"` only** (no install warning) |
| Reads URLs or titles | Permission granted | **Never** (tab IDs only) |
| Survives MV3 service worker restarts | Partial / global timers | **Full** (`chrome.storage.session` + timestamp expiry + serialized event queue) |
| Multi-window focus tracking | Missing in `xordiv`; partial in `grouma` | **Full** + configurable All Windows vs Current Window scope |
| Current-window quick switch shortcut | No | **Yes** (`Alt+Shift+Q`) |
| Focus last used tab when closing active tab | No | **Optional toggle** (handles Chromium event ordering races) |
| Manual click during cycle cancellation | Overwrites MRU on timer | **Instant cancel** and promotes clicked tab |
| Prerendered tab replacement (`onReplaced`) | Not handled | **In-place rank preservation** |
| Popup & Options UI | None | **Adaptive light/dark popup + options page + live anonymous stack** |
| Toolbar icon click mode | Fixed to quick-switch | **Configurable** (Open Popup or Instant Quick Switch) |
| Automated unit & manifest tests | None | **Included (`node --test`)** |

## Default Keyboard Shortcuts

All shortcuts can be customized anytime at `chrome://extensions/shortcuts`:

- **`Alt + Q`** — Quick switch between your last used tabs (instant toggle between your 2 most recent tabs; rapid taps step further back).
- **`Alt + S`** — Cycle backward through your recent tab stack (with a comfortable commit window).
- **`Alt + Shift + S`** — Cycle forward (reverse direction) through your recent tab stack.
- **`Alt + Shift + Q`** — Quick switch strictly within the current window.

## Install Locally (Unpacked)

1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, `browser://extensions` in Yandex Browser).
2. Enable **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select this `nubieu` folder.
4. Press **`Alt + Q`** to jump between your last two tabs!

## Development, Tests & Packaging

Run unit tests and manifest/privacy static checks (requires Node.js 18+):

```powershell
node --test tests/mru-engine.test.mjs tests/manifest.test.mjs
```

Regenerate brand PNG icons (requires Python 3 + Pillow):

```powershell
python scripts/generate_icons.py
```

Build a clean Chrome Web Store `.zip` package:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/package.ps1
```

## Privacy

See [PRIVACY.md](PRIVACY.md). Nubieu declares only `"permissions": ["storage"]`, makes zero network requests, and never accesses page URLs, page titles, favicons, or browsing history.

## Acknowledgments

Nubieu is an independent, clean-room implementation inspired by the MRU keyboard-switching workflow pioneered and refined by:

- [`clut-chrome-extension`](https://github.com/harshayburadkar/clut-chrome-extension) — original MRU tab-switching concept and shortcut model.
- [`xordiv/open-last-tab-chrome`](https://github.com/xordiv/open-last-tab-chrome) — clean, analytics-free Open Last Tab implementation.
- [`grouma/open-last-tab-chrome`](https://github.com/grouma/open-last-tab-chrome) — Manifest V3 and window-focus improvements to Open Last Tab.
