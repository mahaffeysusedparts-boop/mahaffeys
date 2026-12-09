import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./auth";
import { canResetPin, isPin } from "./pinFormat";

describe("PIN format", () => {
  it("accepts 4 to 6 digits and rejects everything else", () => {
    expect(isPin("1234")).toBe(true);
    expect(isPin("123456")).toBe(true);
    expect(isPin("123")).toBe(false);
    expect(isPin("1234567")).toBe(false);
    expect(isPin("12a4")).toBe(false);
  });

  it("stores a PIN with the same scrypt hash as a password, not the digits", () => {
    const stored = hashPassword("2468");
    expect(stored).not.toContain("2468");
    expect(verifyPassword("2468", stored)).toBe(true);
    expect(verifyPassword("2469", stored)).toBe(false);
  });

  it("lets an administrator or yard manager reset someone else's PIN", () => {
    expect(canResetPin("admin")).toBe(true);
    expect(canResetPin("yard_manager")).toBe(true);
    expect(canResetPin("scale_operator")).toBe(false);
    expect(canResetPin("yard_employee")).toBe(false);
  });
});
