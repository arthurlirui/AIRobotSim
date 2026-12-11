// Bilingual UI strings (English / 简体中文).
// Language is resolved from: ?lang= URL param → localStorage → browser default.
// The demo defaults to English to match the site's demo conventions.

const STORAGE_KEY = "balance-bot.lang";

export const STRINGS = {
  en: {
    "app.title": "Balance Bot",
    "app.subtitle": "PUSH-RECOVERY HUMANOID",
    "ui.push": "PUSH",
    "push.left": "Left",
    "push.right": "Right",
    "push.fwd": "Forward",
    "push.back": "Back",
    "push.shove": "Shove!",
    "push.ball": "Throw ball",
    "ui.reset": "Reset",
    "ui.balance": "Balance",
    "ui.debug": "Debug",
    "status.mode": "STATE",
    "status.tilt": "TILT",
    "status.vel": "COM VEL",
    "status.arm": "REFLEX",
    "mode.stand": "STANDING",
    "mode.step": "STEPPING",
    "mode.fallen": "FALLEN",
    "mode.off": "PASSIVE",
    "hint": "Arrows push · click the robot to shove it · B ball · R reset · Space balance on/off",
    "footnote": "Rapier rigid bodies · implicit joint servos · sticky-sole anchors · capture-point stepping",
  },
  zh: {
    "app.title": "平衡机器人",
    "app.subtitle": "推不倒的人形机器人",
    "ui.push": "推它",
    "push.left": "向左",
    "push.right": "向右",
    "push.fwd": "向前",
    "push.back": "向后",
    "push.shove": "猛推！",
    "push.ball": "扔球",
    "ui.reset": "重置",
    "ui.balance": "平衡",
    "ui.debug": "调试",
    "status.mode": "状态",
    "status.tilt": "倾角",
    "status.vel": "质心速度",
    "status.arm": "反射",
    "mode.stand": "站立",
    "mode.step": "跨步中",
    "mode.fallen": "倒地",
    "mode.off": "被动",
    "hint": "方向键推搡 · 点击机器人推一把 · B 扔球 · R 重置 · 空格 开关平衡",
    "footnote": "Rapier 刚体 · 隐式关节伺服 · 粘性脚底锚定 · 捕获点跨步",
  },
};

export function detectLang() {
  const url = new URLSearchParams(location.search).get("lang");
  if (url === "zh" || url === "en") return url;
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "zh" || saved === "en") return saved;
  return navigator.language?.startsWith("zh") ? "zh" : "en";
}

export function setLang(lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  applyLang(lang);
  document.dispatchEvent(new CustomEvent("langchange", { detail: lang }));
}

export function applyLang(lang) {
  const dict = STRINGS[lang] || STRINGS.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key] != null) el.textContent = dict[key];
  });
  document.documentElement.lang = lang;
}
