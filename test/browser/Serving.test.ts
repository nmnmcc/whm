/** How pages come to a browser, and what they do when something is not there. */
import * as zlib from "node:zlib";

import { assert, layer } from "@effect/vitest";
import { Array, Effect, String } from "effect";
import { HttpClient } from "effect/http";

import { hanako, lena } from "#demo/Sample";

import { Installation } from "./installation.ts";
import { asked, browsers, opened, signIn, visitor } from "./person.ts";
import { at, services } from "./walk.ts";

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The pages", (it) => {
  it.effect("are asked for as a whole when an update has replaced their scripts", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      const page = yield* opened(context);
      yield* asked(() => page.goto(at("/store"), { waitUntil: "networkidle" }));
      yield* asked(() => context.route("**/Help-*.js", (route) => route.fulfill({ status: 404 }), { times: 1 }));
      yield* asked(() =>
        page
          .locator(`a[href='${at("/help")}']`)
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Help" }).waitFor());
      yield* asked(() => context.route("**/News-*.js", (route) => route.fulfill({ status: 404 })));
      yield* asked(() =>
        page
          .locator(`a[href='${at("/news")}']`)
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("link", { name: "Try again" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("show the time of the reader's place from the first page on", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      // Far from the operator, so that the first page is only right when it is made again in this time.
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", timezoneId: "Pacific/Honolulu" });
      const page = yield* opened(context);
      const shown = Effect.andThen(
        asked(() => page.goto(at("/news"), { waitUntil: "networkidle" })),
        asked(() => page.locator("main").innerText()),
      );
      const first = yield* shown;
      assert.strictEqual(first, yield* shown);
    }).pipe(Effect.scoped),
  );

  it.effect("stay as they are when a browser sends their form by itself, and lead to no other site", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const client = yield* HttpClient.HttpClient;
      const sent = (page: string, from: string) =>
        Effect.map(client.post(`${url}${page}`, { headers: { "sec-fetch-site": from } }), ({ headers, status }) => [
          status,
          headers["location"],
        ]);
      assert.deepStrictEqual(yield* sent("/login?next=/services", "same-origin"), [204, undefined]);
      // Whoever comes back from a payment is sent here by the form of another site.
      assert.deepStrictEqual(yield* sent("/login?next=/services", "cross-site"), [303, at("/login?next=/services")]);
      assert.deepStrictEqual(yield* sent("//evil.example/", "cross-site"), [303, at("//evil.example/")]);
    }),
  );

  it.effect("come with scripts and styles that the build has compressed, for whoever can read them", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const client = yield* HttpClient.HttpClient;
      const page = yield* Effect.flatMap(client.get(`${url}/login`), ({ text }) => text);
      const files = Array.map(
        Array.fromIterable(String.matchAll(/(?:src|href)="[^"]*(\/assets\/[^"]*\.(?:js|css))"/g)(page)),
        ([, file = ""]) => file,
      );
      assert.isAbove(files.length, 1);
      const asking = (file: string, coding: string) =>
        Effect.gen(function* () {
          const answer = yield* client.get(`${url}${file}`, { headers: { "accept-encoding": coding } });
          return { answer, body: Buffer.from(yield* answer.arrayBuffer) };
        });
      yield* Effect.forEach(files, (file) =>
        Effect.gen(function* () {
          const plain = yield* asking(file, "identity");
          const small = yield* asking(file, "gzip, br");
          assert.strictEqual(small.answer.headers["content-encoding"], "br", file);
          assert.strictEqual(small.answer.headers["vary"], "Accept-Encoding", file);
          assert.strictEqual(small.answer.headers["content-type"], plain.answer.headers["content-type"], file);
          assert.deepStrictEqual(zlib.brotliDecompressSync(small.body), plain.body, file);
          const refusing = yield* asking(file, "br;q=0");
          assert.isUndefined(refusing.answer.headers["content-encoding"], file);
        }),
      );
    }),
  );

  it.effect("show everyone their own, however many ask at once", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const people = yield* Effect.forEach([lena, hanako], (email) =>
        Effect.gen(function* () {
          const context = yield* visitor(browser, { baseURL: url, locale: "en" });
          yield* signIn(context, url, "customer", email);
          return { context, email };
        }),
      );
      const seen = yield* Effect.forEach(
        Array.flatten(Array.replicate(people, 20)),
        ({ context, email }) =>
          Effect.map(
            Effect.flatMap(
              asked(() => context.request.get(at("/account/security"))),
              (response) => asked(() => response.text()),
            ),
            (page) => ({ email, shown: Array.filter([lena, hanako], (each) => String.includes(each)(page)) }),
          ),
        { concurrency: "unbounded" },
      );
      assert.deepStrictEqual(
        seen,
        Array.map(seen, ({ email }) => ({ email, shown: [email] })),
      );
    }),
  );
});
