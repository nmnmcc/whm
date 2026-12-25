import { assert, describe, it } from "@effect/vitest";

import * as Wish from "#components/Wish";

/** What the server said when the page was opened, and still says as long as no newer answer is there. */
const old = { isPinned: false, tags: ["Neu"] };
const at = (asked: number, answered: number) => ({ asked, answered });

describe("What was changed on a page", () => {
  it("shows until there is an answer that was asked for after it was granted", () => {
    const wish = Wish.wished(old, Wish.none, at(0, 0), { isPinned: true });
    assert.deepStrictEqual(Wish.shown(old, wish, at(0, 0)), { ...old, isPinned: true });
    // An earlier change was asked about when this one was granted, and its answer comes in only now.
    const granted = Wish.granted(wish, at(1, 0));
    assert.isTrue(Wish.shown(old, granted, at(1, 1)).isPinned);
    assert.isTrue(Wish.shown(old, granted, at(2, 1)).isPinned);
    assert.isFalse(Wish.shown(old, granted, at(2, 2)).isPinned, "then the server is right, whatever it says");
  });

  it("shows as long as one of several changes is on its way, and does not come back with a later one", () => {
    const first = Wish.wished(old, Wish.none, at(0, 0), { isPinned: true });
    const both = Wish.granted(Wish.wished(old, first, at(0, 0), { tags: [] }), at(0, 0));
    assert.deepStrictEqual(Wish.shown(old, both, at(1, 1)), { isPinned: true, tags: [] });
    const done = Wish.granted(both, at(1, 1));
    assert.deepStrictEqual(Wish.shown(old, done, at(2, 2)), old);
    const later = Wish.wished(old, done, at(2, 2), { tags: ["Alt"] });
    assert.deepStrictEqual(Wish.shown(old, later, at(2, 2)), { ...old, tags: ["Alt"] });
  });

  it("knows how it stood before the last change, which was not what the server has said last", () => {
    const first = Wish.wished(old, Wish.none, at(0, 0), { isPinned: true });
    assert.deepStrictEqual(first.before, { isPinned: false });
    const second = Wish.wished(old, first, at(0, 0), { isPinned: false });
    assert.deepStrictEqual(second.before, { isPinned: true });
  });

  it("goes back by one step if it is refused, unless something else was wished since", () => {
    const pinned = { isPinned: true };
    const free = { isPinned: false };
    const first = Wish.wished(old, Wish.none, at(0, 0), pinned);
    const second = Wish.wished(old, Wish.granted(first, at(0, 0)), at(0, 0), free);
    const refused = Wish.refused(second, at(0, 0), free, second.before);
    assert.isTrue(Wish.shown(old, refused, at(0, 0)).isPinned);
    assert.isNull(refused.before);

    const overtaken = Wish.refused(Wish.wished(old, first, at(0, 0), free), at(0, 0), pinned, first.before);
    assert.isFalse(Wish.shown(old, overtaken, at(0, 0)).isPinned);
  });
});
