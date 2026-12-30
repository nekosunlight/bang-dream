import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const migrations = new URL("../../prisma/migrations/", import.meta.url);

/** An empty database file with the project's real migrations applied. */
export function createDatabaseFile(): { url: string; remove: () => void } {
  const folder = mkdtempSync(path.join(tmpdir(), "our-notes-"));
  const file = path.join(folder, "test.db");
  const db = new DatabaseSync(file);
  for (const entry of readdirSync(migrations, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name).sort()) db.exec(readFileSync(new URL(`${entry}/migration.sql`, migrations), "utf8"));
  db.close();
  return { url: `file:${file}`, remove: () => rmSync(folder, { recursive: true, force: true }) };
}
