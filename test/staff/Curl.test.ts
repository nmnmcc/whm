import { assert, describe, it } from "@effect/vitest";

import { ActivityId } from "#domain/Ids";
import { commandOf } from "#staff/pages/setup/Curl";

const id = ActivityId.make("01948a3e-0000-7000-8000-000000000001");

describe("The command that sends an event", () => {
  it("has whatever strangers wrote between quotes that nothing in it can end", () => {
    assert.strictEqual(
      commandOf("https://books.example/it's", id, `{"name":"Seán O'Neill $(reboot)"}`),
      `curl --header 'content-type: application/json' --header 'webhook-id: ${id}'` +
        String.raw` --data-raw '{"name":"Seán O'\''Neill $(reboot)"}' 'https://books.example/it'\''s'`,
    );
  });
});
