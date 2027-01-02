import { describe, expect, it } from "vitest";
import { supplementalBackupTables } from "./workforceSchema";

describe("supplemental backup tables", () => {
  it("includes learn, uploads, users, and the new workforce tables", () => {
    const names = supplementalBackupTables.map((entry) => entry.table);
    expect(names).toEqual(expect.arrayContaining([
      "learn_resources", "media_uploads", "users", "employees", "employee_certifications", "machine_checks", "incidents",
      "end_of_day_entries", "copart_lots", "copart_settings", "yard_closeout_migrations",
      "equipment_hour_readings", "equipment_service_photos",
    ]));
    expect(names[0]).toBe("users");
  });
});
