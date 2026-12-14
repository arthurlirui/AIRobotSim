import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { IO_FALLBACK_SCRIPT } from "@/lib/io-fallback";
import SmoothScroll from "@/components/SmoothScroll";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { LangProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "AIRobotSim — Real World to Simulation: building a better world",
  description:
    "By capturing the real world, we build virtual ones — assisting robot design, city construction, wireless communication simulation, traffic management and beyond. Every real-world decision, verified in simulation first.",
  openGraph: {
    title: "AIRobotSim — Real World to Simulation: building a better world",
    description:
      "Capture the real world, build virtual ones — robot design, city construction, wireless simulation and traffic management, verified in simulation first",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      {/* IO-dead webview 兜底：必须在任何依赖 IntersectionObserver 的
          库（motion whileInView / 懒挂载）工作之前执行，见 lib/io-fallback.ts */}
      <head>
        <script dangerouslySetInnerHTML={{ __html: IO_FALLBACK_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <LangProvider>
          <SmoothScroll>
            <Navbar />
            {children}
            <Footer />
          </SmoothScroll>
        </LangProvider>
      </body>
    </html>
  );
}
