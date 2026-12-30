import type { Metadata } from "next";
import { CardCollection } from "../../components/pages/cards.tsx";

export const metadata: Metadata = { title: "Card Collection" };

export default function Page() {
  return <CardCollection />;
}
