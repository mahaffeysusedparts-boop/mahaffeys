import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { ensureWorkforceTables } from "./workforceSchema";

describe("workforce schema", () => {
  it("creates the certification, training, and employee tables", async () => {
    const database = new PGlite();
    await database.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        username TEXT NOT NULL,
        email TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        approved_at TIMESTAMPTZ,
        approved_by TEXT,
        updated_at TIMESTAMPTZ
      );
    `);
    await ensureWorkforceTables(database);
    const types = await database.query<{ id: string }>("SELECT id FROM certification_types ORDER BY sort_order");
    expect(types.rows.map((row) => row.id)).toContain("forklift");
    expect(types.rows.map((row) => row.id)).toContain("front_end_loader");
    const template = await database.query("SELECT name, kind FROM training_templates WHERE id = 'new-hire'");
    expect(template.rows[0]).toMatchObject({ name: "New hire checklist", kind: "new_hire" });
    await database.close();
  });
});
