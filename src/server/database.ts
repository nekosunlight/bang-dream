import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { Prisma, PrismaClient } from "@prisma/client";
import path from "node:path";

/** Prisma's command line reads a relative file path from the prisma folder, so the app must too. */
export function databaseUrl(value = process.env.DATABASE_URL ?? "file:./dev.db"): string {
  if (!value.startsWith("file:")) throw new Error("Only SQLite (a file: DATABASE_URL) is set up. See docs/ARCHITECTURE.md for PostgreSQL.");
  const file = value.slice("file:".length);
  return `file:${path.isAbsolute(file) ? file : path.resolve(process.cwd(), "prisma", file)}`;
}

const BUSY_WAIT_MS = 5000;

/** SQLite lets one connection write at a time, and this driver reports "busy" at once instead of waiting. */
async function whenFree<T>(run: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + BUSY_WAIT_MS;
  for (;;) {
    try {
      return await run();
    } catch (error) {
      const busy = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P1008";
      if (!busy || Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10 + Math.random() * 40));
    }
  }
}

export async function openDatabase(url: string): Promise<PrismaClient> {
  // Same date format as Prisma's own SQLite engine, so both can use one file.
  const db = new PrismaClient({ adapter: new PrismaLibSQL({ url }, { timestampFormat: "unixepoch-ms" }) });
  // Lets the status page read while an import is being saved.
  await whenFree(() => db.$queryRawUnsafe("PRAGMA journal_mode = WAL"));
  // The extension only adds waiting, so callers can treat it as the plain client.
  return db.$extends({ query: { $allOperations: ({ args, query }) => whenFree(() => query(args)) } }) as unknown as PrismaClient;
}
