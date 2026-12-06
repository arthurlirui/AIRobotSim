// Bilingual UI strings (English / 简体中文) for the Hexapod Playground demo.

const STORAGE_KEY = 'hexapod-playground.lang';

export const STRINGS = {
  en: {
    'app.title': 'Hexapod Playground',
    'app.subtitle': '18-SERVO LEGGED ROBOT LAB',
    'mode.ik': 'IK Pose',
    'mode.gait': 'Walking Gaits',
    'ui.play': 'Play',
    'ui.pause': 'Pause',
    'ui.reset': 'Reset',
    'panel.ik': 'Inverse Kinematics Target',
    'panel.gait': 'Gait Parameters',
    'panel.dimensions': 'Dimensions',
    'ik.tx': 'Shift x (body length ×)',
    'ik.ty': 'Shift y (body width ×)',
    'ik.tz': 'Height shift (leg length ×)',
    'ik.rx': 'Rotate about x (°)',
    'ik.ry': 'Rotate about y (°)',
    'ik.rz': 'Rotate about z (°)',
    'ik.hipStance': 'Hip stance (°)',
    'ik.legStance': 'Leg stance (°)',
    'gait.gaitType': 'Gait',
    'gait.walkMode': 'Mode',
    'gait.tripod': 'Tripod',
    'gait.ripple': 'Ripple',
    'gait.walking': 'Walking',
    'gait.rotating': 'Rotating',
    'gait.hipSwing': 'Hip swing (°)',
    'gait.liftSwing': 'Lift swing (°)',
    'gait.stepCount': 'Steps per cycle',
    'gait.speed': 'Playback speed',
    'dim.front': 'Body front (mm)',
    'dim.side': 'Body side (mm)',
    'dim.middle': 'Body middle (mm)',
    'dim.coxia': 'Coxia (mm)',
    'dim.femur': 'Femur (mm)',
    'dim.tibia': 'Tibia (mm)',
    'status.ikOk': 'IK solution found — 18 joint angles driving the pose',
    'status.ikFail': 'No solution: ',
    'status.gaitReady': 'Gait sequence solved — press Play',
    'status.gaitFail': 'No gait for this pose, try smaller swings',
    'status.gaitPlaying': 'Walking · frame {i}/{n}',
    'angle.alpha': 'α coxia',
    'angle.beta': 'β femur',
    'angle.gamma': 'γ tibia',
    'leg.rightMiddle': 'R-Mid',
    'leg.rightFront': 'R-Front',
    'leg.leftFront': 'L-Front',
    'leg.leftMiddle': 'L-Mid',
    'leg.leftBack': 'L-Back',
    'leg.rightBack': 'R-Back',
  },
  zh: {
    'app.title': '六足机器人实验台',
    'app.subtitle': '18 舵机足式机器人实验室',
    'mode.ik': '逆运动学姿态',
    'mode.gait': '行走步态',
    'ui.play': '播放',
    'ui.pause': '暂停',
    'ui.reset': '重置',
    'panel.ik': '逆运动学目标',
    'panel.gait': '步态参数',
    'panel.dimensions': '结构尺寸',
    'ik.tx': 'x 平移（体长倍数）',
    'ik.ty': 'y 平移（体宽倍数）',
    'ik.tz': '高度偏移（腿长倍数）',
    'ik.rx': '绕 x 旋转（°）',
    'ik.ry': '绕 y 旋转（°）',
    'ik.rz': '绕 z 旋转（°）',
    'ik.hipStance': '髋部站姿（°）',
    'ik.legStance': '腿部站姿（°）',
    'gait.gaitType': '步态',
    'gait.walkMode': '模式',
    'gait.tripod': '三角步态',
    'gait.ripple': '波纹步态',
    'gait.walking': '行走',
    'gait.rotating': '原地旋转',
    'gait.hipSwing': '髋摆幅（°）',
    'gait.liftSwing': '抬腿幅（°）',
    'gait.stepCount': '每周期步数',
    'gait.speed': '播放速度',
    'dim.front': '机身前段（mm）',
    'dim.side': '机身侧段（mm）',
    'dim.middle': '机身中段（mm）',
    'dim.coxia': '髋节（mm）',
    'dim.femur': '股节（mm）',
    'dim.tibia': '胫节（mm）',
    'status.ikOk': '已求出逆解 — 18 个关节角驱动当前姿态',
    'status.ikFail': '无解：',
    'status.gaitReady': '步态序列已生成 — 点击播放',
    'status.gaitFail': '当前姿态无法生成步态，试试更小的摆幅',
    'status.gaitPlaying': '行走中 · 第 {i}/{n} 帧',
    'angle.alpha': 'α 髋角',
    'angle.beta': 'β 股角',
    'angle.gamma': 'γ 胫角',
    'leg.rightMiddle': '右中',
    'leg.rightFront': '右前',
    'leg.leftFront': '左前',
    'leg.leftMiddle': '左中',
    'leg.leftBack': '左后',
    'leg.rightBack': '右后',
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

export function t(key, vars) {
  let str = STRINGS[currentLang][key] ?? STRINGS.en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      str = str.replaceAll(`{${name}}`, String(value));
    }
  }
  return str;
}

export function applyStrings() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  const langBtn = document.getElementById('btn-lang');
  if (langBtn) langBtn.textContent = currentLang === 'zh' ? 'EN' : '中文';
}
