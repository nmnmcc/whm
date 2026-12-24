/** What our look at a page makes of one that changes while it looks. */
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Logger } from "effect";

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

/** A script that asks to be called again before the browser gets its turn, for ever. */
const endless = `<!doctype html><title>Endless</title><script>
const again = () => queueMicrotask(again);
setTimeout(again, 300);
</script>`;

describe("What is told of a page whose test fails", () => {
  it.live("names the script that keeps it from answering", () =>
    Effect.gen(function* () {
      const told = Array.empty<unknown>();
      const listening = Logger.make<unknown, void>(({ message }) => void told.push(message));
      yield* Effect.gen(function* () {
        const page = yield* opened(yield* visitor(yield* browsers, {}));
        yield* asked(() => page.setContent(endless));
        yield* Effect.sleep("1 second");
        return yield* Effect.fail("The test found something wrong.");
      }).pipe(Effect.scoped, Effect.ignore, Effect.provideService(Logger.CurrentLoggers, new Set([listening])));
      assert.include(
        Array.join(Array.map(told, globalThis.String), "\n"),
        "const again = () => queueMicrotask(again);",
      );
    }),
  );
});
