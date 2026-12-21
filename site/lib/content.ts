import videosJson from "@/content/videos.json";
import demosJson from "@/content/demos.json";
import modulesJson from "@/content/modules.json";
import metadataJson from "@/content/metadata.json";
import faqsJson from "@/content/faq.json";
import routeDemoJson from "@/content/route-demo.json";

/**
 * 内容数据双语约定：中文字段为原始键（title / description / ...），
 * 英文以 `<field>_en` 成对存在；英文缺失时回退中文。
 * UI 字符串（非内容数据）见 lib/strings.ts。
 */

export interface VideoItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  src: string;
  poster: string;
  duration: number;
  featured?: boolean;
  engine: string;
  category_en?: string;
  title_en?: string;
  subtitle_en?: string;
  description_en?: string;
  tags_en?: string[];
  engine_en?: string;
}

export interface RouteDemoChapter {
  step: number;
  start: number;
  end: number;
  title: string;
  description: string;
  source: string;
  badge: string;
  title_en?: string;
  description_en?: string;
  badge_en?: string;
  /** Build-only provenance used by the route video composer. */
  sourceClip?: {
    path: string;
    start: number;
    end: number;
    kind?: "image" | "video";
  };
}

export interface RouteDemoItem extends VideoItem {
  /** Shared `start` timestamps and `sourceClip` fields drive both rendering and player seek. */
  width: number;
  height: number;
  chapters: RouteDemoChapter[];
}

export interface DemoItem {
  id: string;
  /** 所属模块 slug，对应 content/modules.json 中的 ModuleItem.slug */
  category: string;
  title: string;
  description: string;
  src: string;
  tags: string[];
  /** 海报图：矩阵小窗口加载实时 iframe 前的静态占位（缺省为渐变占位） */
  poster?: string;
  /** 操作提示，显示在右上角胶囊标签（缺省为通用视角提示） */
  hint?: string;
  /** iframe 下方的说明文字 */
  footnote?: string;
  title_en?: string;
  description_en?: string;
  hint_en?: string;
  footnote_en?: string;
  tags_en?: string[];
}

export interface FaqItem {
  id: string;
  q: string;
  a: string;
  q_en?: string;
  a_en?: string;
}

export interface ModuleCapability {
  title: string;
  desc: string;
  title_en?: string;
  desc_en?: string;
}

/** 模块页生态外链卡（如 Live MuJoCo 官方在线版） */
export interface ModuleLinkItem {
  title: string;
  desc: string;
  href: string;
  /** 标题旁的小徽章，如「官方」 */
  badge?: string;
  title_en?: string;
  desc_en?: string;
  badge_en?: string;
}

export interface ModuleItem {
  /** 路由 slug（/modules/<slug>），同时是 DemoItem.category 的取值 */
  slug: string;
  name: string;
  tagline: string;
  description: string;
  capabilities: ModuleCapability[];
  /** 生态外链区（缺省不渲染），显示在在线体验与内核能力之间 */
  links?: ModuleLinkItem[];
  name_en?: string;
  tagline_en?: string;
  description_en?: string;
}

export interface SiteMetadata {
  name: string;
  version: string;
  tagline: string;
  description: string;
  stats: { label: string; value: string; label_en?: string; value_en?: string }[];
  links: { github: string };
  announcement?: { text: string; href: string; text_en?: string };
  tagline_en?: string;
  description_en?: string;
}

export type Lang = "en" | "zh";

/** 按语言取内容字段：en 缺失时回退中文原始值（字段值均为 string 或 string[]） */
export function pick<T extends object>(
  obj: T,
  field: string,
  lang: Lang
): string | string[] {
  // 接口类型无索引签名，经 unknown 转换后按字段名动态取值
  const record = obj as unknown as Record<string, unknown>;
  if (lang === "en") {
    const enVal = record[`${field}_en`];
    if (enVal !== undefined && enVal !== null && enVal !== "") return enVal as string | string[];
  }
  return record[field] as string | string[];
}

export function getVideos(): VideoItem[] {
  return videosJson.videos as VideoItem[];
}

export function getDemos(): DemoItem[] {
  return demosJson.demos as DemoItem[];
}

export function getModules(): ModuleItem[] {
  return modulesJson.modules as ModuleItem[];
}

export function getMetadata(): SiteMetadata {
  return metadataJson as SiteMetadata;
}

export function getFaqs(): FaqItem[] {
  return faqsJson.faqs as FaqItem[];
}

export function getRouteDemo(): RouteDemoItem {
  return routeDemoJson as RouteDemoItem;
}
