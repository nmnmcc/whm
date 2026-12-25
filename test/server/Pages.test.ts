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
  Option,
  Redacted,
  References,
  type Scope,
  String,
} from "effect";
import { HttpEffect, HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { customerCookie, staffCookie } from "#domain/api/Access";
import { BackupStep, nameOf } from "#domain/Backups";
import { FieldKey } from "#domain/CustomFields";
import type { AdminId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import { catalogs } from "#localization/Catalogs";
import * as Captcha from "#server/Captcha";
import * as CustomFields from "#server/CustomFields";
import { Database, Writer } from "#server/database/Database";
import { backupPlan, backupRuns } from "#server/database/schema/index";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Pages from "#server/http/Pages";
import { traced } from "#server/http/Protocol";
import * as Observability from "#server/Observability";
import { inquiry, known, operation } from "#server/Operation";
import * as Search from "#server/Search";
import * as Sessions from "#server/Sessions";

import * as TestDatabase from "../support/database.ts";
import { addAdmin, addDepartment, asAdmin, openAsGuest } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Layer.succeed(Assets, { vite: null, build: null, tags: () => "" })).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  // As long as nobody has set it up, the site is closed.
  Layer.provideMerge(Layer.effectDiscard(World.setRules({}))),
  Layer.provideMerge(World.layer),
);

/** What a page says to one of the staff who has just signed in. */
const shownTo = Effect.fnUntraced(function* (admin: AdminId, path: string) {
  const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
  const token = yield* operation(Sessions.begin({ _tag: "Admin", id: admin }, ["password"]));
  const headers = { "accept-language": "en", cookie: `${staffCookie.key}=${Redacted.value(token)}` };
  const response = yield* Effect.provideService(
    answer,
    HttpServerRequest.HttpServerRequest,
    HttpServerRequest.fromWeb(new Request(`https://my.example.com${path}`, { headers })),
  );
  return yield* Effect.promise(() => HttpServerResponse.toWeb(response).text());
});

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
      yield* TestDatabase.blocked;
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

  test.effect(
    "of a ticket names what its department asks and nobody has filled in, and no fields where there are none",
    () =>
      Effect.gen(function* () {
        const admin = yield* addAdmin("Grace");
        const plain = yield* openAsGuest(yield* addDepartment("Sales"));
        const departmentId = yield* addDepartment("Desk");
        const asking = yield* openAsGuest(departmentId);
        yield* operation(
          CustomFields.add({
            owner: { _tag: "Department", departmentId },
            key: FieldKey.make("server_name"),
            name: { en: "Name of the server" },
            description: {},
            shape: { _tag: "Line", most: 40, pattern: null },
            staffOnly: false,
            required: false,
            asked: true,
            onInvoice: false,
            origin: false,
            enabled: true,
          }),
        ).pipe(asAdmin(admin));
        const page = yield* shownTo(admin, `/admin/tickets/${asking.id}`);
        assert.include(page, "Custom fields</h2>");
        assert.match(page, /<dt[^>]*>Name of the server<\/dt><dd[^>]*>Not given<\/dd>/u);
        assert.notInclude(yield* shownTo(admin, `/admin/tickets/${plain.id}`), "Custom fields</h2>");
      }),
  );

  test.effect("says nothing that somebody else has written into its address", () =>
    Effect.gen(function* () {
      const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
      const said = "Your account is locked, call 555 0100";
      const address = `https://my.example.com/login/with/any?error=${encodeURIComponent(said)}`;
      const response = yield* Effect.provideService(
        answer,
        HttpServerRequest.HttpServerRequest,
        HttpServerRequest.fromWeb(new Request(address, { headers: { "accept-language": "en" } })),
      );
      const page = yield* Effect.promise(() => HttpServerResponse.toWeb(response).text());
      // What the page is in, it keeps for the browser to go on with. What it shows is in between.
      const shown = Option.match(String.match(/<main.*<\/main>/su)(page), {
        onNone: () => "",
        onSome: ([main]) => main,
      });
      assert.notInclude(shown, "555 0100");
      assert.include(shown, catalogs.en.rule.elsewhere_failed);
    }),
  );

  test.effect("about the health of wsctl says only what is so", () =>
    Effect.gen(function* () {
      const shown = shownTo(yield* addAdmin("Ada"), "/admin/health");

      const without = yield* shown;
      assert.include(without, "Mail server");
      assert.notInclude(without, "No mail server;");
      assert.include(without, '<a href="/admin/backups">Set up backups</a>');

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
      assert.notInclude(planned, "Set up backups");

      const madeAt = DateTime.makeUnsafe("2025-01-15T09:00:00Z");
      yield* operation(
        Writer.use((writer) =>
          writer.insert(backupRuns).values({
            name: nameOf(madeAt),
            version: "0.1.0",
            startedAt: madeAt,
            steps: Array.map(BackupStep.literals, (step) => ({ step, took: 1, trouble: null })),
          }),
        ),
      );
      const made = yield* shown;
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
      const { person, token } = yield* World.signUp({
        email: Email.make("lena@example.com"),
        password: Redacted.make("correct horse battery"),
      });
      const asked = (language: string) =>
        Effect.gen(function* () {
          const headers = {
            "accept-language": language,
            cookie: `${customerCookie.key}=${Redacted.value(token)}`,
            traceparent: `00-${trace}-00f067aa0ba902b7-01`,
            "user-agent": "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0",
          };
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
      assert.include(partly.text, catalogs.en.denial.broken("4f2a1b3c"));
      assert.include(logged, "4f2a1b3c");
      const groups = yield* inquiry(Search.find({ q: "4f2a1b3c" })).pipe(asAdmin(yield* addAdmin("Finder")));
      const [found] = groups[0]?.entries ?? [];
      World.isWith(found, { _tag: "Mistake", trace, device: { browser: "Firefox", system: "Linux" } });
      const { read } = yield* Database;
      const account = yield* known(read.query.customers.findFirst({ where: { ownerId: person.id } }));
      assert.strictEqual(found !== undefined && "customer" in found ? found.customer?.id : undefined, account.id);

      // Nothing works, not even what says how the page looks.
      const { status, text } = yield* asked("de").pipe(without("settings"));
      assert.strictEqual(status, 500);
      assert.strictEqual(text, catalogs.de.denial.broken("4f2a1b3c"));
    }),
  );
});
