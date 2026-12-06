import type { Metadata } from "next";
import SmartFactoryTwinDemo from "@/components/SmartFactoryTwinDemo";

export const metadata: Metadata = {
  title: "Smart Factory Twin Demo — AIRobotSim",
  description:
    "A browser-based smart factory digital twin: twin six-axis robot cells reusing the arm simulator's FK/IK modules, conveyor feeding, looping AGV logistics, live production KPIs and injectable fault drills.",
};

export default function SmartFactoryTwinDemoPage() {
  return <SmartFactoryTwinDemo />;
}
