import { assert, describe, it } from "@effect/vitest";

import { shareAddress, ShareNetwork } from "#domain/Sharing";

describe("Sharing", () => {
  it("leads to a page that knows what is shared, whatever is in its title", () => {
    const page = { title: "Price & terms?", url: "https://my.example.com/news/1?a=b&c=d" };
    for (const network of ShareNetwork.literals) {
      const address = new URL(shareAddress(network, page));
      assert.strictEqual(address.protocol, "https:");
      assert.include([...address.searchParams.values()], page.url, network);
    }
    assert.strictEqual(
      shareAddress("x", page),
      "https://x.com/intent/post?url=https%3A%2F%2Fmy.example.com%2Fnews%2F1%3Fa%3Db%26c%3Dd&text=Price+%26+terms%3F",
    );
  });
});
