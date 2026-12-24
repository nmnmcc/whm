/** How the people of the tests go about with a browser. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect listens on a server of Node's.
import { createServer } from "node:http";

import { NodeHttpServer } from "@effect/platform-node";
import { assert, it, layer } from "@effect/vitest";
import { Effect, Ref, Stream } from "effect";
import { HttpServer, HttpServerResponse } from "effect/http";
import { webkit } from "playwright-core";

import { asked, browsers, listenTo, opened, running, visitor } from "./person.ts";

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

/** It asks for itself again before all of it is there, as a page does that was made in the time of another place. */
const hasty = "<title>Hasty</title><script>window.stop(); window.location.reload();</script>";

layer(
  NodeHttpServer.layer(() => createServer(), { port: 0, host: "127.0.0.1" }),
  { excludeTestServices: true },
)("Somebody who comes to a page that asks for itself again", (test) => {
  test.effect("goes on from it at once", () =>
    Effect.gen(function* () {
      const { address } = yield* HttpServer.HttpServer;
      const isFirst = yield* Ref.make(true);
      yield* HttpServer.serveEffect(
        Effect.map(Ref.getAndSet(isFirst, false), (first) =>
          first
            ? // The rest of it never comes, so that it is always cut off.
              HttpServerResponse.stream(Stream.concat(Stream.encodeText(Stream.succeed(hasty)), Stream.never), {
                contentType: "text/html",
              })
            : HttpServerResponse.html("<title>Whole</title>"),
        ),
      );
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: HttpServer.formatAddress(address) }));
      yield* asked(() => page.goto("/"));
      yield* asked(() => page.waitForFunction(`document.title === "Whole"`));
      yield* Effect.timeout(
        asked(() => page.goto("/next")),
        "5 seconds",
      );
    }).pipe(Effect.scoped),
  );
});
