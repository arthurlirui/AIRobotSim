import videosJson from "@/content/videos.json";
import demosJson from "@/content/demos.json";
import metadataJson from "@/content/metadata.json";
import faqsJson from "@/content/faq.json";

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
}

export interface DemoItem {
  id: string;
  title: string;
  description: string;
  src: string;
  tags: string[];
  /** 操作提示，显示在右上角胶囊标签（缺省为通用视角提示） */
  hint?: string;
  /** iframe 下方的说明文字 */
  footnote?: string;
}

export interface FaqItem {
  id: string;
  q: string;
  a: string;
}

export interface SiteMetadata {
  name: string;
  version: string;
  tagline: string;
  description: string;
  stats: { label: string; value: string }[];
  links: { github: string };
  announcement?: { text: string; href: string };
}

export function getVideos(): VideoItem[] {
  return videosJson.videos as VideoItem[];
}

export function getDemos(): DemoItem[] {
  return demosJson.demos as DemoItem[];
}

export function getMetadata(): SiteMetadata {
  return metadataJson as SiteMetadata;
}

export function getFaqs(): FaqItem[] {
  return faqsJson.faqs as FaqItem[];
}
