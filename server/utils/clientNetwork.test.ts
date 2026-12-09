import { describe, expect, it } from "vitest";
import { ipInCidr, pinSignInAllowed, resolveClientIp } from "./clientNetwork";

const trusted = ["127.0.0.1/32", "::1/128"];
const allowed = ["192.168.1.0/24", "127.0.0.1/32", "::1/128"];

describe("PIN client network", () => {
  it("allows a yard LAN address that connected directly", () => {
    const ip = resolveClientIp({ socketAddress: "192.168.1.50", xRealIp: "1.2.3.4", trustedProxies: trusted });
    expect(ip).toBe("192.168.1.50");
    expect(pinSignInAllowed(ip, allowed)).toBe(true);
  });

  it("rejects a public address and ignores a spoofed LAN header", () => {
    const ip = resolveClientIp({
      socketAddress: "203.0.113.8",
      xRealIp: "192.168.1.50",
      trustedProxies: trusted,
    });
    expect(ip).toBe("203.0.113.8");
    expect(pinSignInAllowed(ip, allowed)).toBe(false);
  });

  it("uses X-Real-IP from nginx on localhost and not a spoofed X-Forwarded-For", () => {
    const ip = resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: "192.168.1.42", trustedProxies: trusted });
    expect(pinSignInAllowed(ip, allowed)).toBe(true);
    const remote = resolveClientIp({ socketAddress: "::ffff:127.0.0.1", xRealIp: "8.8.8.8", trustedProxies: trusted });
    expect(pinSignInAllowed(remote, allowed)).toBe(false);
  });

  it("fails closed when the proxy does not say who the client is", () => {
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: null, trustedProxies: trusted })).toBeNull();
    expect(resolveClientIp({ socketAddress: "127.0.0.1", xRealIp: "192.168.1.5, 8.8.8.8", trustedProxies: trusted })).toBeNull();
    expect(pinSignInAllowed(null, allowed)).toBe(false);
  });

  it("treats localhost itself as on the yard network", () => {
    expect(pinSignInAllowed("127.0.0.1", allowed)).toBe(true);
    expect(pinSignInAllowed("::1", allowed)).toBe(true);
    expect(ipInCidr("192.168.1.0", "192.168.1.0/24")).toBe(true);
    expect(ipInCidr("192.168.2.1", "192.168.1.0/24")).toBe(false);
  });
});
