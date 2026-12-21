import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";
import { IpNetwork } from "effect/net";

import { Reach } from "#server/security/Reach";

const inside = ["10.0.0.5", "172.16.1.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "127.0.0.1", "0.0.0.0"];
const insideOf6 = [
  "::1",
  "::",
  "fe80::1",
  "fec0::1",
  "fd00::1",
  "::ffff:10.0.0.5",
  "64:ff9b::a00:5",
  "2002:a00:5::",
  "ff02::1",
];
const outside = ["8.8.8.8", "93.184.215.14", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"];

describe("Where wsctl goes", () => {
  it("is the internet, with encryption", () => {
    const { admits, isWider } = Reach.within([]);
    assert.isFalse(isWider);
    assert.deepStrictEqual(
      Array.filter([...inside, ...insideOf6, ...outside, "example.com"], (address) => admits(address, true)),
      outside,
    );
    assert.isFalse(Array.some(outside, (address) => admits(address, false)));
  });

  it("is also what the operator has opened", () => {
    const { admits, isWider } = Reach.within([IpNetwork.fromStringUnsafe("10.0.0.0/24")]);
    assert.isTrue(isWider);
    assert.isTrue(admits("10.0.0.5", false));
    assert.isTrue(admits("10.0.0.5", true));
    assert.isFalse(admits("10.0.1.5", true));
    assert.isTrue(admits("8.8.8.8", true));
  });
});
