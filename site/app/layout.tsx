import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import SmoothScroll from "@/components/SmoothScroll";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { LangProvider } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "AIRobotSim — City-scale Embodied Intelligence Simulation Platform",
  description:
    "A city-scale digital twin and multi-robot swarm simulation platform built on a 3D Gaussian Splatting spatial foundation, real URDF robots, and physics-grade sensor and communication models.",
  openGraph: {
    title: "AIRobotSim — City-scale Embodied Intelligence Simulation Platform",
    description:
      "High-fidelity city digital twins × multi-robot swarm coordination × physics-grade sensing & communication simulation",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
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
