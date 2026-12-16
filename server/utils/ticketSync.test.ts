import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { closeDatabase, withTransaction } from "./db";
import { projectOneTicket, ticketChanges } from "./ticketSync";

let directory: string | undefined;
afterEach(async () => {
  await closeDatabase();
  vi.unstubAllEnvs();
  if (directory) await rm(directory, { recursive: true, force: true });
  directory = undefined;
});

it("replaces one ticket and leaves the other ticket unread by the change feed", async () => {
  directory = await mkdtemp(join(tmpdir(), "mahaffeys-ticket-sync-"));
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("NITRO_PREVIEW_DATA_DIR", join(directory, "local-preview"));
  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO app_state(key, value, updated_at) VALUES ('mahaffeys_tickets', $1::jsonb, NOW())`,
      [JSON.stringify([{ id: "keep", note: "stays" }, { id: "change", note: "old" }])],
    );
    await projectOneTicket(client, { id: "change", note: "new" }, null);
    const stored = (await client.query("SELECT value FROM app_state WHERE key = 'mahaffeys_tickets'")).rows[0].value;
    expect(stored).toEqual([{ id: "keep", note: "stays" }, { id: "change", note: "new" }]);
    const changes = await ticketChanges(client, new Date(0), "", 20);
    expect(changes.map((row) => row.id)).toEqual(["change"]);
    expect(changes[0].document).toMatchObject({ note: "new" });
  });
});
