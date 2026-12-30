// Runs before `npm run dev` and `npm start`: makes sure the settings file, the database tables
// and the Prisma client exist. `migrate deploy` only adds what is missing; it never resets data.
import { spawnSync } from "node:child_process";
import { constants, copyFileSync, existsSync } from "node:fs";

if (!existsSync(".env") && !process.env.DATABASE_URL) {
  copyFileSync(".env.example", ".env", constants.COPYFILE_EXCL);
  console.log("Created .env from .env.example");
}
for (const args of [["migrate", "deploy"], ["generate", "--no-hints"]]) {
  const { status } = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], { stdio: "inherit" });
  if (status !== 0) {
    console.error(`\nThe database could not be prepared (prisma ${args.join(" ")}). Nothing was deleted.`);
    process.exit(status ?? 1);
  }
}
