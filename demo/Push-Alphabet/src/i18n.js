// Bilingual UI strings (English / 简体中文).
// Language resolution: ?lang= URL param -> localStorage -> browser default.
// The demo defaults to English to match the site's demo conventions.

const STORAGE_KEY = 'push-alphabet.lang';

export const STRINGS = {
  en: {
    'title': 'PUSH ALPHABET',
    'subtitle': 'BIMANUAL UR5e · LETTER PUSHING',
    'lede': 'Type up to seven letters. Two UR5e arms with closed grippers push 3D-printed blocks across the mat until they spell it.',
    'word.label': 'WORD · 1–7 LETTERS A–Z',
    'word.placeholder': 'AUTOLAB',
    'btn.push': 'PUSH',
    'btn.reset': 'RESET',
    'seed.label': 'SEED',
    'speed.label': 'SPEED',
    'presets.label': 'TRY',
    'cam.side': 'SIDE',
    'cam.top': 'TOP',
    'cam.corner': 'CORNER',
    'telemetry.title': 'PLANNER TELEMETRY',
    'telemetry.status': 'STATUS',
    'telemetry.placed': 'PLACED',
    'telemetry.steps': 'PLANNER STEPS',
    'telemetry.pushes': 'PUSHES',
    'telemetry.time': 'SIM TIME',
    'telemetry.left': 'LEFT ARM',
    'telemetry.right': 'RIGHT ARM',
    'telemetry.letters': 'LETTERS',
    'status.running': 'RUNNING',
    'status.spelled': 'SPELLED',
    'status.incomplete': 'INCOMPLETE',
    'arm.idle': 'parked',
    'arm.plan': 'planning',
    'arm.goto': 'moving',
    'arm.push': 'pushing',
    'arm.settle': 'settling',
    'arm.done': 'done',
    'letter.waiting': 'waiting',
    'letter.working': 'pushing',
    'letter.placed': 'placed',
    'letter.failed': 'gave up',
    'letter.err': 'err',
    'banner.spelled': 'SPELLED',
    'banner.incomplete': 'INCOMPLETE',
    'banner.spelledSub': 'letters within ±10 mm · at rest',
    'banner.incompleteSub': 'letters placed within ±10 mm · at rest',
    'banner.missing': 'not placed',
    'hint': 'Drag to orbit · scroll to zoom · type a word and press PUSH · Enter runs it',
    'footnote': 'Push-X letter MPC adapted to a Rapier 2D twin · letter geometry, layout and reach maps from ehehee/push-alphabet',
    'loading': 'LOADING RAPIER + LETTER DATA…',
    'error.empty': 'Type a word first.',
    'error.invalid': 'Only the letters A-Z can be pushed (not {bad}).',
    'error.length': '{word} has {n} letters; at most {max} fit the row.',
    'error.row': '{word}: its row is {mm} mm long; at most {max} mm fits both arms (AUTOLAB is 644 mm). Use fewer or narrower letters.',
    'error.layout': 'No start layout packed for this seed. Try another seed.',
  },
  zh: {
    'title': '字母推排',
    'subtitle': '双 UR5e · 闭环推块规划',
    'lede': '输入 1–7 个字母，两只 UR5e 机械臂闭合夹爪当推头，把 3D 打印字母块推成一排拼出单词。',
    'word.label': '单词 · 1–7 个字母 A–Z',
    'word.placeholder': 'AUTOLAB',
    'btn.push': '开始推排',
    'btn.reset': '重置',
    'seed.label': '种子',
    'speed.label': '速度',
    'presets.label': '试试',
    'cam.side': '侧面',
    'cam.top': '俯视',
    'cam.corner': '角落',
    'telemetry.title': '规划器遥测',
    'telemetry.status': '状态',
    'telemetry.placed': '已就位',
    'telemetry.steps': '规划步数',
    'telemetry.pushes': '推挤次数',
    'telemetry.time': '仿真时间',
    'telemetry.left': '左臂',
    'telemetry.right': '右臂',
    'telemetry.letters': '字母状态',
    'status.running': '推排中',
    'status.spelled': '拼写成功',
    'status.incomplete': '未完成',
    'arm.idle': '待机',
    'arm.plan': '规划中',
    'arm.goto': '移动中',
    'arm.push': '推挤中',
    'arm.settle': '沉降中',
    'arm.done': '完成',
    'letter.waiting': '等待',
    'letter.working': '推挤中',
    'letter.placed': '已就位',
    'letter.failed': '已放弃',
    'letter.err': '误差',
    'banner.spelled': '拼写成功',
    'banner.incomplete': '未完成',
    'banner.spelledSub': '个字母位于目标 ±10 mm 内并静止',
    'banner.incompleteSub': '个字母位于目标 ±10 mm 内并静止',
    'banner.missing': '未就位',
    'hint': '拖拽旋转视角 · 滚轮缩放 · 输入单词后点“开始推排”，回车即可运行',
    'footnote': 'Push-X 字母 MPC 的浏览器适配（Rapier 2D 孪生）· 字母几何、排布与可达图来自 ehehee/push-alphabet',
    'loading': '正在加载 Rapier 与字母数据…',
    'error.empty': '请先输入一个单词。',
    'error.invalid': '只能推 A–Z 字母（不能有 {bad}）。',
    'error.length': '{word} 有 {n} 个字母，一排最多放 {max} 个。',
    'error.row': '{word}：整排长 {mm} mm，两只手臂最多够到 {max} mm（AUTOLAB 为 644 mm）。请减少字母或换窄一些的字母。',
    'error.layout': '这个种子排不出起点布局，换一个种子试试。',
  },
};

let currentLang = 'en';

export function detectLang() {
  const url = new URLSearchParams(location.search).get('lang');
  if (url === 'zh' || url === 'en') return url;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch { /* ignore storage failures */ }
  return navigator.language?.startsWith('zh') ? 'zh' : 'en';
}

export function getLang() { return currentLang; }

export function t(key) {
  const dict = STRINGS[currentLang] || STRINGS.en;
  return dict[key] ?? STRINGS.en[key] ?? key;
}

export function applyLang(lang) {
  currentLang = lang === 'zh' ? 'zh' : 'en';
  const dict = STRINGS[currentLang] || STRINGS.en;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (dict[key] != null) el.textContent = dict[key];
  });
  document.documentElement.lang = currentLang;
  document.dispatchEvent(new CustomEvent('langchange', { detail: currentLang }));
}

export function setLang(lang) {
  try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* ignore */ }
  applyLang(lang);
}
