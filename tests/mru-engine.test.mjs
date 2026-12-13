import test from 'node:test';
import assert from 'node:assert/strict';

import {
  advanceSwitchSession,
  commitIfSessionExpired,
  commitSwitchSession,
  createInitialState,
  filterCandidates,
  handleTabActivated,
  handleTabCreated,
  handleTabRemoved,
  handleTabReplaced,
  reconcileMru,
  skipInvalidSwitchTarget,
} from '../src/mru-engine.js';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/shared/settings.js';

test('reconcileMru seeds untracked tabs by lastAccessed desc and puts focused active tab at index 0', () => {
  const tabs = [
    { id: 10, windowId: 1, active: false, lastAccessed: 1000 },
    { id: 20, windowId: 1, active: true, lastAccessed: 2000 },
    { id: 30, windowId: 2, active: true, lastAccessed: 5000 },
    { id: 40, windowId: 1, active: false, lastAccessed: 3000 },
  ];

  const mru = reconcileMru([], tabs, 1);
  assert.deepEqual(mru, [20, 30, 40, 10]);
});

test('reconcileMru preserves existing valid order, removes closed tabs, and falls back without lastAccessed', () => {
  const tabs = [
    { id: 1, windowId: 1, active: false },
    { id: 2, windowId: 1, active: true },
    { id: 3, windowId: 2, active: true },
    { id: 4, windowId: 2, active: false },
  ];

  const mru = reconcileMru([999, 4, 1], tabs, 1);
  // Focused active tab (2) is guaranteed index 0; preserved [4, 1] follow; untracked active (3) added.
  assert.deepEqual(mru, [2, 4, 1, 3]);
});

test('quick_switch toggles A <-> B after commit and walks deeper on rapid taps', () => {
  let state = { ...createInitialState(), mru: [100, 200, 300] };

  // First Alt+Q at t=1000 -> targets 200
  let step = advanceSwitchSession(state, {
    command: 'quick_switch',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 200);
  assert.equal(step.position, 2);
  state = step.state;

  // Commit after 250ms -> 200 promoted to top
  state = commitSwitchSession(state);
  assert.deepEqual(state.mru, [200, 100, 300]);

  // Next Alt+Q at t=2000 -> toggles back to 100
  step = advanceSwitchSession(state, {
    command: 'quick_switch',
    candidates: state.mru,
    scopeKey: 'all',
    now: 2000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 100);
  state = step.state;

  // Rapid second tap at t=2100 (before 2250ms) -> steps deeper to 300
  step = advanceSwitchSession(state, {
    command: 'quick_switch',
    candidates: state.mru,
    scopeKey: 'all',
    now: 2100,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 300);
  assert.equal(step.position, 3);
  state = commitSwitchSession(step.state);
  assert.deepEqual(state.mru, [300, 200, 100]);
});

test('cycle_backward and cycle_forward wrap around and reverse direction smoothly mid-session', () => {
  let state = { ...createInitialState(), mru: [1, 2, 3, 4] };

  // Start with cycle_forward from index 0 -> wraps to last element (4)
  let step = advanceSwitchSession(state, {
    command: 'cycle_forward',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 4);
  assert.equal(step.position, 4);
  state = step.state;

  // Reverse direction with cycle_backward -> wraps back to 1
  step = advanceSwitchSession(state, {
    command: 'cycle_backward',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1400,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 1);
  state = step.state;

  // Another cycle_backward -> moves to 2
  step = advanceSwitchSession(state, {
    command: 'cycle_backward',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1700,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 2);
  state = commitSwitchSession(step.state);
  assert.deepEqual(state.mru, [2, 1, 3, 4]);
});

test('filterCandidates enforces window scope and excludes non-normal windows when configured', () => {
  const mru = [1, 2, 3, 4];
  const tabMap = new Map([
    [1, { id: 1, windowId: 10 }],
    [2, { id: 2, windowId: 20 }],
    [3, { id: 3, windowId: 10 }],
    [4, { id: 4, windowId: 30 }],
  ]);
  const windowTypes = new Map([
    [10, 'normal'],
    [20, 'normal'],
    [30, 'popup'],
  ]);

  assert.deepEqual(
    filterCandidates(mru, tabMap, {
      scope: 'window',
      currentWindowId: 10,
      includeNonNormalWindows: false,
      windowTypes,
    }),
    [1, 3]
  );

  assert.deepEqual(
    filterCandidates(mru, tabMap, {
      scope: 'all',
      currentWindowId: 10,
      includeNonNormalWindows: false,
      windowTypes,
    }),
    [1, 2, 3]
  );

  assert.deepEqual(
    filterCandidates(mru, tabMap, {
      scope: 'all',
      currentWindowId: 10,
      includeNonNormalWindows: true,
      windowTypes,
    }),
    [1, 2, 3, 4]
  );
});

test('handleTabActivated ignores expected programmatic switch but cancels cycle on manual click', () => {
  let state = { ...createInitialState(), mru: [10, 20, 30] };
  const step = advanceSwitchSession(state, {
    command: 'cycle_backward',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  state = step.state;
  assert.equal(state.switchSession.expectedTabId, 20);

  // Programmatic activation for expected tab 20 -> ignored, session stays active
  let act = handleTabActivated(state, { tabId: 20, now: 1050 });
  assert.equal(act.ignoredProgrammatic, true);
  assert.deepEqual(act.state.mru, [10, 20, 30]);
  assert.ok(act.state.switchSession !== null);

  // Manual click on tab 30 mid-cycle -> cancels session and promotes 30
  act = handleTabActivated(act.state, { tabId: 30, now: 1200 });
  assert.equal(act.ignoredProgrammatic, false);
  assert.equal(act.sessionCleared, true);
  assert.equal(act.state.switchSession, null);
  assert.deepEqual(act.state.mru, [30, 10, 20]);
});

test('expired switchSession recovers cleanly after simulated service worker restart', () => {
  let state = { ...createInitialState(), mru: [1, 2, 3] };
  const step = advanceSwitchSession(state, {
    command: 'quick_switch',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  state = step.state;

  // Simulate SW waking up 5 seconds later without timer firing
  const check = commitIfSessionExpired(state, 6000);
  assert.equal(check.committed, true);
  assert.equal(check.state.switchSession, null);
  assert.deepEqual(check.state.mru, [2, 1, 3]);
});

test('skipInvalidSwitchTarget prunes stale tab without skipping the next valid neighbor', () => {
  let state = { ...createInitialState(), mru: [1, 2, 3, 4] };
  const step = advanceSwitchSession(state, {
    command: 'cycle_backward',
    candidates: state.mru,
    scopeKey: 'all',
    now: 1000,
    fastTimeoutMs: 250,
    slowTimeoutMs: 1500,
  });
  assert.equal(step.targetTabId, 2);

  // Suppose tab 2 was closed right before activation
  const skipped = skipInvalidSwitchTarget(step.state, 2);
  assert.equal(skipped.targetTabId, 3);
  assert.deepEqual(skipped.state.mru, [1, 3, 4]);
  assert.deepEqual(skipped.state.switchSession.candidates, [1, 3, 4]);
});

test('handleTabReplaced preserves exact MRU rank in-place', () => {
  const state = { ...createInitialState(), mru: [10, 20, 30] };
  const next = handleTabReplaced(state, { addedTabId: 25, removedTabId: 20 });
  assert.deepEqual(next.mru, [10, 25, 30]);
});

test('handleTabCreated adds background tab at back and active tab at front', () => {
  let state = { ...createInitialState(), mru: [10, 20] };
  state = handleTabCreated(state, { tabId: 30, active: false });
  assert.deepEqual(state.mru, [10, 20, 30]);

  state = handleTabCreated(state, { tabId: 40, active: true });
  assert.deepEqual(state.mru, [40, 10, 20, 30]);
});

test('handleTabRemoved with focusMruOnClose handles onRemoved-before-onActivated', () => {
  const state = { ...createInitialState(), mru: [10, 20, 30] };
  const res = handleTabRemoved(state, {
    tabId: 10,
    isWindowClosing: false,
    now: 2000,
    focusMruOnClose: true,
    fallbackCandidates: [10, 20, 30],
  });
  assert.equal(res.fallbackTabId, 20);
  assert.deepEqual(res.state.mru, [20, 30]);
});

test('handleTabRemoved with focusMruOnClose handles Chromium onActivated(adjacent)-before-onRemoved', () => {
  // MRU was [10 (active), 20 (last used), 30 (adjacent tab Chrome auto-focused on close)]
  let state = { ...createInitialState(), mru: [10, 20, 30] };

  // Chrome fires onActivated for adjacent tab 30 15ms before onRemoved(10)
  state = handleTabActivated(state, { tabId: 30, now: 5000 }).state;
  assert.deepEqual(state.mru, [30, 10, 20]);

  const res = handleTabRemoved(state, {
    tabId: 10,
    isWindowClosing: false,
    now: 5020,
    focusMruOnClose: true,
    fallbackCandidates: [30, 10, 20],
  });
  assert.equal(res.fallbackTabId, 20);
  assert.deepEqual(res.state.mru, [20, 30]);
});

test('handleTabRemoved skips fallback when isWindowClosing is true', () => {
  const state = { ...createInitialState(), mru: [10, 20, 30] };
  const res = handleTabRemoved(state, {
    tabId: 10,
    isWindowClosing: true,
    now: 2000,
    focusMruOnClose: true,
    fallbackCandidates: [10, 20, 30],
  });
  assert.equal(res.fallbackTabId, null);
  assert.deepEqual(res.state.mru, [20, 30]);
});

test('normalizeSettings validates enums, booleans, and clamps timeout bounds', () => {
  const normalized = normalizeSettings({
    scope: 'invalid',
    iconAction: 'quick_switch',
    focusMruOnClose: true,
    showBadge: 'yes',
    fastTimeoutMs: 50,
    slowTimeoutMs: 99999,
  });

  assert.equal(normalized.scope, DEFAULT_SETTINGS.scope);
  assert.equal(normalized.iconAction, 'quick_switch');
  assert.equal(normalized.focusMruOnClose, true);
  assert.equal(normalized.showBadge, DEFAULT_SETTINGS.showBadge);
  assert.equal(normalized.fastTimeoutMs, 100);
  assert.equal(normalized.slowTimeoutMs, 3000);
});
