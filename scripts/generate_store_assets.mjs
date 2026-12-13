import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'store-assets');
const UI_CSS = fs.readFileSync(path.join(ROOT, 'src/shared/ui.css'), 'utf8');

const ICON_32_DATA = `data:image/png;base64,${fs
  .readFileSync(path.join(ROOT, 'icons/icon-32.png'))
  .toString('base64')}`;
const ICON_48_DATA = `data:image/png;base64,${fs
  .readFileSync(path.join(ROOT, 'icons/icon-48.png'))
  .toString('base64')}`;
const ICON_128_DATA = `data:image/png;base64,${fs
  .readFileSync(path.join(ROOT, 'icons/icon-128.png'))
  .toString('base64')}`;

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowser() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('Could not find Chrome or Edge executable for headless screenshot rendering.');
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

const SHARED_STAGE_CSS = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #05070d;
    color: #eaf0f8;
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Inter, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .stage {
    position: relative;
    width: 1280px;
    height: 800px;
    display: grid;
    grid-template-columns: 1fr 480px;
    align-items: center;
    gap: 48px;
    padding: 56px 68px;
    overflow: hidden;
    background:
      radial-gradient(62% 72% at 18% 22%, rgba(79, 70, 229, 0.28), transparent 65%),
      radial-gradient(50% 60% at 82% 82%, rgba(56, 189, 248, 0.20), transparent 68%),
      #05070d;
  }
  .stage::before {
    content: '';
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(to right, rgba(255, 255, 255, 0.045) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
    background-size: 48px 48px;
    mask-image: radial-gradient(110% 90% at 35% 40%, #000 35%, transparent 85%);
    pointer-events: none;
  }
  .left {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 26px;
    padding-right: 12px;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #94a3b8;
  }
  .eyebrow-line {
    width: 28px;
    height: 2px;
    background: linear-gradient(90deg, #38bdf8, #6366f1);
    border-radius: 2px;
  }
  .hero-brand {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .hero-brand img {
    width: 52px;
    height: 52px;
    border-radius: 13px;
    box-shadow: 0 10px 28px rgba(79, 70, 229, 0.4);
  }
  .hero-brand-name {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #f8fafc;
  }
  .headline {
    margin: 0;
    font-size: 52px;
    line-height: 1.06;
    letter-spacing: -0.03em;
    font-weight: 700;
    color: #f8fafc;
  }
  .headline .accent {
    background: linear-gradient(95deg, #818cf8 10%, #38bdf8 90%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .lead {
    margin: 0;
    font-size: 18px;
    line-height: 1.55;
    color: #94a3b8;
    max-width: 540px;
  }
  .key-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .key-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 13px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(148, 163, 184, 0.2);
    font-size: 13px;
    color: #cbd5e1;
  }
  .key-pill kbd {
    padding: 2px 7px;
    border-radius: 5px;
    background: #1e293b;
    border: 1px solid rgba(148, 163, 184, 0.35);
    color: #f8fafc;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    font-weight: 600;
  }
  .bullets {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .bullets li {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 15px;
    color: #cbd5e1;
  }
  .bullet-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: linear-gradient(135deg, #6366f1, #38bdf8);
    flex-shrink: 0;
  }
  .right {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .chrome-mock {
    width: 440px;
    border-radius: 16px;
    background: #111827;
    border: 1px solid rgba(148, 163, 184, 0.24);
    box-shadow: 0 30px 70px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.04);
    overflow: hidden;
  }
  .chrome-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: #1f2937;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  }
  .chrome-dots {
    display: flex;
    gap: 6px;
  }
  .chrome-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #475569;
  }
  .chrome-address {
    flex: 1;
    margin: 0 12px;
    padding: 4px 10px;
    border-radius: 999px;
    background: #111827;
    color: #94a3b8;
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  .chrome-ext-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: rgba(99, 102, 241, 0.25);
    border: 1px solid rgba(129, 140, 248, 0.5);
  }
  .chrome-ext-btn img {
    width: 18px;
    height: 18px;
    border-radius: 4px;
  }
  .popup-frame {
    padding: 14px 18px 18px;
    background: #0b1020;
    display: flex;
    justify-content: center;
  }
  .popup-shell {
    width: 356px;
    border-radius: 12px;
    background: #0b1020;
    border: 1px solid rgba(148, 163, 184, 0.22);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.55);
    overflow: hidden;
  }
  /* Force dark theme tokens explicitly inside embedded Nubieu UI */
  .nubieu-ui {
    --bg: #0b1020;
    --surface: #131a2e;
    --surface-subtle: #1a233d;
    --border: rgba(148, 163, 184, 0.18);
    --text: #f1f5f9;
    --muted: #94a3b8;
    --accent: #6366f1;
    --accent-hover: #818cf8;
    --accent-text: #ffffff;
    --accent-soft: rgba(99, 102, 241, 0.16);
    --kbd-bg: #1e293b;
    --kbd-border: rgba(148, 163, 184, 0.3);
    background: var(--bg);
    color: var(--text);
    font-size: 12.5px;
  }
  .nubieu-ui .app {
    padding: 12px;
    gap: 9px;
  }
  .nubieu-ui .card {
    padding: 9px 11px;
    gap: 7px;
  }
  .nubieu-ui .settings-group {
    gap: 7px;
  }
  .modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    background: #182032;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
    font-size: 14px;
    font-weight: 600;
    color: #f1f5f9;
  }
  .modal-header-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .modal-header-left img {
    width: 22px;
    height: 22px;
    border-radius: 5px;
  }
  .modal-close {
    color: #94a3b8;
    font-size: 16px;
    line-height: 1;
  }
`;

function buildScreenshot1Html() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>${UI_CSS}</style>
  <style>${SHARED_STAGE_CSS}</style>
</head>
<body>
  <div class="stage">
    <div class="left">
      <div class="hero-brand">
        <img src="${ICON_128_DATA}" alt="Nubieu">
        <span class="hero-brand-name">Nubieu</span>
      </div>
      <div class="eyebrow">
        <span class="eyebrow-line"></span>
        Chrome Extension · MRU Tab Switcher
      </div>
      <h1 class="headline">
        Jump back to your<br>
        <span class="accent">last tab. Instantly.</span>
      </h1>
      <p class="lead">
        Toggle between your most recently used tabs with crisp keyboard shortcuts across one window or all open windows.
      </p>
      <div class="key-pills">
        <span class="key-pill"><kbd>Alt+Q</kbd> Quick switch</span>
        <span class="key-pill"><kbd>Alt+S</kbd> Cycle back</span>
        <span class="key-pill"><kbd>Alt+Shift+S</kbd> Cycle forward</span>
        <span class="key-pill"><kbd>Alt+Shift+Q</kbd> Current window</span>
      </div>
      <ul class="bullets">
        <li><span class="bullet-dot"></span>Instant A ↔ B toggle or smooth MRU stack cycling</li>
        <li><span class="bullet-dot"></span>Works across all windows or inside your active window</li>
        <li><span class="bullet-dot"></span>Private by design — runs with storage permission only</li>
      </ul>
    </div>

    <div class="right">
      <div class="chrome-mock">
        <div class="chrome-bar">
          <div class="chrome-dots">
            <span class="chrome-dot"></span>
            <span class="chrome-dot"></span>
            <span class="chrome-dot"></span>
          </div>
          <div class="chrome-address">chrome://extensions</div>
          <div class="chrome-ext-btn">
            <img src="${ICON_32_DATA}" alt="Nubieu">
          </div>
        </div>
        <div class="popup-frame">
          <div class="popup-shell nubieu-ui">
            <main class="app">
              <header class="header">
                <div class="brand">
                  <img class="brand-icon" src="${ICON_32_DATA}" width="26" height="26" alt="Nubieu">
                  <h1 class="brand-title">Nubieu <span class="version">v1.0.0</span></h1>
                </div>
              </header>

              <div class="actions-row">
                <button type="button" class="btn btn-primary">Switch to Last Tab</button>
                <button type="button" class="btn btn-secondary">Shortcuts</button>
              </div>

              <section class="card">
                <div class="card-header">
                  <h2 class="card-title">Recent Tabs</h2>
                  <span class="card-meta">8 tabs · 2 windows</span>
                </div>
                <div class="stack-list">
                  <button type="button" class="stack-item is-active">
                    <span class="stack-left"><span class="stack-rank">#1</span><span>Active · W1 · Tab 4</span></span>
                    <span class="stack-badges"><span class="tag">Pinned</span></span>
                  </button>
                  <button type="button" class="stack-item">
                    <span class="stack-left"><span class="stack-rank">#2</span><span>Last · W1 · Tab 2</span></span>
                    <span class="stack-badges"></span>
                  </button>
                  <button type="button" class="stack-item">
                    <span class="stack-left"><span class="stack-rank">#3</span><span>Recent · W2 · Tab 1</span></span>
                    <span class="stack-badges"><span class="tag">Audio</span></span>
                  </button>
                  <button type="button" class="stack-item">
                    <span class="stack-left"><span class="stack-rank">#4</span><span>Recent · W1 · Tab 7</span></span>
                    <span class="stack-badges"></span>
                  </button>
                </div>
              </section>

              <section class="card">
                <div class="card-header">
                  <h2 class="card-title">Keyboard Shortcuts</h2>
                </div>
                <div class="shortcut-list">
                  <div class="shortcut-row"><span class="shortcut-label">Quick switch</span><kbd>Alt+Q</kbd></div>
                  <div class="shortcut-row"><span class="shortcut-label">Cycle backward</span><kbd>Alt+S</kbd></div>
                  <div class="shortcut-row"><span class="shortcut-label">Cycle forward</span><kbd>Alt+Shift+S</kbd></div>
                  <div class="shortcut-row"><span class="shortcut-label">Current window switch</span><kbd>Alt+Shift+Q</kbd></div>
                </div>
              </section>

              <section class="card">
                <div class="card-header">
                  <h2 class="card-title">Settings</h2>
                </div>
                <div class="settings-group">
                  <div class="field-row">
                    <span class="field-title">Switch scope</span>
                    <select class="control-select"><option selected>All Windows</option></select>
                  </div>
                  <div class="field-row">
                    <span class="field-title">Toolbar icon click</span>
                    <select class="control-select"><option selected>Open Popup</option></select>
                  </div>
                  <label class="checkbox-row">
                    <span class="field-title">Focus last used tab on close</span>
                    <input type="checkbox" checked>
                  </label>
                  <label class="checkbox-row">
                    <span class="field-title">Show cycle position badge</span>
                    <input type="checkbox" checked>
                  </label>
                </div>
              </section>
            </main>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildScreenshot2Html() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>${UI_CSS}</style>
  <style>${SHARED_STAGE_CSS}
    .stage {
      grid-template-columns: 1fr 520px;
    }
    .chrome-mock.options-mock {
      width: 492px;
    }
    .options-body {
      padding: 14px 18px 18px;
      background: #0b1020;
    }
  </style>
</head>
<body>
  <div class="stage">
    <div class="left">
      <div class="hero-brand">
        <img src="${ICON_128_DATA}" alt="Nubieu">
        <span class="hero-brand-name">Nubieu</span>
      </div>
      <div class="eyebrow">
        <span class="eyebrow-line"></span>
        Customizable Behavior &amp; Timing
      </div>
      <h1 class="headline">
        Tuned to how<br>
        <span class="accent">you browse.</span>
      </h1>
      <p class="lead">
        Customize switch scope, commit delays, icon click behavior, and automatic MRU fallback when closing tabs — all synced across your Chrome profile.
      </p>
      <ul class="bullets">
        <li><span class="bullet-dot"></span>View active shortcuts and customize bindings in one click</li>
        <li><span class="bullet-dot"></span>Optionally jump back to your last used tab when closing a tab</li>
        <li><span class="bullet-dot"></span>Fine-tune quick-switch (100–800 ms) and cycle (500–3000 ms) delays</li>
        <li><span class="bullet-dot"></span>Zero analytics, zero network calls, zero browsing-history access</li>
      </ul>
    </div>

    <div class="right">
      <div class="chrome-mock options-mock">
        <div class="modal-header">
          <div class="modal-header-left">
            <img src="${ICON_48_DATA}" alt="Nubieu">
            <span>Nubieu</span>
          </div>
          <span class="modal-close">✕</span>
        </div>
        <div class="options-body nubieu-ui">
          <main class="app" style="padding:0; gap:11px;">
            <header class="header">
              <div class="brand">
                <img class="brand-icon" src="${ICON_48_DATA}" width="28" height="28" alt="Nubieu">
                <h1 class="brand-title">Nubieu Options <span class="version">v1.0.0</span></h1>
              </div>
            </header>

            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Keyboard Shortcuts</h2>
                <button type="button" class="btn btn-secondary" style="padding:5px 10px; font-size:12px;">Customize</button>
              </div>
              <div class="shortcut-list">
                <div class="shortcut-row"><span class="shortcut-label">Quick switch to last used tab</span><kbd>Alt+Q</kbd></div>
                <div class="shortcut-row"><span class="shortcut-label">Cycle backward through recent tabs</span><kbd>Alt+S</kbd></div>
                <div class="shortcut-row"><span class="shortcut-label">Cycle forward through recent tabs</span><kbd>Alt+Shift+S</kbd></div>
                <div class="shortcut-row"><span class="shortcut-label">Quick switch within current window</span><kbd>Alt+Shift+Q</kbd></div>
              </div>
            </section>

            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Behavior &amp; Timing</h2>
              </div>
              <div class="settings-group">
                <div class="field-row">
                  <span class="field-title">Default switch scope</span>
                  <select class="control-select"><option selected>All Windows</option></select>
                </div>
                <div class="field-row">
                  <span class="field-title">Toolbar icon click</span>
                  <select class="control-select"><option selected>Open Popup</option></select>
                </div>
                <label class="checkbox-row">
                  <span class="field-title">Focus last used tab when closing active tab</span>
                  <input type="checkbox" checked>
                </label>
                <label class="checkbox-row">
                  <span class="field-title">Show cycle position badge</span>
                  <input type="checkbox" checked>
                </label>
                <label class="checkbox-row">
                  <span class="field-title">Include popup &amp; app windows</span>
                  <input type="checkbox">
                </label>
                <div class="range-field">
                  <div class="range-header">
                    <span class="field-title">Quick switch commit delay</span>
                    <span class="range-value">250 ms</span>
                  </div>
                  <input type="range" min="100" max="800" step="50" value="250">
                </div>
                <div class="range-field">
                  <div class="range-header">
                    <span class="field-title">Cycle commit delay</span>
                    <span class="range-value">1500 ms</span>
                  </div>
                  <input type="range" min="500" max="3000" step="100" value="1500">
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Privacy</h2>
              </div>
              <ul class="privacy-list" style="font-size:11.5px; gap:4px;">
                <li><strong>Minimal permissions:</strong> Only uses browser storage — never reads URLs, titles, or history.</li>
                <li><strong>Session-only order:</strong> Temporary tab positions clear automatically when Chrome closes.</li>
              </ul>
            </section>
          </main>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildPromoTileHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 440px;
      height: 280px;
      overflow: hidden;
      background: #05070d;
      color: #f8fafc;
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Inter, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .tile {
      position: relative;
      width: 440px;
      height: 280px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 14px;
      padding: 24px;
      background:
        radial-gradient(85% 85% at 20% 15%, rgba(79, 70, 229, 0.42), transparent 65%),
        radial-gradient(75% 75% at 85% 85%, rgba(56, 189, 248, 0.28), transparent 65%),
        #05070d;
    }
    .tile::before {
      content: '';
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.05) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.05) 1px, transparent 1px);
      background-size: 32px 32px;
      mask-image: radial-gradient(95% 95% at 50% 45%, #000 35%, transparent 88%);
      pointer-events: none;
    }
    .icon {
      position: relative;
      z-index: 2;
      width: 72px;
      height: 72px;
      border-radius: 18px;
      box-shadow: 0 14px 36px rgba(79, 70, 229, 0.48);
    }
    .text {
      position: relative;
      z-index: 2;
      text-align: center;
    }
    h1 {
      margin: 0;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.025em;
      line-height: 1.1;
    }
    p {
      margin: 5px 0 0;
      font-size: 13.5px;
      color: #94a3b8;
    }
    .keys {
      position: relative;
      z-index: 2;
      display: flex;
      gap: 8px;
    }
    kbd {
      padding: 4px 10px;
      border-radius: 7px;
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(148, 163, 184, 0.35);
      color: #e2e8f0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="tile">
    <img class="icon" src="${ICON_128_DATA}" alt="Nubieu">
    <div class="text">
      <h1>Nubieu</h1>
      <p>Fast Last-Tab Switcher</p>
    </div>
    <div class="keys">
      <kbd>Alt+Q</kbd>
      <kbd>Alt+S</kbd>
      <kbd>Alt+Shift+Q</kbd>
    </div>
  </div>
</body>
</html>`;
}

function renderAsset(browserPath, html, outPath, width, height) {
  const tmpHtml = path.join(os.tmpdir(), `nubieu-asset-${Date.now()}-${Math.random().toString(16).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  try {
    execFileSync(
      browserPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--window-size=${width},${height}`,
        `--screenshot=${outPath}`,
        pathToFileURL(tmpHtml).href,
      ],
      { stdio: 'pipe' }
    );
  } finally {
    if (fs.existsSync(tmpHtml)) {
      fs.unlinkSync(tmpHtml);
    }
  }

  const dims = readPngDimensions(outPath);
  if (dims.width !== width || dims.height !== height) {
    throw new Error(
      `Dimension mismatch for ${path.basename(outPath)}: expected ${width}x${height}, got ${dims.width}x${dims.height}`
    );
  }
  console.log(`Generated ${path.basename(outPath)} (${dims.width}x${dims.height})`);
}

function main() {
  const browser = findBrowser();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  renderAsset(
    browser,
    buildScreenshot1Html(),
    path.join(OUT_DIR, 'screenshot-1-popup.png'),
    1280,
    800
  );
  renderAsset(
    browser,
    buildScreenshot2Html(),
    path.join(OUT_DIR, 'screenshot-2-options.png'),
    1280,
    800
  );
  renderAsset(
    browser,
    buildPromoTileHtml(),
    path.join(OUT_DIR, 'promo-tile-440x280.png'),
    440,
    280
  );
}

main();
