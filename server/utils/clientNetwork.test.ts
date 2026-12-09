import { describe, expect, it } from "vitest";
import { pinSignInAllowed, resolveClientIp } from "./clientNetwork";

const trusted = ["127.0.0.1/32", "::1/128", "172.16.0.0/12"];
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
  });

  it("trusts the Docker nginx container only as a proxy, and uses the real client address", () => {
    const yard = resolveClientIp({ socketAddress: "172.18.0.5", xRealIp: "192.168.1.40", trustedProxies: trusted });
    expect(pinSignInAllowed(yard, allowed)).toBe(true);
    const cell = resolveClientIp({ socketAddress: "172.18.0.5", xRealIp: "8.8.8.8", trustedProxies: trusted });
    expect(pinSignInAllowed(cell, allowed)).toBe(false);
    expect(resolveClientIp({ socketAddress: "172.18.0.5", xRealIp: null, trustedProxies: trusted })).toBeNull();
    expect(pinSignInAllowed("172.18.0.5", allowed)).toBe(false);
    const spoofed = resolveClientIp({ socketAddress: "203.0.113.9", xRealIp: "192.168.1.40", trustedProxies: trusted });
    expect(spoofed).toBe("203.0.113.9");
    expect(pinSignInAllowed(spoofed, allowed)).toBe(false);
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: null, trustedProxies: trusted, allowTrustedSocket: true })).toBe("127.0.0.1");
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: "192.168.1.5, 8.8.8.8", trustedProxies: trusted })).toBeNull();
  });
});
