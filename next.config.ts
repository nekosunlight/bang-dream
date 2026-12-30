import type { NextConfig } from "next";

const config: NextConfig = {
  // Two switches, both needed, to stop `next dev` from writing AGENTS.md into the repo.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Database drivers with native parts must be loaded by Node, not bundled.
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-libsql", "@libsql/client", "libsql"],
  env: { NEXT_PUBLIC_APP_VERSION: process.env.npm_package_version ?? "development" },
};

export default config;
