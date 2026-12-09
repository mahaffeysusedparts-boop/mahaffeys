/**
 * Client IP for PIN sign-in.
 *
 * The yard server sits behind nginx on the same machine (127.0.0.1:3000).
 * Every request's socket address is then the proxy, not the person.
 * Forwarded headers are trusted only from PIN_TRUSTED_PROXIES.
 * X-Real-IP is used because this repo's nginx sets it to $remote_addr.
 * X-Forwarded-For is ignored: a caller can put a LAN address at the front
 * and nginx's $proxy_add_x_forwarded_for keeps that spoofed value.
 */

export interface ClientIpInput {
  socketAddress?: string | null;
  xRealIp?: string | null;
  trustedProxies: string[];
}

const IPV4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export function normalizeIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let ip = value.trim();
  if (!ip || ip.includes(",")) return null;
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zone = ip.indexOf("%");
  if (zone >= 0) ip = ip.slice(0, zone);
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice("::ffff:".length);
    if (IPV4.test(mapped)) return mapped;
  }
  if (IPV4.test(ip)) return ip;
  if (ip.includes(":")) return canonicalIpv6(ip);
  return null;
}

function canonicalIpv6(ip: string): string | null {
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const expand = (part: string) => (part ? part.split(":") : []);
  let groups = expand(halves[0]);
  if (halves.length === 2) {
    const tail = expand(halves[1]);
    if (groups.length + tail.length > 7) return null;
    groups = [...groups, ...Array(8 - groups.length - tail.length).fill("0"), ...tail];
  }
  if (groups.length !== 8) return null;
  const parsed = groups.map((group) => {
    if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return null;
    return Number.parseInt(group, 16);
  });
  if (parsed.some((group) => group === null || group > 0xffff)) return null;
  return (parsed as number[]).map((group) => group.toString(16)).join(":");
}

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function ipv6ToBigInt(ip: string) {
  return ip.split(":").reduce((acc, part) => (acc << 16n) + BigInt(Number.parseInt(part, 16)), 0n);
}

export function ipInCidr(ip: string, cidr: string) {
  const normalized = normalizeIp(ip);
  if (!normalized) return false;
  const [baseRaw, prefixRaw] = cidr.split("/");
  const base = normalizeIp(baseRaw);
  if (!base) return false;
  const v4 = IPV4.test(normalized);
  if (v4 !== IPV4.test(base)) return false;
  const max = v4 ? 32 : 128;
  const prefix = prefixRaw === undefined ? max : Number(prefixRaw);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > max) return false;
  if (v4) {
    if (prefix === 0) return true;
    const mask = prefix === 32 ? 0xffffffff : (~0 << (32 - prefix)) >>> 0;
    return (ipv4ToInt(normalized) & mask) === (ipv4ToInt(base) & mask);
  }
  if (prefix === 0) return true;
  const mask = prefix === 128 ? (1n << 128n) - 1n : ((1n << BigInt(prefix)) - 1n) << BigInt(128 - prefix);
  return (ipv6ToBigInt(normalized) & mask) === (ipv6ToBigInt(base) & mask);
}

export function parseCidrList(value: string | undefined, fallback: string) {
  const source = (value && value.trim()) ? value : fallback;
  return source.split(",").map((item) => item.trim()).filter(Boolean);
}

export const DEFAULT_PIN_ALLOWED_CIDRS = "192.168.1.0/24,127.0.0.1/32,::1/128";
export const DEFAULT_PIN_TRUSTED_PROXIES = "127.0.0.1/32,::1/128";

export function pinAllowedCidrs() {
  return parseCidrList(process.env.PIN_ALLOWED_CIDRS, DEFAULT_PIN_ALLOWED_CIDRS);
}

export function pinTrustedProxies() {
  return parseCidrList(process.env.PIN_TRUSTED_PROXIES, DEFAULT_PIN_TRUSTED_PROXIES);
}

export function isTrustedProxy(socketAddress: string | null | undefined, trustedProxies: string[]) {
  const socketIp = normalizeIp(socketAddress);
  if (!socketIp) return false;
  return trustedProxies.some((cidr) => ipInCidr(socketIp, cidr));
}

/**
 * Address of the person using the app.
 * Returns null when a trusted proxy did not supply a usable X-Real-IP.
 * That fail-closed path is what stops "every request looks local" from
 * turning the public site into a PIN login.
 */
export function resolveClientIp(input: ClientIpInput): string | null {
  const socketIp = normalizeIp(input.socketAddress);
  if (!socketIp) return null;
  if (!isTrustedProxy(socketIp, input.trustedProxies)) return socketIp;
  return normalizeIp(input.xRealIp);
}

export function pinSignInAllowed(clientIp: string | null, allowedCidrs = pinAllowedCidrs()) {
  if (!clientIp) return false;
  return allowedCidrs.some((cidr) => ipInCidr(clientIp, cidr));
}
