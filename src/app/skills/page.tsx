import type { Metadata } from "next";
import { SkillAnalysis } from "../../components/pages/skills.tsx";

export const metadata: Metadata = { title: "Skill Analysis" };

export default function Page() {
  return <SkillAnalysis />;
}
