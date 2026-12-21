import { assert, describe, it } from "@effect/vitest";
import { Array, Result, Schema } from "effect";

import * as Problem from "#domain/Problem";
import { ServerEdit } from "#domain/Servers";

const problemsOf = (ip: string) =>
  Result.match(
    Schema.decodeResult(ServerEdit)({
      name: "Tokyo 1",
      hostname: "tokyo1.example.net",
      ip,
      port: null,
      verified: true,
      username: "root",
      nameservers: [],
      maxAccounts: null,
      disabled: false,
      groupName: "",
      location: "",
      monthlyCost: null,
      publicName: "",
      checks: [],
      statusUrl: null,
    }),
    { onSuccess: () => [], onFailure: ({ issue }) => Array.fromIterable(Problem.ofIssue(issue)) },
  );

describe("Servers", () => {
  it("have an address of either family, or none", () => {
    assert.deepStrictEqual(Array.flatMap(["203.0.113.10", "2001:db8::10", ""], problemsOf), []);
  });

  it("have no address that leads nowhere", () => {
    assert.deepStrictEqual(problemsOf("203.0.113.300"), [["ip", { _tag: "Misshapen", shape: "ip_address" }]]);
  });
});
