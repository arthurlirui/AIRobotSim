"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { strings, type Lang, type Strings } from "@/lib/strings";

/**
 * 全站语言上下文：默认英语（开发/部署默认语言），用户可切换为中文。
 * 语言值存放在 localStorage（airobotsim.lang），经 useSyncExternalStore 读取：
 * SSR / 水合期间恒为 en（getServerSnapshot），水合完成后自动切换到已存偏好，
 * 不会产生水合不匹配告警；切换后同步 <html lang>。
 */

const STORAGE_KEY = "airobotsim.lang";
const CHANGE_EVENT = "airobotsim:langchange";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // 多标签页同步
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** 客户端快照：localStorage（无记录视为默认 en） */
function getSnapshot(): Lang {
  return window.localStorage.getItem(STORAGE_KEY) === "zh" ? "zh" : "en";
}

/** 服务端快照：恒为默认语言 */
function getServerSnapshot(): Lang {
  return "en";
}

function setStoredLang(lang: Lang) {
  window.localStorage.setItem(STORAGE_KEY, lang);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** 当前语言的 UI 字典 */
  t: Strings;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  setLang: () => {},
  t: strings.en,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  const setLang = useCallback((l: Lang) => setStoredLang(l), []);

  return (
    <I18nContext.Provider value={{ lang, setLang, t: strings[lang] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
