import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { readSurvey } from "./load.mjs";

const file = fileURLToPath(new URL("./answers.sqlite", import.meta.url));

// A local notebook for the SQL demonstration. No bearer or screen tokens.
export function openAnswers(path = file, source = readSurvey()) {
  const revision = createHash("sha256").update(source).digest("hex");
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS interviews (
    id TEXT PRIMARY KEY, revision TEXT, status TEXT, answers TEXT
  )`);
  const save = db.prepare("INSERT OR REPLACE INTO interviews VALUES (?, ?, ?, ?)");
  return {
    save({ id, end, answers }) {
      const status = end?.status ?? "in_progress";
      save.run(id, revision, status, JSON.stringify(answers));
    },
    rows() {
      return db
        .prepare(
          `
        SELECT i.id, i.status, a.key AS question, i.answers -> a.key AS answer_json, a.type
        FROM interviews i, json_each(i.answers) a
        WHERE revision = ? ORDER BY i.rowid, a.key
      `,
        )
        .all(revision);
    },
    close() {
      db.close();
    },
  };
}
if (import.meta.main) {
  const db = openAnswers(file, readSurvey(process.argv[2]));
  console.table(db.rows());
  db.close();
}
