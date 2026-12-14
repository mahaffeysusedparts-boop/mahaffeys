import { describe, expect, it } from "vitest";
import { supplementalBackupTables } from "./workforceSchema";

describe("supplemental backup tables", () => {
  it("includes learn, uploads, users, and the new workforce tables", () => {
    const names = supplementalBackupTables.map((entry) => entry.table);
    expect(names).toEqual(expect.arrayContaining(["learn_resources", "media_uploads", "users", "employees", "employee_certifications", "machine_checks", "incidents"]));
    expect(names[0]).toBe("users");
  });
});
