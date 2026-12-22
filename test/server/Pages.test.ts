import { assert, layer } from "@effect/vitest";
import {
  Array,
  Context,
  DateTime,
  Deferred,
  Effect,
  Fiber,
  Layer,
  Logger,
  Redacted,
  References,
  type Scope,
} from "effect";
import { HttpEffect, HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { staffCookie } from "#domain/api/Access";
import { HostName } from "#domain/Text";
import { catalogs } from "#localization/Catalogs";
import * as Captcha from "#server/Captcha";
import { Writer } from "#server/database/Database";
import { backupPlan } from "#server/database/schema/index";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Pages from "#server/http/Pages";
import { traced } from "#server/http/Protocol";
import * as Observability from "#server/Observability";
import { inquiry, operation } from "#server/Operation";
import * as Search from "#server/Search";
import * as Sessions from "#server/Sessions";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Layer.succeed(Assets, { vite: null, build: null, tags: () => "" })).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  // As long as nobody has set it up, the site is closed.
  Layer.provideMerge(Layer.effectDiscard(World.setRules({}))),
  Layer.provideMerge(World.layer),
);

/** Waits until someone waits for what the database does not give out yet. */
const held = SqlClient.SqlClient.use((client) => client`SELECT FROM pg_locks WHERE NOT granted`).pipe(
  Effect.repeat({ while: (rows) => rows.length === 0 }),
);

layer(services)("A page", (test) => {
  test.effect("is whole, however long the database takes", () =>
    Effect.gen(function* () {
      yield* World.addProduct({ prices: { monthly: 500 }, values: { name: { en: "Slow but sure" } } });
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const free = yield* Deferred.make<void>();
      const isTaken = yield* Deferred.make<void>();
      const other = yield* Effect.forkChild(
        operation(
          Effect.gen(function* () {
            yield* SqlClient.SqlClient.use((client) => client`LOCK TABLE products`);
            yield* Deferred.succeed(isTaken, undefined);
            yield* Deferred.await(free);
          }),
        ),
      );
      yield* Deferred.await(isTaken);

      const request = HttpServerRequest.fromWeb(new Request("https://my.example.com/store"));
      const page = yield* answer.pipe(
        Effect.provideService(HttpServerRequest.HttpServerRequest, request),
        Effect.map((response) => HttpServerResponse.toWeb(response)),
        Effect.forkChild,
      );
      yield* held;
      yield* TestClock.adjust("1 minute");
      yield* Deferred.succeed(free, undefined);
      yield* Fiber.join(other);

      const text = yield* Effect.flatMap(Fiber.join(page), (response) => Effect.promise(() => response.text()));
      assert.include(text, "Slow but sure");
    }),
  );

  test.effect("lets the browser load from no one else, but from the service that tells people from programs", () =>
    Effect.gen(function* () {
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const policy = Effect.map(
        Effect.provideService(
          answer,
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(new Request("https://my.example.com/login")),
        ),
        (response) => HttpServerResponse.toWeb(response).headers.get("content-security-policy") ?? "",
      );
      assert.include(yield* policy, "frame-src 'self';");
      assert.notInclude(yield* policy, "https://");
      yield* operation(
        Captcha.save({
          kind: "turnstile",
          places: ["signIn"],
          who: "visitors",
          siteKey: "1x00000000000000000000AA",
          secret: Redacted.make("1x0000000000000000000000000000000AA"),
        }),
      );
      assert.include(yield* policy, "script-src 'self' https://challenges.cloudflare.com;");
      assert.include(yield* policy, "frame-src 'self' https://challenges.cloudflare.com;");
      assert.notInclude(yield* policy, "hcaptcha");
    }),
  );

  test.effect("about the health of wsctl says only what is so", () =>
    Effect.gen(function* () {
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const token = yield* operation(Sessions.begin({ _tag: "Admin", id: yield* addAdmin("Ada") }));
      const shown = answer.pipe(
        Effect.provideService(
          HttpServerRequest.HttpServerRequest,
          HttpServerRequest.fromWeb(
            new Request("https://my.example.com/admin/health", {
              headers: { "accept-language": "en", cookie: `${staffCookie.key}=${Redacted.value(token)}` },
            }),
          ),
        ),
        Effect.flatMap((response) => Effect.promise(() => HttpServerResponse.toWeb(response).text())),
      );

      const without = yield* shown;
      assert.include(without, "A mail server is set up");
      assert.notInclude(without, "No mail server is set up");
      assert.include(without, "wsctl makes no backups");
      assert.include(without, '<a href="/admin/backups">Set up backups</a>');
      assert.notInclude(without, "Backups are made");

      yield* operation(
        Writer.use((writer) =>
          writer.insert(backupPlan).values({
            sftp: {
              _tag: "Sftp",
              host: HostName.make("backup.example"),
              port: 22,
              user: "wsctl",
              directory: "",
              hostKey: "SHA256:47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU",
            },
            keepDays: 14,
            savedAt: DateTime.makeUnsafe("2025-01-15T03:00:00Z"),
          }),
        ),
      );
      const planned = yield* shown;
      assert.include(planned, "None yet");
      assert.notInclude(planned, "Backups are made");
      assert.notInclude(planned, "wsctl makes no backups");

      const madeAt = DateTime.makeUnsafe("2025-01-15T09:00:00Z");
      yield* operation(Writer.use((writer) => writer.update(backupPlan).set({ madeAt })));
      const made = yield* shown;
      assert.include(made, "Backups are made");
      assert.include(made, `datetime="${DateTime.formatIso(madeAt)}"`);
    }),
  );

  test.effect("that cannot be made tells the code under which the log has the reason", () =>
    Effect.gen(function* () {
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const logged = Array.empty<unknown>();
      const logger = Logger.make(({ fiber, logLevel }) => {
        if (logLevel === "Error") logged.push(fiber.getRef(References.CurrentLogAnnotations)["code"]);
      });
      type Requested = HttpServerRequest.HttpServerRequest | Scope.Scope;
      const context = yield* Effect.context<Exclude<Effect.Services<typeof answer>, Requested>>();
      const reporting = yield* Layer.build(Layer.merge(Observability.reports, Logger.layer([logger])));
      const handler = HttpEffect.toWebHandler(
        Effect.updateContext(answer, (request: Context.Context<Requested>) => Context.merge(context, request)),
        traced,
      );
      const trace = "4f2a1b3c5d6e7f8091a2b3c4d5e6f708";
      const asked = (language: string) =>
        Effect.gen(function* () {
          const headers = { "accept-language": language, traceparent: `00-${trace}-00f067aa0ba902b7-01` };
          const response = yield* Effect.promise(() =>
            handler(new Request("https://my.example.com/news", { headers }), reporting),
          );
          assert.include(response.headers.get("traceparent") ?? "", trace);
          return { status: response.status, text: yield* Effect.promise(() => response.text()) };
        });
      const client = yield* SqlClient.SqlClient;
      const without =
        (table: string) =>
        <A, E, R>(effect: Effect.Effect<A, E, R>) =>
          Effect.acquireUseRelease(
            client`ALTER TABLE ${client(table)} RENAME TO lost`,
            () => effect,
            () => Effect.orDie(client`ALTER TABLE lost RENAME TO ${client(table)}`),
          );

      World.isWith(yield* asked("en"), { status: 200 });
      assert.isEmpty(logged);

      // What the page asks for fails, and the rest of it is there.
      const partly = yield* asked("en").pipe(without("announcements"));
      assert.strictEqual(partly.status, 500);
      assert.include(partly.text, "<html");
      assert.include(partly.text, "name the code 4f2a1b3c.");
      assert.include(logged, "4f2a1b3c");
      const groups = yield* inquiry(Search.find({ q: "4f2a1b3c" })).pipe(asAdmin(yield* addAdmin("Finder")));
      World.isWith(groups[0]?.entries[0], { _tag: "Mistake", trace });

      // Nothing works, not even what says how the page looks.
      const { status, text } = yield* asked("de").pipe(without("settings"));
      assert.strictEqual(status, 500);
      assert.strictEqual(text, catalogs.de.denial.broken("4f2a1b3c"));
    }),
  );
});
