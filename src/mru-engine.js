/**
 * Pure, dependency-free MRU tab-switching state machine for Nubieu.
 * Never accesses browser APIs or sensitive tab metadata (no URLs/titles).
 */

export const RAPID_CLOSE_ACTIVATION_WINDOW_MS = 150;

export const COMMAND_SPEC = Object.freeze({
  quick_switch: { mode: 'fast', direction: 1, scopeOverride: null },
  quick_switch_window: { mode: 'fast', direction: 1, scopeOverride: 'window' },
  cycle_backward: { mode: 'slow', direction: 1, scopeOverride: null },
  cycle_forward: { mode: 'slow', direction: -1, scopeOverride: null },
});

export function createInitialState() {
  return {
    mru: [],
    switchSession: null,
    lastActivation: null,
  };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') {
    return createInitialState();
  }
  const mru = Array.isArray(raw.mru)
    ? raw.mru.filter((id) => typeof id === 'number' && Number.isInteger(id))
    : [];

  let switchSession = null;
  if (raw.switchSession && typeof raw.switchSession === 'object') {
    const s = raw.switchSession;
    if (
      (s.mode === 'fast' || s.mode === 'slow') &&
      Array.isArray(s.candidates) &&
      typeof s.cursor === 'number' &&
      typeof s.expiresAt === 'number'
    ) {
      switchSession = {
        mode: s.mode,
        scopeKey: typeof s.scopeKey === 'string' ? s.scopeKey : 'all',
        direction: s.direction === -1 ? -1 : 1,
        candidates: s.candidates.filter((id) => typeof id === 'number'),
        cursor: s.cursor,
        targetTabId: typeof s.targetTabId === 'number' ? s.targetTabId : null,
        expectedTabId: typeof s.expectedTabId === 'number' ? s.expectedTabId : null,
        expectedWindowId:
          typeof s.expectedWindowId === 'number' ? s.expectedWindowId : null,
        expiresAt: s.expiresAt,
      };
    }
  }

  let lastActivation = null;
  if (raw.lastActivation && typeof raw.lastActivation === 'object') {
    const a = raw.lastActivation;
    if (typeof a.tabId === 'number' && typeof a.timestamp === 'number') {
      lastActivation = {
        tabId: a.tabId,
        previousTopTabId:
          typeof a.previousTopTabId === 'number' ? a.previousTopTabId : null,
        timestamp: a.timestamp,
      };
    }
  }

  return { mru, switchSession, lastActivation };
}

function dedupeNumbers(list) {
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (typeof id === 'number' && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function moveToFront(list, tabId) {
  const next = list.filter((id) => id !== tabId);
  next.unshift(tabId);
  return next;
}

/**
 * Reconcile a persisted MRU list against currently open tabs.
 * Uses tab.lastAccessed (when available in Chromium 121+, zero permissions needed)
 * to seed untracked tabs in true MRU order, always placing the focused window's
 * active tab at index 0.
 *
 * @param {number[]} storedMru
 * @param {Array<{ id?: number, windowId?: number, active?: boolean, lastAccessed?: number }>} tabs
 * @param {number | null | undefined} focusedWindowId
 * @returns {number[]}
 */
export function reconcileMru(storedMru, tabs, focusedWindowId = null) {
  const validTabs = (Array.isArray(tabs) ? tabs : []).filter(
    (tab) => tab && typeof tab.id === 'number'
  );
  const validTabIds = new Set(validTabs.map((tab) => tab.id));

  const preserved = dedupeNumbers(Array.isArray(storedMru) ? storedMru : []).filter(
    (id) => validTabIds.has(id)
  );
  const preservedSet = new Set(preserved);

  const untracked = validTabs.filter((tab) => !preservedSet.has(tab.id));

  // Sort untracked tabs: focused active tab first, then by lastAccessed desc (if present),
  // then other active tabs, then original order.
  untracked.sort((a, b) => {
    const aFocusedActive = a.active && a.windowId === focusedWindowId ? 1 : 0;
    const bFocusedActive = b.active && b.windowId === focusedWindowId ? 1 : 0;
    if (aFocusedActive !== bFocusedActive) {
      return bFocusedActive - aFocusedActive;
    }

    const aHasAccessed = typeof a.lastAccessed === 'number' && Number.isFinite(a.lastAccessed);
    const bHasAccessed = typeof b.lastAccessed === 'number' && Number.isFinite(b.lastAccessed);
    if (aHasAccessed && bHasAccessed && a.lastAccessed !== b.lastAccessed) {
      return b.lastAccessed - a.lastAccessed;
    }

    const aActive = a.active ? 1 : 0;
    const bActive = b.active ? 1 : 0;
    if (aActive !== bActive) {
      return bActive - aActive;
    }

    return 0;
  });

  let merged = preserved.concat(untracked.map((tab) => tab.id));

  // Ensure the active tab in the currently focused window is always at index 0.
  const focusedActiveTab =
    typeof focusedWindowId === 'number'
      ? validTabs.find((tab) => tab.windowId === focusedWindowId && tab.active)
      : validTabs.find((tab) => tab.active);

  if (focusedActiveTab) {
    merged = moveToFront(merged, focusedActiveTab.id);
  }

  return merged;
}

/**
 * Filter MRU tab IDs to eligible switch candidates for the requested scope.
 *
 * @param {number[]} mru
 * @param {Map<number, { id: number, windowId: number }>} tabMap
 * @param {{
 *   scope: 'all' | 'window',
 *   currentWindowId: number | null,
 *   includeNonNormalWindows: boolean,
 *   windowTypes?: Map<number, string>
 * }} options
 * @returns {number[]}
 */
export function filterCandidates(mru, tabMap, options) {
  const {
    scope = 'all',
    currentWindowId = null,
    includeNonNormalWindows = false,
    windowTypes = null,
  } = options || {};

  const out = [];
  for (const tabId of mru) {
    const tab = tabMap.get(tabId);
    if (!tab) {
      continue;
    }
    if (scope === 'window') {
      if (currentWindowId === null || tab.windowId === currentWindowId) {
        out.push(tabId);
      }
      continue;
    }
    if (!includeNonNormalWindows && windowTypes instanceof Map) {
      const winType = windowTypes.get(tab.windowId);
      if (winType && winType !== 'normal' && tab.windowId !== currentWindowId) {
        continue;
      }
    }
    out.push(tabId);
  }
  return out;
}

/**
 * Commit an active switch session, promoting its targetTabId to the front of MRU.
 */
export function commitSwitchSession(state) {
  const s = state.switchSession;
  if (!s) {
    return state;
  }

  let nextMru = state.mru;
  if (typeof s.targetTabId === 'number' && nextMru.includes(s.targetTabId)) {
    nextMru = moveToFront(nextMru, s.targetTabId);
  }

  return {
    ...state,
    mru: nextMru,
    switchSession: null,
  };
}

/**
 * Commit the active switch session if its expiry timestamp has passed.
 */
export function commitIfSessionExpired(state, now) {
  if (state.switchSession && now >= state.switchSession.expiresAt) {
    return {
      state: commitSwitchSession(state),
      committed: true,
    };
  }
  return { state, committed: false };
}

/**
 * Advance or start an MRU tab-switching session for a keyboard command.
 *
 * @param {ReturnType<typeof createInitialState>} state
 * @param {{
 *   command: 'quick_switch' | 'quick_switch_window' | 'cycle_backward' | 'cycle_forward',
 *   candidates: number[],
 *   scopeKey: string,
 *   now: number,
 *   fastTimeoutMs: number,
 *   slowTimeoutMs: number
 * }} params
 */
export function advanceSwitchSession(state, params) {
  const {
    command,
    candidates,
    scopeKey = 'all',
    now,
    fastTimeoutMs = 250,
    slowTimeoutMs = 1500,
  } = params;

  const spec = COMMAND_SPEC[command];
  if (!spec) {
    return {
      state,
      targetTabId: null,
      position: 0,
      total: 0,
      timeoutMs: 0,
    };
  }

  // First finalize any expired session.
  let workingState = commitIfSessionExpired(state, now).state;
  const timeoutMs = spec.mode === 'fast' ? fastTimeoutMs : slowTimeoutMs;

  let session = workingState.switchSession;
  let workingCandidates = Array.isArray(candidates) ? [...candidates] : [];

  // If switching between fast and slow modes or changing scope mid-session,
  // commit the prior session first and reorder candidates so the committed tab is at index 0.
  if (session && (session.mode !== spec.mode || session.scopeKey !== scopeKey)) {
    const committedTarget = session.targetTabId;
    workingState = commitSwitchSession(workingState);
    session = null;
    if (typeof committedTarget === 'number' && workingCandidates.includes(committedTarget)) {
      workingCandidates = moveToFront(workingCandidates, committedTarget);
    }
  }

  if (!session) {
    if (workingCandidates.length < 2) {
      return {
        state: workingState,
        targetTabId: null,
        position: 0,
        total: workingCandidates.length,
        timeoutMs: 0,
      };
    }

    const len = workingCandidates.length;
    const nextCursor = spec.direction === -1 ? len - 1 : 1;
    const targetTabId = workingCandidates[nextCursor];

    const nextSession = {
      mode: spec.mode,
      scopeKey,
      direction: spec.direction,
      candidates: workingCandidates,
      cursor: nextCursor,
      targetTabId,
      expectedTabId: targetTabId,
      expectedWindowId: null,
      expiresAt: now + timeoutMs,
    };

    return {
      state: {
        ...workingState,
        switchSession: nextSession,
      },
      targetTabId,
      position: nextCursor + 1,
      total: len,
      timeoutMs,
    };
  }

  // Continue existing compatible session using its stable candidate snapshot.
  const list = session.candidates;
  if (list.length < 2) {
    return {
      state: { ...workingState, switchSession: null },
      targetTabId: null,
      position: 0,
      total: list.length,
      timeoutMs: 0,
    };
  }

  const len = list.length;
  const nextCursor = (session.cursor + spec.direction + len) % len;
  const targetTabId = list[nextCursor];

  const nextSession = {
    ...session,
    direction: spec.direction,
    cursor: nextCursor,
    targetTabId,
    expectedTabId: targetTabId,
    expectedWindowId: null,
    expiresAt: now + timeoutMs,
  };

  return {
    state: {
      ...workingState,
      switchSession: nextSession,
    },
    targetTabId,
    position: nextCursor + 1,
    total: len,
    timeoutMs,
  };
}

/**
 * Remove a stale/closed target tab during a switch attempt and pick the next
 * valid candidate without double-advancing past valid neighbors.
 */
export function skipInvalidSwitchTarget(state, invalidTabId) {
  const nextMru = state.mru.filter((id) => id !== invalidTabId);
  const session = state.switchSession;
  if (!session) {
    return {
      state: { ...state, mru: nextMru },
      targetTabId: null,
      position: 0,
      total: 0,
    };
  }

  const removedIndex = session.candidates.indexOf(invalidTabId);
  const nextCandidates = session.candidates.filter((id) => id !== invalidTabId);

  if (nextCandidates.length < 2) {
    return {
      state: {
        ...state,
        mru: nextMru,
        switchSession: null,
      },
      targetTabId: null,
      position: 0,
      total: nextCandidates.length,
    };
  }

  const len = nextCandidates.length;
  let nextCursor;
  if (removedIndex === -1) {
    nextCursor = Math.min(session.cursor, len - 1);
  } else if (session.direction === -1) {
    nextCursor = (removedIndex - 1 + len) % len;
  } else {
    nextCursor = removedIndex % len;
  }

  const targetTabId = nextCandidates[nextCursor];
  return {
    state: {
      ...state,
      mru: nextMru,
      switchSession: {
        ...session,
        candidates: nextCandidates,
        cursor: nextCursor,
        targetTabId,
        expectedTabId: targetTabId,
        expectedWindowId: null,
      },
    },
    targetTabId,
    position: nextCursor + 1,
    total: len,
  };
}

/**
 * Handle chrome.tabs.onActivated.
 * Ignores programmatic activations that match the active switch session;
 * cancels the session and promotes the tab on any manual activation.
 */
export function handleTabActivated(state, { tabId, now }) {
  let working = state;
  const session = working.switchSession;

  if (session) {
    if (now < session.expiresAt && session.expectedTabId === tabId) {
      return {
        state: working,
        ignoredProgrammatic: true,
        sessionCleared: false,
      };
    }

    if (now >= session.expiresAt) {
      working = commitSwitchSession(working);
    } else {
      // User manually clicked a different tab while switching — cancel cycle.
      working = { ...working, switchSession: null };
    }
  }

  const previousTopTabId = working.mru.length > 0 ? working.mru[0] : null;
  const nextMru = moveToFront(working.mru, tabId);
  const lastActivation =
    previousTopTabId !== tabId
      ? { tabId, previousTopTabId, timestamp: now }
      : working.lastActivation;

  return {
    state: {
      ...working,
      mru: nextMru,
      lastActivation,
    },
    ignoredProgrammatic: false,
    sessionCleared: Boolean(session),
  };
}

/**
 * Handle chrome.tabs.onCreated.
 */
export function handleTabCreated(state, { tabId, active = false }) {
  if (typeof tabId !== 'number') {
    return state;
  }
  if (state.mru.includes(tabId)) {
    return active ? { ...state, mru: moveToFront(state.mru, tabId) } : state;
  }
  const nextMru = active ? [tabId, ...state.mru] : [...state.mru, tabId];
  return {
    ...state,
    mru: nextMru,
  };
}

/**
 * Handle chrome.tabs.onReplaced (prerender/instant tab ID swap).
 * Preserves exact MRU rank in-place.
 */
export function handleTabReplaced(state, { addedTabId, removedTabId }) {
  if (typeof addedTabId !== 'number' || typeof removedTabId !== 'number') {
    return state;
  }

  const nextMru = [];
  const seen = new Set();
  for (const id of state.mru) {
    const mapped = id === removedTabId ? addedTabId : id;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      nextMru.push(mapped);
    }
  }
  if (!seen.has(addedTabId)) {
    nextMru.push(addedTabId);
  }

  let nextSession = state.switchSession;
  if (nextSession) {
    const mappedCandidates = dedupeNumbers(
      nextSession.candidates.map((id) => (id === removedTabId ? addedTabId : id))
    );
    nextSession = {
      ...nextSession,
      candidates: mappedCandidates,
      targetTabId:
        nextSession.targetTabId === removedTabId
          ? addedTabId
          : nextSession.targetTabId,
      expectedTabId:
        nextSession.expectedTabId === removedTabId
          ? addedTabId
          : nextSession.expectedTabId,
    };
  }

  return {
    ...state,
    mru: nextMru,
    switchSession: nextSession,
  };
}

/**
 * Handle chrome.tabs.onRemoved.
 * Supports optional focusMruOnClose regardless of whether Chromium fires
 * onRemoved before or shortly after onActivated for the auto-selected adjacent tab.
 */
export function handleTabRemoved(
  state,
  {
    tabId,
    isWindowClosing = false,
    now = Date.now(),
    focusMruOnClose = false,
    fallbackCandidates = null,
  }
) {
  const wasDirectTop = state.mru[0] === tabId;
  const wasRapidDisplacedTop =
    !wasDirectTop &&
    state.mru[1] === tabId &&
    state.lastActivation !== null &&
    state.lastActivation.previousTopTabId === tabId &&
    state.lastActivation.tabId === state.mru[0] &&
    now - state.lastActivation.timestamp <= RAPID_CLOSE_ACTIVATION_WINDOW_MS;

  const autoSelectedAdjacentTabId = wasRapidDisplacedTop
    ? state.lastActivation.tabId
    : null;

  let nextMru = state.mru.filter((id) => id !== tabId);

  let nextSession = state.switchSession;
  if (nextSession) {
    const filtered = nextSession.candidates.filter((id) => id !== tabId);
    if (filtered.length < 2) {
      nextSession = null;
    } else {
      nextSession = {
        ...nextSession,
        candidates: filtered,
        cursor: Math.min(nextSession.cursor, filtered.length - 1),
      };
    }
  }

  let fallbackTabId = null;
  if (
    focusMruOnClose &&
    !isWindowClosing &&
    (wasDirectTop || wasRapidDisplacedTop) &&
    !nextSession
  ) {
    const pool = Array.isArray(fallbackCandidates)
      ? fallbackCandidates.filter((id) => id !== tabId)
      : nextMru;

    if (autoSelectedAdjacentTabId !== null) {
      fallbackTabId =
        pool.find((id) => id !== autoSelectedAdjacentTabId) ??
        pool[0] ??
        null;
      // Don't redundantly re-activate if the only choice is already active.
      if (fallbackTabId === autoSelectedAdjacentTabId) {
        fallbackTabId = null;
      }
    } else {
      fallbackTabId = pool[0] ?? null;
    }

    if (fallbackTabId !== null) {
      nextMru = moveToFront(nextMru, fallbackTabId);
    }
  }

  return {
    state: {
      ...state,
      mru: nextMru,
      switchSession: nextSession,
    },
    fallbackTabId,
  };
}
