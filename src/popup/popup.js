const COMMAND_LABELS = {
  quick_switch: 'Quick switch',
  cycle_backward: 'Cycle backward',
  cycle_forward: 'Cycle forward',
  quick_switch_window: 'Current window switch',
};

const els = {
  versionLabel: document.getElementById('versionLabel'),
  statsLabel: document.getElementById('statsLabel'),
  shortcutList: document.getElementById('shortcutList'),
  stackList: document.getElementById('stackList'),
  statusToast: document.getElementById('statusToast'),
  switchNowBtn: document.getElementById('switchNowBtn'),
  shortcutsBtn: document.getElementById('shortcutsBtn'),
  scopeSelect: document.getElementById('scopeSelect'),
  iconActionSelect: document.getElementById('iconActionSelect'),
  focusOnCloseToggle: document.getElementById('focusOnCloseToggle'),
  showBadgeToggle: document.getElementById('showBadgeToggle'),
  nonNormalToggle: document.getElementById('nonNormalToggle'),
  fastTimeoutRange: document.getElementById('fastTimeoutRange'),
  fastTimeoutValue: document.getElementById('fastTimeoutValue'),
  slowTimeoutRange: document.getElementById('slowTimeoutRange'),
  slowTimeoutValue: document.getElementById('slowTimeoutValue'),
  resetBtn: document.getElementById('resetBtn'),
  optionsBtn: document.getElementById('optionsBtn'),
};

let toastTimer = null;

function showStatus(text) {
  els.statusToast.textContent = text;
  if (toastTimer !== null) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    els.statusToast.textContent = '';
    toastTimer = null;
  }, 1600);
}

function renderCommands(commands) {
  els.shortcutList.replaceChildren();
  const visible = commands.filter((cmd) => cmd.name && cmd.name !== '_execute_action');

  if (visible.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = 'No shortcuts configured.';
    els.shortcutList.appendChild(empty);
    return;
  }

  for (const cmd of visible) {
    const row = document.createElement('div');
    row.className = 'shortcut-row';

    const label = document.createElement('span');
    label.className = 'shortcut-label';
    label.textContent = COMMAND_LABELS[cmd.name] || cmd.description || cmd.name;

    const kbd = document.createElement('kbd');
    if (cmd.shortcut) {
      kbd.textContent = cmd.shortcut;
    } else {
      kbd.className = 'unassigned';
      kbd.textContent = 'Unassigned';
    }

    row.append(label, kbd);
    els.shortcutList.appendChild(row);
  }
}

function renderStack(stack) {
  els.stackList.replaceChildren();

  if (!Array.isArray(stack) || stack.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-note';
    empty.textContent = 'Open at least 2 tabs to switch.';
    els.stackList.appendChild(empty);
    return;
  }

  for (const item of stack) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = item.isActive ? 'stack-item is-active' : 'stack-item';
    btn.dataset.tabId = String(item.tabId);

    const left = document.createElement('span');
    left.className = 'stack-left';

    const rank = document.createElement('span');
    rank.className = 'stack-rank';
    rank.textContent = `#${item.rank}`;

    const desc = document.createElement('span');
    const roleLabel = item.isActive ? 'Active' : item.rank === 2 ? 'Last' : 'Recent';
    desc.textContent = `${roleLabel} · W${item.windowNumber} · Tab ${item.tabPosition}`;

    left.append(rank, desc);

    const badges = document.createElement('span');
    badges.className = 'stack-badges';

    if (item.isPinned) {
      const pin = document.createElement('span');
      pin.className = 'tag';
      pin.textContent = 'Pinned';
      badges.appendChild(pin);
    }
    if (item.isAudible) {
      const audio = document.createElement('span');
      audio.className = 'tag';
      audio.textContent = 'Audio';
      badges.appendChild(audio);
    }

    btn.append(left, badges);
    btn.addEventListener('click', async () => {
      try {
        await chrome.runtime.sendMessage({ type: 'JUMP_TO_TAB', tabId: item.tabId });
        window.close();
      } catch (err) {
        console.warn('[Nubieu] Jump failed:', err);
      }
    });

    els.stackList.appendChild(btn);
  }
}

function applySettingsToForm(settings) {
  els.scopeSelect.value = settings.scope;
  els.iconActionSelect.value = settings.iconAction;
  els.focusOnCloseToggle.checked = settings.focusMruOnClose;
  els.showBadgeToggle.checked = settings.showBadge;
  els.nonNormalToggle.checked = settings.includeNonNormalWindows;
  els.fastTimeoutRange.value = String(settings.fastTimeoutMs);
  els.fastTimeoutValue.textContent = `${settings.fastTimeoutMs} ms`;
  els.slowTimeoutRange.value = String(settings.slowTimeoutMs);
  els.slowTimeoutValue.textContent = `${settings.slowTimeoutMs} ms`;
}

async function refreshPopup() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' });
    if (!response || !response.ok || !response.data) {
      return;
    }
    const { version, settings, stats, stack, commands } = response.data;
    els.versionLabel.textContent = `v${version}`;
    const winSuffix = stats.windowCount === 1 ? '1 window' : `${stats.windowCount} windows`;
    els.statsLabel.textContent = `${stats.eligibleTabs} tabs · ${winSuffix}`;
    els.switchNowBtn.disabled = stats.eligibleTabs < 2;
    applySettingsToForm(settings);
    renderCommands(commands);
    renderStack(stack);
  } catch (err) {
    console.warn('[Nubieu] Failed to load popup state:', err);
  }
}

async function updateSetting(partial, message = 'Saved') {
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      settings: partial,
    });
    if (response && response.ok && response.data) {
      applySettingsToForm(response.data);
      showStatus(message);
      await refreshPopup();
    }
  } catch (err) {
    console.warn('[Nubieu] Failed to update setting:', err);
  }
}

els.switchNowBtn.addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({ type: 'RUN_COMMAND', command: 'quick_switch' });
    window.close();
  } catch (err) {
    console.warn('[Nubieu] Quick switch failed:', err);
  }
});

els.shortcutsBtn.addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({ type: 'OPEN_SHORTCUTS_PAGE' });
    window.close();
  } catch (err) {
    console.warn('[Nubieu] Could not open shortcuts page:', err);
  }
});

els.scopeSelect.addEventListener('change', () => {
  void updateSetting({ scope: els.scopeSelect.value });
});

els.iconActionSelect.addEventListener('change', () => {
  const mode = els.iconActionSelect.value;
  const note =
    mode === 'quick_switch'
      ? 'Saved · Right-click icon for Options'
      : 'Saved';
  void updateSetting({ iconAction: mode }, note);
});

els.focusOnCloseToggle.addEventListener('change', () => {
  void updateSetting({ focusMruOnClose: els.focusOnCloseToggle.checked });
});

els.showBadgeToggle.addEventListener('change', () => {
  void updateSetting({ showBadge: els.showBadgeToggle.checked });
});

els.nonNormalToggle.addEventListener('change', () => {
  void updateSetting({ includeNonNormalWindows: els.nonNormalToggle.checked });
});

els.fastTimeoutRange.addEventListener('input', () => {
  els.fastTimeoutValue.textContent = `${els.fastTimeoutRange.value} ms`;
});

els.fastTimeoutRange.addEventListener('change', () => {
  void updateSetting({ fastTimeoutMs: Number(els.fastTimeoutRange.value) });
});

els.slowTimeoutRange.addEventListener('input', () => {
  els.slowTimeoutValue.textContent = `${els.slowTimeoutRange.value} ms`;
});

els.slowTimeoutRange.addEventListener('change', () => {
  void updateSetting({ slowTimeoutMs: Number(els.slowTimeoutRange.value) });
});

els.resetBtn.addEventListener('click', async () => {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'RESET_SETTINGS' });
    if (response && response.ok && response.data) {
      applySettingsToForm(response.data);
      showStatus('Defaults restored');
      await refreshPopup();
    }
  } catch (err) {
    console.warn('[Nubieu] Failed to reset settings:', err);
  }
});

els.optionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

document.addEventListener('DOMContentLoaded', () => {
  void refreshPopup();
});
