import { assert, describe, it } from "@effect/vitest";

import { type Familiar, isFamiliar, parting, type Passage } from "#domain/ForwardConsents";
import { Email, HostName } from "#domain/Text";

const to = (mailbox: string, target: string): Passage => ({ mailbox, target: Email.make(target) });

const familiar: Familiar = {
  domains: [HostName.make("shop.example")],
  addresses: [Email.make("ada@example.com")],
};
const own = to("info", "info@shop.example");
const mine = to("info", "ada@example.com");
const nora = to("press", "nora@example.net");
const none = { now: [], awaited: [] };

describe("A change of forwards", () => {
  it("goes at once to the domains of the account and to those who have agreed, and to nobody else", () => {
    assert.isTrue(isFamiliar(familiar, own.target));
    // The name of a domain at the end of another one is no part of it.
    assert.isFalse(isFamiliar(familiar, Email.make("info@evil-shop.example")));
    assert.isFalse(isFamiliar(familiar, Email.make("info@shop.example.evil.example")));
    assert.deepStrictEqual(parting(none, { removed: [], added: [own, mine, nora] }, familiar), {
      ready: { removed: [], added: [own, mine] },
      asked: [nora],
      dropped: [],
    });
  });

  it("asks nobody who gets mail from there already, or if nobody has to be asked", () => {
    const again = to("sales", "nora@example.net");
    const { asked, ready } = parting({ now: [nora], awaited: [] }, { removed: [], added: [again, nora] }, familiar);
    assert.deepStrictEqual([asked, ready.added], [[], [again]]);
    const byStaff = parting(none, { removed: [], added: [nora] }, null);
    assert.deepStrictEqual([byStaff.asked, byStaff.ready.added], [[], [nora]]);
  });

  it("asks once, and forgets what is taken back or goes on in the meantime", () => {
    const waiting = { now: [own], awaited: [nora] };
    assert.deepStrictEqual(parting(waiting, { removed: [nora], added: [nora] }, familiar), {
      ready: { removed: [], added: [] },
      asked: [],
      dropped: [],
    });
    assert.deepStrictEqual(parting(waiting, { removed: [own, nora], added: [] }, familiar), {
      ready: { removed: [own], added: [] },
      asked: [],
      dropped: [nora],
    });
    const agreed = parting(waiting, { removed: [], added: [nora] }, null);
    assert.deepStrictEqual([agreed.ready.added, agreed.dropped], [[nora], [nora]]);
  });
});
