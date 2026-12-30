import type { NextConfig } from "next";

const config: NextConfig = {
  // Two switches, both needed, to stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  env: { NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? "development" },
};

export default config;
