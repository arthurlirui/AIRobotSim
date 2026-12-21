import AnnouncementBanner from "@/components/AnnouncementBanner";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import Features from "@/components/Features";
import DemoWall from "@/components/DemoWall";
import DemoMatrix from "@/components/DemoMatrix";
import Pipeline from "@/components/Pipeline";
import Faq from "@/components/Faq";
import { getDemos, getFaqs, getModules, getRouteDemo, getVideos } from "@/lib/content";

export default function Home() {
  const videos = getVideos();
  const demos = getDemos();
  const modules = getModules();
  const faqs = getFaqs();
  const routeDemo = getRouteDemo();

  return (
    <main className="flex flex-1 flex-col">
      <AnnouncementBanner />
      <Hero />
      <HowItWorks demo={routeDemo} />
      <Features />
      <DemoWall videos={videos} />
      <DemoMatrix demos={demos} modules={modules} />
      <Pipeline />
      <Faq faqs={faqs} />
    </main>
  );
}
