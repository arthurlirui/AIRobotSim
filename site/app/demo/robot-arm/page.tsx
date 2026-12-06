import type { Metadata } from "next";
import RobotArmDemo from "@/components/RobotArmDemo";

export const metadata: Metadata = {
  title: "Robot Arm Simulator Demo — AIRobotSim",
  description:
    "Browser-based six-axis industrial robot arm: joint control, forward/inverse kinematics, automatic pick & place and simulated sensor telemetry, with five switchable color themes.",
};

export default function RobotArmDemoPage() {
  return <RobotArmDemo />;
}
