/** What our look at a page makes of one that changes while it looks. */
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { asked, browsers, obstacles, opened, visitor, wide } from "./person.ts";

/** A page with a notice that begins to leave once Axe is there to look, and is gone after a while. */
const leaving = `<!doctype html>
<html lang="en">
  <title>Mailboxes</title>
  <style>
    @keyframes leave { from, to { opacity: 0.4; } }
    .leaving { animation: leave 1.5s; }
  </style>
  <main>
    <h1>Mailboxes</h1>
    <p>The mailbox is there now.</p>
  </main>
  <script>
    const notice = document.querySelector("p");
    notice.addEventListener("animationend", () => notice.remove());
    let known;
    Object.defineProperty(window, "axe", {
      get: () => known,
      set: (axe) => {
        known = axe;
        notice.classList.add("leaving");
      },
    });
  </script>
</html>`;

describe("What keeps people from using a page", () => {
  it.live("is not what is half gone while it is looked for", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const page = yield* opened(yield* visitor(yield* browsers, { viewport: wide }));
        yield* asked(() => page.setContent(leaving));
        assert.deepStrictEqual(yield* obstacles(page), []);
      }),
    ),
  );
});
