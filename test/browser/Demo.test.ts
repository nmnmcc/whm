/** The demo, as a host for files serves it: the server with its database runs in the browser. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Effect listens on a server of Node's.
import { createServer } from "node:http";

import { NodeHttpServer, NodeServices } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Context, Effect, FileSystem, Layer } from "effect";
import { HttpRouter, HttpServer, HttpStaticServer } from "effect/http";

import * as Demo from "#demo/Demo";

import { asked, browsers, listenTo, obstacles, opened, visitor, wide } from "./person.ts";

const path = "/whm/demo";

class Host extends Context.Service<Host, { readonly url: string }>()("whm/test/Host") {
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const root = yield* fs.makeTempDirectoryScoped();
      yield* Demo.make(root);
      return Layer.effect(
        Host,
        Effect.map(HttpServer.HttpServer, ({ address }) => Host.of({ url: HttpServer.formatAddress(address) })),
      ).pipe(Layer.provideMerge(HttpRouter.serve(HttpStaticServer.layer({ root, prefix: path }))));
    }),
  ).pipe(
    Layer.provide(NodeHttpServer.layer(() => createServer(), { port: 0, host: "127.0.0.1" })),
    Layer.provideMerge(NodeServices.layer),
  );
}

layer(Host.layer, { timeout: "3 minutes", excludeTestServices: true })("The demo", (it) => {
  it.effect("sells, writes mails and lets time pass without a server", () =>
    Effect.gen(function* () {
      const { url } = yield* Host;
      const page = yield* opened(yield* visitor(yield* browsers, { locale: "en", viewport: wide }));
      const problems = listenTo(page);
      const places = page.locator("header nav button");
      const shop = page.frameLocator("iframe[title=Customer]");
      const office = page.frameLocator("iframe[title=Staff]");

      yield* asked(() => page.goto(`${url}${path}/`));
      yield* asked(() => shop.getByRole("link", { name: /^INV-/u }).first().click());
      yield* asked(() => shop.getByRole("button", { name: "Pay by card" }).click());
      yield* asked(() => shop.getByRole("button", { name: /^Pay €/u }).click());
      yield* asked(() => shop.getByText("This invoice is paid.").waitFor());

      yield* asked(() => places.getByText("Mails").click());
      yield* asked(() => page.getByRole("heading", { name: "Payment received" }).waitFor());
      const [file] = yield* asked(() =>
        Promise.all([
          page.waitForEvent("download"),
          page
            .getByRole("button", { name: /\.pdf$/u })
            .first()
            .click(),
        ]),
      );
      const fs = yield* FileSystem.FileSystem;
      const printed = yield* fs.readFileString(yield* asked(() => file.path()));
      assert.match(printed, /^%PDF-/u);

      yield* asked(() => page.getByRole("button", { name: "30 days later" }).click());
      yield* asked(() => page.getByRole("button", { name: "30 days later", disabled: false }).waitFor());
      // Somebody who reads Japanese opens the bill that a mail is about.
      yield* asked(() =>
        page
          .getByRole("button", { name: /請求書.*aoi@example\.com/u })
          .first()
          .click(),
      );
      yield* asked(() => page.frameLocator("article iframe").getByRole("link").first().click());
      yield* asked(() => shop.getByRole("heading", { level: 1, name: /請求書/u }).waitFor());

      yield* asked(() => places.getByText("Staff").click());
      yield* asked(() => office.getByRole("heading", { level: 1, name: "Overview" }).waitFor());
      assert.deepStrictEqual([...problems, ...(yield* obstacles(page))], []);
    }).pipe(Effect.scoped),
  );
});
