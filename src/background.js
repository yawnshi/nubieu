import {
  COMMAND_SPEC,
  advanceSwitchSession,
  commitIfSessionExpired,
  createInitialState,
  filterCandidates,
  handleTabActivated,
  handleTabCreated,
  handleTabRemoved,
  handleTabReplaced,
  normalizeState,
  reconcileMru,
  skipInvalidSwitchTarget,
} from './mru-engine.js';
import {
  SETTINGS_STORAGE_KEY,
  loadSettings,
  normalizeSettings,
  resetSettings,
  saveSettings,
} from './shared/settings.js';

const SESSION_STATE_KEY = 'nubieu_state';
const POPUP_PATH = 'src/popup/popup.html';
const BADGE_BG_COLOR = '#4F46E5';
const BADGE_TEXT_COLOR = '#FFFFFF';

// Only holds the serialized promise tail and sub-second commit timer handle.
// All actual extension state lives in chrome.storage.session / chrome.storage.sync.
let queueTail = Promise.resolve();
let commitTimerId = null;

function enqueue(task) {
  const next = queueTail.then(task, task);
  queueTail = next.catch((err) => {
    console.warn('[Nubieu] Queued task error:', err);
  });
  return next;
}

function getSessionArea() {
  if (chrome.storage && chrome.storage.session) {
    return chrome.storage.session;
  }
  return chrome.storage.local;
}

async function readSessionState() {
  try {
    const area = getSessionArea();
    const stored = await area.get(SESSION_STATE_KEY);
    if (!stored || !stored[SESSION_STATE_KEY]) {
      return null;
    }
    return normalizeState(stored[SESSION_STATE_KEY]);
  } catch (err) {
    console.warn('[Nubieu] Failed to read session state:', err);
    return null;
  }
}

async function writeSessionState(state) {
  try {
    const area = getSessionArea();
    await area.set({ [SESSION_STATE_KEY]: state });
  } catch (err) {
    console.warn('[Nubieu] Failed to write session state:', err);
  }
}

async function getWindowSnapshot() {
  let windows = [];
  try {
    windows = await chrome.windows.getAll({ populate: true });
  } catch (err) {
    console.warn('[Nubieu] windows.getAll failed:', err);
    return { windows: [], tabs: [], tabMap: new Map(), windowTypes: new Map(), focusedWindowId: null };
  }

  let focusedWindowId = null;
  try {
    const focused = await chrome.windows.getLastFocused();
    if (focused && typeof focused.id === 'number' && focused.id !== chrome.windows.WINDOW_ID_NONE) {
      focusedWindowId = focused.id;
    }
  } catch {
    const fallbackFocused = windows.find((w) => w.focused);
    focusedWindowId = fallbackFocused ? fallbackFocused.id : null;
  }

  const tabs = [];
  const tabMap = new Map();
  const windowTypes = new Map();

  for (const win of windows) {
    if (typeof win.id === 'number') {
      windowTypes.set(win.id, win.type || 'normal');
    }
    for (const tab of win.tabs || []) {
      if (typeof tab.id === 'number') {
        tabs.push(tab);
        tabMap.set(tab.id, tab);
      }
    }
  }

  return { windows, tabs, tabMap, windowTypes, focusedWindowId };
}

async function ensureStateInitialized() {
  const existing = await readSessionState();
  if (existing && existing.mru.length > 0) {
    return existing;
  }
  const snapshot = await getWindowSnapshot();
  const initial = createInitialState();
  initial.mru = reconcileMru(existing ? existing.mru : [], snapshot.tabs, snapshot.focusedWindowId);
  await writeSessionState(initial);
  return initial;
}

async function syncActionPopup(settings) {
  try {
    const popup = settings.iconAction === 'quick_switch' ? '' : POPUP_PATH;
    await chrome.action.setPopup({ popup });
  } catch (err) {
    console.warn('[Nubieu] Failed to sync action popup:', err);
  }
}

async function updateBadge(text, settings) {
  try {
    const badgeText = settings && settings.showBadge ? text : '';
    await chrome.action.setBadgeText({ text: badgeText });
    if (badgeText) {
      await chrome.action.setBadgeBackgroundColor({ color: BADGE_BG_COLOR });
      if (chrome.action.setBadgeTextColor) {
        await chrome.action.setBadgeTextColor({ color: BADGE_TEXT_COLOR });
      }
    }
  } catch (err) {
    console.warn('[Nubieu] Failed to update badge:', err);
  }
}

function scheduleCommitTimer(timeoutMs) {
  if (commitTimerId !== null) {
    clearTimeout(commitTimerId);
    commitTimerId = null;
  }
  if (timeoutMs <= 0) {
    return;
  }
  commitTimerId = setTimeout(() => {
    commitTimerId = null;
    void enqueue(async () => {
      const [state, settings] = await Promise.all([ensureStateInitialized(), loadSettings()]);
      const { state: nextState, committed } = commitIfSessionExpired(state, Date.now());
      if (committed) {
        await writeSessionState(nextState);
        await updateBadge('', settings);
      } else if (nextState.switchSession) {
        const remaining = Math.max(20, nextState.switchSession.expiresAt - Date.now() + 15);
        scheduleCommitTimer(remaining);
      }
    });
  }, timeoutMs + 15);
}

async function activateTabSafely(targetTabId, currentWindowId, switchSession = null) {
  let tab = null;
  try {
    tab = await chrome.tabs.get(targetTabId);
  } catch {
    return { ok: false, tab: null };
  }
  if (!tab || typeof tab.id !== 'number') {
    return { ok: false, tab: null };
  }

  if (switchSession) {
    switchSession.expectedWindowId = tab.windowId;
  }

  try {
    // Activate tab first so window focus events already see targetTabId active.
    await chrome.tabs.update(tab.id, { active: true });
    if (typeof tab.windowId === 'number' && tab.windowId !== currentWindowId) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return { ok: true, tab };
  } catch {
    return { ok: false, tab: null };
  }
}

async function runSwitchCommand(command) {
  const spec = COMMAND_SPEC[command];
  if (!spec) {
    return { switched: false };
  }

  const [rawState, settings, snapshot] = await Promise.all([
    ensureStateInitialized(),
    loadSettings(),
    getWindowSnapshot(),
  ]);

  let state = rawState;
  const now = Date.now();
  const effectiveScope = spec.scopeOverride || settings.scope;
  const scopeKey =
    effectiveScope === 'window'
      ? `window:${snapshot.focusedWindowId ?? 'none'}`
      : 'all';

  // Keep MRU reconciled with currently open tabs when no unexpired session is active.
  if (!state.switchSession || now >= state.switchSession.expiresAt) {
    const expiredResult = commitIfSessionExpired(state, now);
    state = expiredResult.state;
    state = {
      ...state,
      mru: reconcileMru(state.mru, snapshot.tabs, snapshot.focusedWindowId),
    };
  }

  const candidates = filterCandidates(state.mru, snapshot.tabMap, {
    scope: effectiveScope,
    currentWindowId: snapshot.focusedWindowId,
    includeNonNormalWindows: settings.includeNonNormalWindows,
    windowTypes: snapshot.windowTypes,
  });

  let step = advanceSwitchSession(state, {
    command,
    candidates,
    scopeKey,
    now,
    fastTimeoutMs: settings.fastTimeoutMs,
    slowTimeoutMs: settings.slowTimeoutMs,
  });

  state = step.state;
  let attempts = 0;
  const maxAttempts = Math.max(1, candidates.length);

  while (step.targetTabId !== null && attempts < maxAttempts) {
    attempts += 1;
    // Persist expectedTabId before calling tabs.update so onActivated sees it immediately.
    const targetTabMeta = snapshot.tabMap.get(step.targetTabId);
    if (state.switchSession && targetTabMeta) {
      state.switchSession.expectedWindowId = targetTabMeta.windowId;
    }
    await writeSessionState(state);

    const activation = await activateTabSafely(
      step.targetTabId,
      snapshot.focusedWindowId,
      state.switchSession
    );

    if (activation.ok) {
      await writeSessionState(state);
      await updateBadge(`#${step.position}`, settings);
      scheduleCommitTimer(step.timeoutMs);
      return {
        switched: true,
        targetTabId: step.targetTabId,
        position: step.position,
        total: step.total,
      };
    }

    // Target tab disappeared before activation — prune and try the next candidate cleanly.
    const skipped = skipInvalidSwitchTarget(state, step.targetTabId);
    state = skipped.state;
    step = {
      ...step,
      state,
      targetTabId: skipped.targetTabId,
      position: skipped.position,
      total: skipped.total,
    };
  }

  await writeSessionState(state);
  await updateBadge('', settings);
  return { switched: false };
}

async function jumpDirectlyToTab(targetTabId) {
  if (typeof targetTabId !== 'number') {
    return { ok: false };
  }
  const [state, settings, snapshot] = await Promise.all([
    ensureStateInitialized(),
    loadSettings(),
    getWindowSnapshot(),
  ]);

  const cleared = { ...state, switchSession: null };
  const result = await activateTabSafely(targetTabId, snapshot.focusedWindowId, null);
  if (result.ok) {
    const activated = handleTabActivated(cleared, { tabId: targetTabId, now: Date.now() });
    await writeSessionState(activated.state);
    await updateBadge('', settings);
    return { ok: true };
  }
  return { ok: false };
}

async function buildPopupState() {
  const [rawState, settings, snapshot, commands] = await Promise.all([
    ensureStateInitialized(),
    loadSettings(),
    getWindowSnapshot(),
    chrome.commands.getAll().catch(() => []),
  ]);

  const now = Date.now();
  let state = commitIfSessionExpired(rawState, now).state;
  state = {
    ...state,
    mru: reconcileMru(state.mru, snapshot.tabs, snapshot.focusedWindowId),
  };
  await writeSessionState(state);

  // Assign deterministic 1-based display window numbers (no sensitive metadata).
  const windowNumbers = new Map();
  let winCounter = 1;
  for (const win of snapshot.windows) {
    if (typeof win.id === 'number') {
      windowNumbers.set(win.id, winCounter++);
    }
  }

  const eligibleIds = filterCandidates(state.mru, snapshot.tabMap, {
    scope: settings.scope,
    currentWindowId: snapshot.focusedWindowId,
    includeNonNormalWindows: settings.includeNonNormalWindows,
    windowTypes: snapshot.windowTypes,
  });

  const stack = eligibleIds.slice(0, 6).map((tabId, idx) => {
    const tab = snapshot.tabMap.get(tabId);
    return {
      rank: idx + 1,
      tabId,
      windowNumber: tab ? windowNumbers.get(tab.windowId) ?? 1 : 1,
      tabPosition: tab && typeof tab.index === 'number' ? tab.index + 1 : 1,
      isCurrentWindow: Boolean(tab && tab.windowId === snapshot.focusedWindowId),
      isActive: idx === 0,
      isPinned: Boolean(tab && tab.pinned),
      isAudible: Boolean(tab && tab.audible),
    };
  });

  return {
    version: chrome.runtime.getManifest().version,
    settings,
    stats: {
      trackedTabs: state.mru.length,
      eligibleTabs: eligibleIds.length,
      windowCount: snapshot.windows.length,
    },
    stack,
    commands: commands.map((cmd) => ({
      name: cmd.name,
      description: cmd.description || cmd.name,
      shortcut: cmd.shortcut || '',
    })),
  };
}

// --- Top-level synchronous MV3 event listener registration ---

chrome.runtime.onInstalled.addListener(() => {
  void enqueue(async () => {
    const [settings, snapshot] = await Promise.all([loadSettings(), getWindowSnapshot()]);
    const existing = await readSessionState();
    const state = existing || createInitialState();
    state.mru = reconcileMru(state.mru, snapshot.tabs, snapshot.focusedWindowId);
    state.switchSession = null;
    await writeSessionState(state);
    await syncActionPopup(settings);
    await updateBadge('', settings);
  });
});

chrome.runtime.onStartup.addListener(() => {
  void enqueue(async () => {
    const [settings, snapshot] = await Promise.all([loadSettings(), getWindowSnapshot()]);
    const state = createInitialState();
    state.mru = reconcileMru([], snapshot.tabs, snapshot.focusedWindowId);
    await writeSessionState(state);
    await syncActionPopup(settings);
    await updateBadge('', settings);
  });
});

chrome.commands.onCommand.addListener((command) => {
  void enqueue(() => runSwitchCommand(command));
});

chrome.action.onClicked.addListener(() => {
  // Only fires when iconAction === 'quick_switch' (popup disabled via setPopup('')).
  void enqueue(() => runSwitchCommand('quick_switch'));
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  void enqueue(async () => {
    const [state, settings] = await Promise.all([ensureStateInitialized(), loadSettings()]);
    const result = handleTabActivated(state, {
      tabId: activeInfo.tabId,
      now: Date.now(),
    });
    if (!result.ignoredProgrammatic) {
      await writeSessionState(result.state);
      if (result.sessionCleared) {
        await updateBadge('', settings);
      }
    }
  });
});

chrome.tabs.onCreated.addListener((tab) => {
  if (typeof tab.id !== 'number') {
    return;
  }
  void enqueue(async () => {
    const state = await ensureStateInitialized();
    const nextState = handleTabCreated(state, {
      tabId: tab.id,
      active: Boolean(tab.active),
    });
    await writeSessionState(nextState);
  });
});

chrome.tabs.onRemoved.addListener((tabId, removeInfo) => {
  void enqueue(async () => {
    const [state, settings] = await Promise.all([ensureStateInitialized(), loadSettings()]);

    let fallbackCandidates = null;
    if (settings.focusMruOnClose && !removeInfo.isWindowClosing) {
      const snapshot = await getWindowSnapshot();
      fallbackCandidates = filterCandidates(state.mru, snapshot.tabMap, {
        scope: settings.scope,
        currentWindowId: removeInfo.windowId ?? snapshot.focusedWindowId,
        includeNonNormalWindows: settings.includeNonNormalWindows,
        windowTypes: snapshot.windowTypes,
      });
    }

    const { state: nextState, fallbackTabId } = handleTabRemoved(state, {
      tabId,
      isWindowClosing: Boolean(removeInfo && removeInfo.isWindowClosing),
      now: Date.now(),
      focusMruOnClose: settings.focusMruOnClose,
      fallbackCandidates,
    });

    await writeSessionState(nextState);

    if (fallbackTabId !== null) {
      await activateTabSafely(fallbackTabId, removeInfo.windowId ?? null, null);
    }
  });
});

chrome.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
  void enqueue(async () => {
    const state = await ensureStateInitialized();
    const nextState = handleTabReplaced(state, { addedTabId, removedTabId });
    await writeSessionState(nextState);
  });
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    return;
  }
  void enqueue(async () => {
    const [state, settings] = await Promise.all([ensureStateInitialized(), loadSettings()]);
    const now = Date.now();

    if (
      state.switchSession &&
      now < state.switchSession.expiresAt &&
      state.switchSession.expectedWindowId === windowId
    ) {
      return;
    }

    let win = null;
    try {
      win = await chrome.windows.get(windowId, { populate: true });
    } catch {
      return;
    }
    if (!win) {
      return;
    }
    if (!settings.includeNonNormalWindows && win.type !== 'normal') {
      return;
    }

    const activeTab = (win.tabs || []).find((t) => t.active && typeof t.id === 'number');
    if (!activeTab) {
      return;
    }

    const result = handleTabActivated(state, {
      tabId: activeTab.id,
      now,
    });
    if (!result.ignoredProgrammatic) {
      await writeSessionState(result.state);
      if (result.sessionCleared) {
        await updateBadge('', settings);
      }
    }
  });
});

chrome.windows.onRemoved.addListener(() => {
  void enqueue(async () => {
    const [state, snapshot] = await Promise.all([ensureStateInitialized(), getWindowSnapshot()]);
    const reconciled = {
      ...state,
      mru: reconcileMru(state.mru, snapshot.tabs, snapshot.focusedWindowId),
    };
    await writeSessionState(reconciled);
  });
});

chrome.storage.onChanged.addListener((changes) => {
  if (!changes[SETTINGS_STORAGE_KEY]) {
    return;
  }
  void enqueue(async () => {
    const nextSettings = normalizeSettings(changes[SETTINGS_STORAGE_KEY].newValue);
    await syncActionPopup(nextSettings);
    if (!nextSettings.showBadge) {
      await updateBadge('', nextSettings);
    }
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return;
  }

  (async () => {
    try {
      switch (message.type) {
        case 'GET_POPUP_STATE': {
          const data = await enqueue(() => buildPopupState());
          sendResponse({ ok: true, data });
          break;
        }
        case 'RUN_COMMAND': {
          const result = await enqueue(() => runSwitchCommand(message.command || 'quick_switch'));
          sendResponse({ ok: true, data: result });
          break;
        }
        case 'JUMP_TO_TAB': {
          const result = await enqueue(() => jumpDirectlyToTab(message.tabId));
          sendResponse({ ok: result.ok });
          break;
        }
        case 'UPDATE_SETTINGS': {
          const next = await enqueue(async () => {
            const saved = await saveSettings(message.settings || {});
            await syncActionPopup(saved);
            if (!saved.showBadge) {
              await updateBadge('', saved);
            }
            return saved;
          });
          sendResponse({ ok: true, data: next });
          break;
        }
        case 'RESET_SETTINGS': {
          const defaults = await enqueue(async () => {
            const saved = await resetSettings();
            await syncActionPopup(saved);
            await updateBadge('', saved);
            return saved;
          });
          sendResponse({ ok: true, data: defaults });
          break;
        }
        case 'OPEN_SHORTCUTS_PAGE': {
          await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      console.warn('[Nubieu] Message handler error:', err);
      sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  })();

  return true;
});
