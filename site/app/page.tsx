import AnnouncementBanner from "@/components/AnnouncementBanner";
import Hero from "@/components/Hero";
import Solutions from "@/components/Solutions";
import DemoShowcase from "@/components/DemoShowcase";
import HowItWorks from "@/components/HowItWorks";
import Pipeline from "@/components/Pipeline";
import Faq from "@/components/Faq";
import { getDemos, getFaqs, getModules, getRouteDemo } from "@/lib/content";

export default function Home() {
  const demos = getDemos();
  const modules = getModules();
  const faqs = getFaqs();
  const routeDemo = getRouteDemo();

  return (
    <main className="flex flex-1 flex-col">
      <AnnouncementBanner />
      <Hero />
      <Solutions modules={modules} demos={demos} />
      <DemoShowcase demos={demos} />
      <HowItWorks demo={routeDemo} />
      <Pipeline />
      <Faq faqs={faqs} />
    </main>
  );
}
