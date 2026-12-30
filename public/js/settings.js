// Persistent client-side user preferences (audio volumes & screen shake).
const STORAGE_KEY = "crimson-blade-settings";

const DEFAULTS = {
  sfxVol: 0.85,
  bgmVol: 0.80,
  shakeScale: 1.0,
};

function clamp01(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        sfxVol: clamp01(raw.sfxVol, DEFAULTS.sfxVol),
        bgmVol: clamp01(raw.bgmVol, DEFAULTS.bgmVol),
        shakeScale: clamp01(raw.shakeScale, DEFAULTS.shakeScale),
      };
    }
  } catch {}
  return { ...DEFAULTS };
}

export const settings = loadSettings();

export function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

export function setSetting(key, value) {
  if (!(key in DEFAULTS)) return;
  settings[key] = clamp01(value, DEFAULTS[key]);
  saveSettings();
}
