export const SETTINGS_STORAGE_KEY = 'nubieu_settings';

export const DEFAULT_SETTINGS = Object.freeze({
  scope: 'all', // 'all' | 'window'
  focusMruOnClose: false,
  includeNonNormalWindows: false,
  iconAction: 'popup', // 'popup' | 'quick_switch'
  showBadge: true,
  fastTimeoutMs: 250,
  slowTimeoutMs: 1500,
});

export const TIMEOUT_BOUNDS = Object.freeze({
  fast: { min: 100, max: 800, step: 50 },
  slow: { min: 500, max: 3000, step: 100 },
});

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(num)));
}

/**
 * Normalize and validate arbitrary settings input into a safe settings object.
 * @param {Record<string, unknown> | null | undefined} raw
 */
export function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};

  return {
    scope: input.scope === 'window' ? 'window' : 'all',
    focusMruOnClose:
      typeof input.focusMruOnClose === 'boolean'
        ? input.focusMruOnClose
        : DEFAULT_SETTINGS.focusMruOnClose,
    includeNonNormalWindows:
      typeof input.includeNonNormalWindows === 'boolean'
        ? input.includeNonNormalWindows
        : DEFAULT_SETTINGS.includeNonNormalWindows,
    iconAction: input.iconAction === 'quick_switch' ? 'quick_switch' : 'popup',
    showBadge:
      typeof input.showBadge === 'boolean'
        ? input.showBadge
        : DEFAULT_SETTINGS.showBadge,
    fastTimeoutMs: clampInt(
      input.fastTimeoutMs,
      TIMEOUT_BOUNDS.fast.min,
      TIMEOUT_BOUNDS.fast.max,
      DEFAULT_SETTINGS.fastTimeoutMs
    ),
    slowTimeoutMs: clampInt(
      input.slowTimeoutMs,
      TIMEOUT_BOUNDS.slow.min,
      TIMEOUT_BOUNDS.slow.max,
      DEFAULT_SETTINGS.slowTimeoutMs
    ),
  };
}

function getSettingsStorageArea() {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    if (chrome.storage.sync) {
      return chrome.storage.sync;
    }
    if (chrome.storage.local) {
      return chrome.storage.local;
    }
  }
  return null;
}

export async function loadSettings() {
  const area = getSettingsStorageArea();
  if (!area) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const result = await area.get(SETTINGS_STORAGE_KEY);
    return normalizeSettings(result[SETTINGS_STORAGE_KEY]);
  } catch (err) {
    console.warn('[Nubieu] Failed to load settings, using defaults:', err);
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(partial) {
  const current = await loadSettings();
  const next = normalizeSettings({ ...current, ...(partial || {}) });
  const area = getSettingsStorageArea();
  if (area) {
    try {
      await area.set({ [SETTINGS_STORAGE_KEY]: next });
    } catch (err) {
      console.warn('[Nubieu] Failed to save settings:', err);
    }
  }
  return next;
}

export async function resetSettings() {
  const defaults = { ...DEFAULT_SETTINGS };
  const area = getSettingsStorageArea();
  if (area) {
    try {
      await area.set({ [SETTINGS_STORAGE_KEY]: defaults });
    } catch (err) {
      console.warn('[Nubieu] Failed to reset settings:', err);
    }
  }
  return defaults;
}
