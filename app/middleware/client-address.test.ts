import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { clientAddress } from "./client-address.ts";

function from(ip?: string) {
  return clientAddress(
    new Request("http://localhost/", { headers: ip ? { "CF-Connecting-IP": ip } : {} }),
  );
}

describe("clientAddress", () => {
  it("keeps an IPv4 address whole", () => {
    assert.equal(from("203.0.113.7"), "203.0.113.7");
  });

  it("groups every address of one IPv6 /64, however it is written", () => {
    let expected = "2001:db8:0:1::/64";
    for (let ip of [
      "2001:db8:0:1::1",
      "2001:DB8:0000:0001:ffff:ffff:ffff:ffff",
      "2001:db8:0:1:a:b:c:d",
    ]) {
      assert.equal(from(ip), expected, ip);
    }
    assert.notEqual(from("2001:db8:0:2::1"), expected);
    assert.equal(from("2001:db8::1"), "2001:db8:0:0::/64");
  });

  it("uses the IPv4 address of an IPv4-mapped caller", () => {
    assert.equal(from("::ffff:203.0.113.7"), "203.0.113.7");
  });

  it("puts callers with no address in one bucket", () => {
    assert.equal(from(), "unknown");
    assert.equal(from("  "), "unknown");
  });

  it("ignores headers a client can set itself", () => {
    let request = new Request("http://localhost/", {
      headers: { "X-Forwarded-For": "198.51.100.9", "X-Real-IP": "198.51.100.9" },
    });
    assert.equal(clientAddress(request), "unknown");
  });
});
