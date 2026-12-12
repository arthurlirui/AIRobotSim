import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ModulePage from "@/components/ModulePage";
import { getDemos, getModules } from "@/lib/content";

/** 四个模块页全部静态预渲染 */
export function generateStaticParams() {
  return getModules().map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/modules/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const mod = getModules().find((m) => m.slug === slug);
  if (!mod) return {};
  const name = mod.name_en ?? mod.name;
  const tagline = mod.tagline_en ?? mod.tagline;
  return {
    title: `${name} — AIRobotSim`,
    description: tagline,
  };
}

export default async function ModulePageRoute({
  params,
}: PageProps<"/modules/[slug]">) {
  const { slug } = await params;
  const modules = getModules();
  const mod = modules.find((m) => m.slug === slug);
  if (!mod) notFound();
  const demos = getDemos().filter((d) => d.category === slug);
  return <ModulePage module={mod} demos={demos} modules={modules} />;
}
