/** How the people of the tests go about with a browser. */
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { webkit } from "playwright-core";

import { asked, listenTo, opened, running, visitor } from "./person.ts";

const host = "https://wsctl.example";

const show = (body: string) => ({ contentType: "text/html", body });

/** It asks for something only a while after it is there. */
const asking = `<title>Asking</title><script>setTimeout(() => fetch("/late"), 200)</script>`;

it.live("Somebody who goes to another address lets a page ask for all that it wants first", () =>
  Effect.gen(function* () {
    const page = yield* opened(yield* visitor(yield* running(webkit), {}));
    const problems = listenTo(page);
    yield* asked(() => page.route(`${host}/first`, (route) => route.fulfill(show(asking))));
    yield* asked(() => page.route(`${host}/late`, (route) => route.fulfill({ json: null })));
    // Until the next page answers, the first one is still there.
    yield* asked(() =>
      page.route(`${host}/next`, (route) =>
        page.waitForTimeout(1000).then(() => route.fulfill(show("<title>Next</title>"))),
      ),
    );
    yield* asked(() => page.goto(`${host}/first`));
    yield* asked(() => page.goto(`${host}/next`));
    assert.deepStrictEqual(problems, []);
  }).pipe(Effect.scoped),
);
