import { describe, expect, it } from "vitest";
import { pinSignInAllowed, resolveClientIp } from "./clientNetwork";

const trusted = ["127.0.0.1/32", "::1/128"];
const allowed = ["192.168.1.0/24", "127.0.0.1/32", "::1/128"];

describe("PIN client network", () => {
  it("allows a yard address that connected directly and ignores a spoofed header", () => {
    const ip = resolveClientIp({ socketAddress: "192.168.1.50", xRealIp: "8.8.8.8", trustedProxies: trusted });
    expect(pinSignInAllowed(ip, allowed)).toBe(true);
    const spoofed = resolveClientIp({ socketAddress: "203.0.113.8", xRealIp: "192.168.1.50", trustedProxies: trusted });
    expect(pinSignInAllowed(spoofed, allowed)).toBe(false);
  });

  it("uses X-Real-IP from local nginx and fails closed when that header is missing", () => {
    expect(pinSignInAllowed(resolveClientIp({ socketAddress: "::ffff:127.0.0.1", xRealIp: "192.168.1.42", trustedProxies: trusted }), allowed)).toBe(true);
    expect(pinSignInAllowed(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: "8.8.8.8", trustedProxies: trusted }), allowed)).toBe(false);
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: null, trustedProxies: trusted })).toBeNull();
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: null, trustedProxies: trusted, allowTrustedSocket: true })).toBe("127.0.0.1");
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: "192.168.1.5, 8.8.8.8", trustedProxies: trusted })).toBeNull();
  });
});
