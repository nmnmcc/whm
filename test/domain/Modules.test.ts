import { assert, describe, it } from "@effect/vitest";

import { fieldsOf, gateways, panels } from "#domain/Modules";

describe("Modules", () => {
  it("tell a form what their settings are", () => {
    assert.deepStrictEqual(fieldsOf(gateways.stripe.settings), [
      { name: "saveCards", input: { _tag: "Flag" } },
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
});
