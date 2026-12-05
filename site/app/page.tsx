import AnnouncementBanner from "@/components/AnnouncementBanner";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import Features from "@/components/Features";
import DemoWall from "@/components/DemoWall";
import LiveDemo from "@/components/LiveDemo";
import Pipeline from "@/components/Pipeline";
import Faq from "@/components/Faq";
import { getDemos, getFaqs, getVideos } from "@/lib/content";

export default function Home() {
  const videos = getVideos();
  const demos = getDemos();
  const faqs = getFaqs();

  return (
    <main className="flex flex-1 flex-col">
      <AnnouncementBanner />
      <Hero />
      <HowItWorks />
      <Features />
      <DemoWall videos={videos} />
      <LiveDemo demos={demos} />
      <Pipeline />
      <Faq faqs={faqs} />
    </main>
  );
}
