const COMMAND_LABELS = {
  quick_switch: 'Quick switch to last used tab',
  cycle_backward: 'Cycle backward through recent tabs',
  cycle_forward: 'Cycle forward through recent tabs',
  quick_switch_window: 'Quick switch within current window',
};

const els = {
  versionLabel: document.getElementById('versionLabel'),
  statusToast: document.getElementById('statusToast'),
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
  shortcutsBtn: document.getElementById('shortcutsBtn'),
  shortcutList: document.getElementById('shortcutList'),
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
  }, 1800);
}

function applySettings(settings) {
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

function renderCommands(commands) {
  els.shortcutList.replaceChildren();
  const visible = commands.filter((cmd) => cmd.name && cmd.name !== '_execute_action');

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

async function loadOptions() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'GET_POPUP_STATE' });
    if (!response || !response.ok || !response.data) {
      return;
    }
    els.versionLabel.textContent = `v${response.data.version}`;
    applySettings(response.data.settings);
    renderCommands(response.data.commands);
  } catch (err) {
    console.warn('[Nubieu] Failed to load options:', err);
  }
}

async function updateSetting(partial, message = 'Saved') {
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'UPDATE_SETTINGS',
      settings: partial,
    });
    if (response && response.ok && response.data) {
      applySettings(response.data);
      showStatus(message);
    }
  } catch (err) {
    console.warn('[Nubieu] Failed to save option:', err);
  }
}

els.scopeSelect.addEventListener('change', () => {
  void updateSetting({ scope: els.scopeSelect.value });
});

els.iconActionSelect.addEventListener('change', () => {
  void updateSetting({ iconAction: els.iconActionSelect.value });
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
      applySettings(response.data);
      showStatus('Defaults restored');
    }
  } catch (err) {
    console.warn('[Nubieu] Failed to reset options:', err);
  }
});

els.shortcutsBtn.addEventListener('click', async () => {
  try {
    await chrome.runtime.sendMessage({ type: 'OPEN_SHORTCUTS_PAGE' });
  } catch (err) {
    console.warn('[Nubieu] Failed to open shortcuts page:', err);
  }
});

document.addEventListener('DOMContentLoaded', () => {
  void loadOptions();
});
