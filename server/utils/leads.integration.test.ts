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
      "Jane Doe",
      "Lancaster, SC",
      "2004 Honda Civic",
      "Yes",
      "No",
      "(864) 555-0199",
      "Needs a tow",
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
    const manual = await database.query(INSERT_LEAD_SQL, ["lead-3", ...values.slice(1, 12), null, submitted, created]);
    const anotherManual = await database.query(INSERT_LEAD_SQL, ["lead-4", ...values.slice(1, 12), null, submitted, created]);
    const stored = await database.query<{ id: string; seller_name: string; location: string }>("SELECT id, seller_name, location FROM leads ORDER BY id");

    expect(first.rows).toHaveLength(1);
    expect(retry.rows).toHaveLength(0);
    expect(manual.rows).toHaveLength(1);
    expect(anotherManual.rows).toHaveLength(1);
    expect(stored.rows.map((row) => row.id)).toEqual(["lead-1", "lead-3", "lead-4"]);
    expect(stored.rows[0]).toMatchObject({ seller_name: "Jane Doe", location: "Lancaster, SC" });
    await database.close();
  });

  it("adds name, location, other info, Forwarded status, and forwarding history onto an older leads table", async () => {
    const database = new PGlite();
    await database.exec(`
      CREATE TABLE leads (
        id TEXT PRIMARY KEY,
        year_make_model TEXT NOT NULL,
        runs TEXT NOT NULL CHECK (runs IN ('Yes', 'No', 'Unknown')),
        has_title TEXT NOT NULL CHECK (has_title IN ('Yes', 'No', 'Unknown')),
        phone TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('NEW', 'CALLED', 'QUOTED', 'BOUGHT', 'PASSED')),
        quoted_amount NUMERIC(12, 2),
        notes TEXT,
        source TEXT NOT NULL,
        external_submission_id TEXT,
        submitted_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await database.query(`
      INSERT INTO leads (id, year_make_model, runs, has_title, phone, status, source, submitted_at)
      VALUES ('lead-old', '1998 Ford F150', 'No', 'Yes', '8645550100', 'CALLED', 'Manual', NOW())
    `);
    await database.exec(leadsSchemaSql);
    await database.query("UPDATE leads SET status = 'FORWARDED', seller_name = 'Pat', location = 'Rock Hill', other_info = 'No keys' WHERE id = 'lead-old'");
    await database.query(`
      INSERT INTO lead_forwards (id, lead_id, phone, method, message_body, sms_sent, forwarded_by_name)
      VALUES ('fwd-1', 'lead-old', '8035550100', 'messages', 'Mahaffey lead', FALSE, 'Yard Manager')
    `);
    const lead = await database.query<{ status: string; seller_name: string; other_info: string }>("SELECT status, seller_name, other_info FROM leads WHERE id = 'lead-old'");
    const forwards = await database.query<{ phone: string }>("SELECT phone FROM lead_forwards WHERE lead_id = 'lead-old'");
    expect(lead.rows[0]).toMatchObject({ status: "FORWARDED", seller_name: "Pat", other_info: "No keys" });
    expect(forwards.rows[0]?.phone).toBe("8035550100");
    await database.close();
  });
});
