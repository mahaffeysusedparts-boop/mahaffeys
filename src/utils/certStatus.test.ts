import { describe, expect, it } from "vitest";
import { CERTIFICATION_TYPE_SEEDS, addMonths, certWindow, expiryFromIssue } from "./certStatus";

describe("certification defaults", () => {
  it("gives forklift a 36-month card and leaves machine sign-offs open", () => {
    expect(CERTIFICATION_TYPE_SEEDS.find((type) => type.id === "forklift")?.defaultValidMonths).toBe(36);
    expect(CERTIFICATION_TYPE_SEEDS.filter((type) => type.kind === "machine_signoff").map((type) => type.defaultValidMonths)).toEqual([null, null, null]);
  });

  it("adds months without rolling past the end of a short month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-03-14", 36)).toBe("2029-03-14");
    expect(expiryFromIssue("2026-03-14", 36)).toBe("2029-03-14");
    expect(expiryFromIssue("2026-03-14", null)).toBeNull();
  });

  it("marks the 30-day window due soon and earlier dates overdue", () => {
    expect(certWindow("2026-01-01", "2026-01-15")).toBe("overdue");
    expect(certWindow("2026-01-15", "2026-01-15")).toBe("due_soon");
    expect(certWindow("2026-02-14", "2026-01-15")).toBe("due_soon");
    expect(certWindow("2026-02-15", "2026-01-15")).toBe("current");
    expect(certWindow(null, "2026-01-15")).toBe("current");
  });
});
