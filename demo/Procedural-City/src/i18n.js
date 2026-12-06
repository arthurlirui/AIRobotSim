// Bilingual UI strings (English / 简体中文).
// Language is resolved from: ?lang= URL param → localStorage → browser default.
// The demo defaults to English to match the site's demo conventions.

const STORAGE_KEY = 'procedural-city.lang';

export const STRINGS = {
  en: {
    'app.title': 'Procedural City',
    'app.subtitle': 'SEED-DRIVEN TOWN GENERATOR',
    'ui.view': 'VIEW',
    'ui.regenerate': 'Regenerate',
    'view.top': 'Top',
    'view.angle': 'Angle',
    'view.street': 'Street',
    'view.hero': 'Hero',
    'panel.town': 'Town',
    'panel.layout': 'Layout',
    'panel.buildings': 'Buildings',
    'setting.character': 'Character',
    'setting.seed': 'Seed',
    'setting.randomSeed': 'Random seed',
    'setting.angle': 'Main street angle',
    'setting.crossStreet': 'Cross street',
    'setting.width': 'Area width',
    'setting.depth': 'Area depth',
    'setting.block': 'Block spacing',
    'setting.irregular': 'Street irregularity',
    'setting.curvy': 'Residential curviness',
    'setting.density': 'Street density',
    'setting.culdesacs': 'Cul-de-sacs',
    'setting.downtown': 'Downtown reach',
    'setting.maxHeight': 'Max height',
    'setting.parks': 'Parks',
    'setting.trees': 'Trees',
    'setting.crossings': 'Zebra crossings',
    'stats.streets': 'streets',
    'stats.junctions': 'junctions',
    'stats.blocks': 'blocks',
    'stats.buildings': 'buildings',
    'stats.trees': 'trees',
    'stats.generate': 'generate',
    'stats.meshes': 'meshes',
    'character.city': 'City',
    'character.crossroads': 'Crossroads',
    'character.hill': 'Hill',
    'character.river': 'River',
    'character.village': 'Village',
  },
  zh: {
    'app.title': '程序化城市',
    'app.subtitle': '种子驱动的城镇生成器',
    'ui.view': '视角',
    'ui.regenerate': '重新生成',
    'view.top': '顶视',
    'view.angle': '斜视',
    'view.street': '街景',
    'view.hero': '全景',
    'panel.town': '城镇',
    'panel.layout': '路网',
    'panel.buildings': '建筑',
    'setting.character': '城镇形态',
    'setting.seed': '随机种子',
    'setting.randomSeed': '随机种子',
    'setting.angle': '主街朝向',
    'setting.crossStreet': '十字主街',
    'setting.width': '区域宽度',
    'setting.depth': '区域深度',
    'setting.block': '街区间距',
    'setting.irregular': '街道不规则度',
    'setting.curvy': '居住区弯曲度',
    'setting.density': '路网密度',
    'setting.culdesacs': '尽端路比例',
    'setting.downtown': '市中心范围',
    'setting.maxHeight': '建筑最高',
    'setting.parks': '公园占比',
    'setting.trees': '行道树',
    'setting.crossings': '斑马线',
    'stats.streets': '条街道',
    'stats.junctions': '个路口',
    'stats.blocks': '个街区',
    'stats.buildings': '栋建筑',
    'stats.trees': '棵树',
    'stats.generate': '生成',
    'stats.meshes': '建模',
    'character.city': '城市',
    'character.crossroads': '十字镇',
    'character.hill': '山城',
    'character.river': '河畔镇',
    'character.village': '村庄',
  },
};

export function detectLang() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl === 'zh' || fromUrl === 'en') return fromUrl;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en') return stored;
  } catch {
    /* localStorage unavailable — fall through */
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

/** Rewrite every [data-i18n] / [data-i18n-title] element in the current language. */
export function applyStrings() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  const langBtn = document.getElementById('btn-lang');
  if (langBtn) langBtn.textContent = currentLang === 'zh' ? 'EN' : '中文';
}
