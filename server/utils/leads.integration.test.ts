import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { INSERT_LEAD_SQL } from "./leads";
import { leadsSchemaSql } from "./leadsSchema";

describe("leads table", () => {
  it("stores a lead once when the same Wix submission is inserted again", async () => {
    const database = new PGlite();
    await database.exec(leadsSchemaSql);
    const submitted = new Date("2026-12-21T18:30:00.000Z");
    const created = new Date("2026-12-21T18:31:00.000Z");
    const values = [
      "lead-1",
      "2004 Honda Civic",
      "Yes",
      "No",
      "(864) 555-0199",
      "NEW",
      null,
      null,
      "Wix Form",
      "sub-exact",
      submitted,
      created,
    ];

    const first = await database.query(INSERT_LEAD_SQL, values);
    const retry = await database.query(INSERT_LEAD_SQL, ["lead-2", ...values.slice(1)]);
    const manual = await database.query(INSERT_LEAD_SQL, ["lead-3", ...values.slice(1, 9), null, submitted, created]);
    const anotherManual = await database.query(INSERT_LEAD_SQL, ["lead-4", ...values.slice(1, 9), null, submitted, created]);
    const stored = await database.query<{ id: string }>("SELECT id FROM leads ORDER BY id");

    expect(first.rows).toHaveLength(1);
    expect(retry.rows).toHaveLength(0);
    expect(manual.rows).toHaveLength(1);
    expect(anotherManual.rows).toHaveLength(1);
    expect(stored.rows.map((row) => row.id)).toEqual(["lead-1", "lead-3", "lead-4"]);
    await database.close();
  });
});
