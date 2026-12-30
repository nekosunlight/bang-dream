import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DISPLAY_SCRIPT, DisplayProvider } from "../components/display.tsx";
import { GameDataProvider } from "../components/game-data-provider.tsx";
import { Shell } from "../components/shell.tsx";
import { WorkspaceProvider } from "../components/workspace-provider.tsx";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Our Notes Team Builder", template: "%s | Our Notes" },
  description: "Build teams for BanG Dream! Our Notes and see where every point of Total Power comes from.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: DISPLAY_SCRIPT }} /></head>
      <body>
        <DisplayProvider><WorkspaceProvider><GameDataProvider><Shell>{children}</Shell></GameDataProvider></WorkspaceProvider></DisplayProvider>
      </body>
    </html>
  );
}
