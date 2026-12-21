import { assert, describe, it } from "@effect/vitest";
import { Option } from "effect";
import { IpNetwork } from "effect/net";

import { isWithin, networkOfVisitor } from "#domain/Network";

const visitorAt = (ip: string) => Option.getOrNull(Option.map(networkOfVisitor(ip), IpNetwork.format));

describe("A network", () => {
  it("is one address of IPv4 for a visitor, and 64 bits of IPv6", () => {
    assert.strictEqual(visitorAt("192.0.2.9"), "192.0.2.9/32");
    assert.strictEqual(visitorAt("2001:db8:1:2:3::4"), "2001:db8:1:2::/64");
    assert.isNull(visitorAt("unknown"));
  });

  it("knows an address of IPv4 that a server hears of over IPv6", () => {
    assert.strictEqual(visitorAt("::ffff:192.0.2.9"), "192.0.2.9/32");
    assert.isTrue(isWithin([IpNetwork.fromStringUnsafe("192.0.2.0/24")], "::ffff:192.0.2.9"));
    assert.isFalse(isWithin([IpNetwork.fromStringUnsafe("2001:db8::/32")], "::ffff:192.0.2.9"));
  });
});
