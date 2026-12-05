import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import SmoothScroll from "@/components/SmoothScroll";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "AIRobotSim — 城市级具身智能仿真平台",
  description:
    "以 3D Gaussian Splatting 高保真重建为空间底座、真实 URDF 机器人为行为主体、物理级传感器与通信模型为感知通道的城市级数字孪生与多机器人集群仿真平台。",
  openGraph: {
    title: "AIRobotSim — 城市级具身智能仿真平台",
    description:
      "高保真城市数字孪生 × 多机器人集群协同 × 物理级感知与通信仿真",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="zh-CN"
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <SmoothScroll>
          <Navbar />
          {children}
          <Footer />
        </SmoothScroll>
      </body>
    </html>
  );
}
