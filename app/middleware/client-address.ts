/**
 * The caller's network address, for rate-limit keys only. Cloudflare sets CF-Connecting-IP and
 * overwrites any value the client sent. An IPv6 caller usually controls a whole /64, so only that
 * prefix is kept. Never store or log the result.
 */
export function clientAddress(request: Request): string {
  let address = request.headers.get("CF-Connecting-IP")?.trim().toLowerCase();
  if (!address) {
    return "unknown";
  }
  if (!address.includes(":")) {
    return address;
  }
  // IPv4-mapped (::ffff:192.0.2.1): the IPv4 address identifies the caller.
  let mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) {
    return mapped[1];
  }
  let [head, tail] = address.split("::");
  let groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    let rest = tail ? tail.split(":") : [];
    groups.push(...Array<string>(Math.max(0, 8 - groups.length - rest.length)).fill("0"), ...rest);
  }
  let prefix = groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, ""));
  return `${prefix.join(":")}::/64`;
}
