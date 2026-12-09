import { defineHandler } from "nitro";
import { requireAdmin, toPublicUser, type UserRow } from "../../../utils/auth";
import { query } from "../../../utils/db";
import { ensurePinTables } from "../../../utils/pinLogin";

export default defineHandler(async (event) => {
  await requireAdmin(event);
  await ensurePinTables();
  const result = await query<UserRow & { has_pin: boolean }>(`
    SELECT u.*, (p.user_id IS NOT NULL) AS has_pin
    FROM users u
    LEFT JOIN user_pins p ON p.user_id = u.id
    ORDER BY u.created_at DESC
  `);
  return { users: result.rows.map((row) => ({ ...toPublicUser(row), hasPin: row.has_pin === true })) };
});
