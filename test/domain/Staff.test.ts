import { assert, describe, it } from "@effect/vitest";
import { Array, Result, Schema } from "effect";
import { IpNetwork } from "effect/net";

import * as Problem from "#domain/Problem";
import { ApiKeyInput } from "#domain/Staff";

const read = Schema.decodeResult(ApiKeyInput);
const keyFrom = (networks: ReadonlyArray<string>) =>
  read({ description: "Shop", permissions: ["customers"], networks, days: 90 });

describe("Staff", () => {
  it("takes networks and single addresses as the places of a key", () => {
    const { networks } = Result.getOrThrow(
      keyFrom(["203.0.113.7", "198.51.100.0/24", "198.51.100.9/24", "2001:db8::1", "2001:db8::/32"]),
    );
    assert.deepStrictEqual(Array.map(networks, IpNetwork.format), [
      "203.0.113.7/32",
      "198.51.100.0/24",
      "198.51.100.0/24",
      "2001:db8::1/128",
      "2001:db8::/32",
    ]);
  });

  it("says what the place of a key looks like", () => {
    const { issue } = Result.getOrThrow(Result.flip(keyFrom(["203.0.113.7", "everywhere"])));
    assert.deepStrictEqual(Array.fromIterable(Problem.ofIssue(issue)), [
      ["networks.1", { _tag: "Misshapen", shape: "network" }],
    ]);
  });
});
