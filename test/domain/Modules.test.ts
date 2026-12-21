import { assert, describe, it } from "@effect/vitest";
import { Option, pipe, Result, Schema } from "effect";

import { fieldsOf, gateways, panels } from "#domain/Modules";
import * as Problem from "#domain/Problem";

describe("Modules", () => {
  it("tell a form what their settings are", () => {
    assert.deepStrictEqual(fieldsOf(gateways.stripe.settings), [
      { name: "keepMethods", input: { _tag: "Flag" } },
      { name: "publishableKey", input: { _tag: "Text" } },
      { name: "secretKey", input: { _tag: "Secret" } },
      { name: "webhookSecret", input: { _tag: "Secret" } },
    ]);
    assert.deepStrictEqual(fieldsOf(gateways.banktransfer.settings), [
      { name: "instructions", input: { _tag: "Translated" } },
    ]);
    const [node, guest, , clone] = fieldsOf(panels.proxmox.settings);
    assert.deepStrictEqual(
      [node, guest, clone],
      [
        { name: "node", input: { _tag: "Text" } },
        { name: "guest", input: { _tag: "Choice", choices: ["lxc", "qemu"] } },
        { name: "clone", input: { _tag: "Number" } },
      ],
    );
  });

  it("need a disk and a bridge for a container, and not for a machine", () => {
    const settings = {
      node: "pve1",
      template: "",
      clone: null,
      cores: 2,
      memoryMegabytes: 2048,
      diskGigabytes: null,
      storage: "local",
      bridge: "",
      cloudInit: false,
      start: true,
    };
    const problemsOf = (guest: string) =>
      pipe(
        Schema.decodeUnknownResult(panels.proxmox.settings, { errors: "all", reportInput: true })({
          ...settings,
          guest,
        }),
        Result.getFailure,
        Option.map(({ issue }) => Problem.ofIssue(issue)),
      );
    assert.deepStrictEqual(problemsOf("qemu"), Option.none());
    assert.deepStrictEqual(
      problemsOf("lxc"),
      Option.some(
        new Map<string, Problem.Problem>([
          ["bridge", { _tag: "Missing" }],
          ["diskGigabytes", { _tag: "Missing" }],
        ]),
      ),
    );
  });
});
