import type { Metadata } from "next";
import { Songs } from "../../components/pages/songs.tsx";

export const metadata: Metadata = { title: "Songs & Charts" };

export default function Page() {
  return <Songs />;
}
