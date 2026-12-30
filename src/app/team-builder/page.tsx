import type { Metadata } from "next";
import { TeamBuilder } from "../../components/pages/team-builder.tsx";

export const metadata: Metadata = { title: "Team Builder" };

export default function Page() {
  return <TeamBuilder />;
}
