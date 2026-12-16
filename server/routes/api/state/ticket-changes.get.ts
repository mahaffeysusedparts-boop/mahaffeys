import { defineHandler } from "nitro";
import { createError, getQuery, setResponseHeader } from "nitro/h3";
import { requireUser } from "../../../utils/auth";
import { withTransaction } from "../../../utils/db";
import { ticketChanges } from "../../../utils/ticketSync";

export default defineHandler(async (event) => {
  await requireUser(event);
  const raw = getQuery(event);
  const sinceParam = String(raw.since ?? "").trim();
  const since = sinceParam ? new Date(sinceParam) : new Date(0);
  if (Number.isNaN(since.getTime())) throw createError({ statusCode: 400, statusMessage: "Provide a valid ISO timestamp for `since`" });
  const after = String(raw.after ?? "");
  const limit = Math.min(Math.max(Number(raw.limit) || 100, 1), 100);
  const changes = await withTransaction((client) => ticketChanges(client, since, after, limit));
  setResponseHeader(event, "Cache-Control", "no-store");
  return { changes, serverTime: new Date().toISOString() };
});
