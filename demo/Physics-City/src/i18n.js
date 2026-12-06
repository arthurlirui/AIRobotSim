// Bilingual UI strings (English / 简体中文) for the Physics City demo.

const STORAGE_KEY = 'physics-city.lang';

export const STRINGS = {
  en: {
    'app.title': 'Physics City',
    'app.subtitle': 'RIGID-BODY DRIVING & RAGDOLLS',
    'ui.solver': 'Solver',
    'ui.restart': 'Restart',
    'ui.note': '30 ragdoll pedestrians · 11 bodies each · eulerjs soft-step solver',
    'help.accelerate': 'accelerate',
    'help.brake': 'brake / reverse',
    'help.steer': 'steer',
    'help.handbrake': 'handbrake',
    'help.flip': 'back on the wheels',
    'help.camera': 'camera view',
  },
  zh: {
    'app.title': '刚体物理城市',
    'app.subtitle': '刚体驾驶与布娃娃',
    'ui.solver': '求解器',
    'ui.restart': '重新开始',
    'ui.note': '30 个布娃娃行人 · 每个 11 个刚体 · eulerjs soft-step 求解器',
    'help.accelerate': '油门',
    'help.brake': '刹车 / 倒车',
    'help.steer': '转向',
    'help.handbrake': '手刹',
    'help.flip': '翻正车辆',
    'help.camera': '切换视角',
  },
};

export function detectLang() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'zh' || fromUrl === 'en') return fromUrl;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en') return stored;
  } catch {
    /* localStorage unavailable */
  }
  return 'en';
}

let currentLang = detectLang();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'zh' ? 'zh' : 'en';
  try {
    localStorage.setItem(STORAGE_KEY, currentLang);
  } catch {
    /* ignore */
  }
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  applyStrings();
  document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: currentLang } }));
}

export function t(key) {
  return STRINGS[currentLang][key] ?? STRINGS.en[key] ?? key;
}

export function applyStrings() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  const langBtn = document.getElementById('btn-lang');
  if (langBtn) langBtn.textContent = currentLang === 'zh' ? 'EN' : '中文';
}
