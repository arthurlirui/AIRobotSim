// Bilingual UI strings (English / 简体中文) for the Auto-Drive Car demo.

const STORAGE_KEY = 'auto-drive-car.lang';

export const STRINGS = {
  en: {
    'app.title': 'Auto-Drive Car',
    'app.subtitle': 'FUZZY AUTONOMOUS DRIVING LAB',
    'mode.manual': 'Manual',
    'mode.fuzzy': 'Fuzzy Autopilot',
    'ui.start': 'Start',
    'ui.stop': 'Stop',
    'ui.reset': 'Reset',
    'panel.track': 'Track',
    'panel.drive': 'Driving',
    'panel.sensors': 'Sensors',
    'setting.map': 'Map',
    'setting.camera': 'Camera',
    'setting.steering': 'Steering (A / D)',
    'setting.speed': 'Sim speed',
    'map.map1': 'Track 1 · S-Curve',
    'map.map2': 'Track 2 · Corridor',
    'map.map3': 'Track 3 · Island',
    'camera.third': 'Third person',
    'camera.first': 'First person',
    'sensor.left': 'Left 45°',
    'sensor.center': 'Center',
    'sensor.right': 'Right 45°',
    'sensor.hint': "Three distance rays feed the fuzzy controller's seven rules.",
    'state.position': 'Position',
    'state.heading': 'Heading',
    'state.wheel': 'Steering',
    'banner.success': '🏁 Finish reached — autopilot completed the track!',
    'banner.failure': '💥 Collision — reset (R) and try again',
  },
  zh: {
    'app.title': '模糊控制自动驾驶小车',
    'app.subtitle': '模糊控制自动驾驶实验室',
    'mode.manual': '手动驾驶',
    'mode.fuzzy': '模糊自动驾驶',
    'ui.start': '启动',
    'ui.stop': '停止',
    'ui.reset': '重置',
    'panel.track': '赛道',
    'panel.drive': '驾驶',
    'panel.sensors': '传感器',
    'setting.map': '地图',
    'setting.camera': '视角',
    'setting.steering': '方向盘（A / D）',
    'setting.speed': '仿真速度',
    'map.map1': '赛道 1 · S 弯',
    'map.map2': '赛道 2 · 长廊',
    'map.map3': '赛道 3 · 环岛',
    'camera.third': '第三人称',
    'camera.first': '第一人称',
    'sensor.left': '左 45°',
    'sensor.center': '正前方',
    'sensor.right': '右 45°',
    'sensor.hint': '三条测距射线驱动模糊控制器的七条规则。',
    'state.position': '位置',
    'state.heading': '航向',
    'state.wheel': '方向盘',
    'banner.success': '🏁 到达终点 — 自动驾驶完成赛道！',
    'banner.failure': '💥 发生碰撞 — 按 R 重置再试',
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
