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
  title: "AIRobotSim · Real world to simulation",
  description:
    "Streets, robots and radio links become computable worlds. Every decision is rehearsed in simulation before it meets reality.",
  openGraph: {
    title: "AIRobotSim · Real world to simulation",
    description:
      "Streets, robots and radio links become computable worlds. Every decision is rehearsed in simulation before it meets reality.",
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
