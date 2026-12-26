import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Layer, Record, Redacted, Ref, Schema } from "effect";
import { Base64Url } from "effect/encoding";
import { TestClock } from "effect/testing";

import type { MailAccountId } from "#domain/Ids";
import { MailAccountInput, MailAccountView, type MailService } from "#domain/MailAccounts";
import { Email, HostName } from "#domain/Text";
import { Database } from "#server/database/Database";
import * as MailAccounts from "#server/MailAccounts";
import type { Http } from "#server/modules/Http";
import { inquiry, known, operation } from "#server/Operation";
import * as Tokens from "#server/security/Tokens";

import { addAdmin, addDepartment, answerOf, asAdmin } from "../support/desk.ts";
import { type Reply, simulate } from "../support/http.ts";
import * as World from "../support/world.ts";

const address = Email.make("desk@example.com");
const servers = {
  username: "",
  imap: { hostname: HostName.make("imap.example.com"), port: null, encryption: "implicit" },
  smtp: { hostname: HostName.make("smtp.example.com"), port: 2525, encryption: "starttls" },
} as const;
const own: MailAccountInput = {
  address,
  service: { _tag: "Password", ...servers },
  departmentId: null,
  sends: true,
  secretEndsOn: null,
  secret: Redacted.make("first"),
};

const fits = (values: Partial<MailAccountInput>) => Schema.is(MailAccountInput)({ ...own, ...values });

const calls = World.Outside.use((outside) => Ref.get(outside.calls));
const clear = World.Outside.use((outside) => Ref.set(outside.calls, []));
const fail = (isSo: boolean) =>
  World.Outside.use(({ trouble }) => Ref.set(trouble, isSo ? World.unreachable : undefined));

const view = (id: MailAccountId) => Effect.map(inquiry(MailAccounts.view(id)), ({ account }) => account);
const outgoing = inquiry(MailAccounts.outgoing);

layer(World.layer, { buildPerTest: true })("Mail accounts", (test) => {
  test.effect("are kept only if they work, as far as they are used", () =>
    Effect.gen(function* () {
      yield* fail(true);
      assert.strictEqual((yield* Effect.flip(MailAccounts.add(own)))._tag, "ModuleError");
      assert.deepStrictEqual(yield* inquiry(MailAccounts.list), []);
      yield* fail(false);

      yield* MailAccounts.add(own);
      assert.deepStrictEqual(yield* calls, [`check ${address}`]);
      yield* clear;
      const departmentId = yield* addDepartment("Desk");
      yield* MailAccounts.add({ ...own, departmentId, sends: false });
      assert.deepStrictEqual(yield* calls, [`open ${address} at imap.example.com`]);
      const { read } = yield* Database;
      const { email } = yield* known(read.query.departments.findFirst());
      assert.strictEqual(email, address, "customers can answer to the mailbox of the department");
    }),
  );

  test.effect("never show their secret, and need a new one for another service", () =>
    Effect.gen(function* () {
      const id = yield* MailAccounts.add(own);
      const shown = yield* view(id);
      yield* Effect.orDie(Schema.encodeEffect(MailAccountView)(shown, { onExcessProperty: "error" }));

      const { secret: _, ...edit } = own;
      yield* MailAccounts.edit(id, { ...edit, address: Email.make("other@example.com") });
      const route = yield* known(Effect.map(outgoing, (found) => found ?? undefined));
      assert.strictEqual(route.from, "other@example.com");
      assert.deepStrictEqual(
        {
          ...route.login,
          as: { ...route.login.as, proof: Redacted.value(route.login.as?.proof.secret ?? Redacted.make("")) },
        },
        {
          hostname: "smtp.example.com",
          port: 2525,
          encryption: "starttls",
          as: { user: "other@example.com", proof: "first" },
        },
      );
      const smtp = { hostname: HostName.make("elsewhere.example"), port: 2525, encryption: "starttls" } as const;
      const redirected = { ...edit, service: { _tag: "Password", ...servers, smtp } } as const;
      assert.strictEqual(yield* answerOf(MailAccounts.edit(id, redirected)), "module_settings_incomplete");
      const moved = { ...edit, service: { _tag: "SendGrid" } } as const;
      assert.strictEqual(yield* answerOf(MailAccounts.edit(id, moved)), "module_settings_incomplete");
      yield* MailAccounts.edit(id, { ...moved, secret: Redacted.make("key") });
      const other = yield* known(Effect.map(outgoing, (found) => found ?? undefined));
      World.isWith(other.login, { hostname: "smtp.sendgrid.net", port: 465, encryption: "implicit" });
      assert.strictEqual(other.login.as?.user, "apikey");
    }),
  );

  test.effect("send one at a time, and read a mailbox once", () =>
    Effect.gen(function* () {
      const first = yield* MailAccounts.add(own);
      const second = yield* MailAccounts.add({ ...own, address: Email.make("two@example.com") });
      assert.isFalse((yield* view(first)).sends);
      assert.strictEqual((yield* outgoing)?.from, "two@example.com");
      yield* operation(MailAccounts.remove(second));
      assert.isNull(yield* outgoing);

      const departmentId = yield* addDepartment("Desk");
      yield* MailAccounts.add({ ...own, departmentId });
      assert.strictEqual(
        yield* answerOf(MailAccounts.add({ ...own, departmentId: yield* addDepartment("Sales") })),
        "mail_accounts_read_once",
      );
    }),
  );

  test.effect("cannot do what their service has no server for", () =>
    Effect.gen(function* () {
      const departmentId = yield* addDepartment("Desk");
      assert.isTrue(fits({}));
      assert.isFalse(fits({ departmentId, service: { _tag: "SendGrid" } }));
      assert.isFalse(fits({ service: { _tag: "Password", ...servers, smtp: null } }));
      assert.isTrue(fits({ sends: false, service: { _tag: "Password", ...servers, smtp: null } }));
    }),
  );
});

const google: MailService = { _tag: "Google", clientId: "wsctl" };

/** A service at which everybody consents, and what wsctl has asked it for. */
const service = (answer: (form: URLSearchParams) => Reply) => simulate(({ body }) => answer(new URLSearchParams(body)));

const tokens = service((form) => ({
  body:
    form.get("grant_type") === "authorization_code"
      ? '{ "access_token": "one", "expires_in": 3600, "refresh_token": "again" }'
      : '{ "access_token": "two", "expires_in": 3600 }',
}));

const through =
  (http: Layer.Layer<Http>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(Layer.build(http), (services) => Effect.provideContext(effect, services));

const token = Effect.map(outgoing, (route) => Redacted.value(route?.login.as?.proof.secret ?? Redacted.make("")));

layer(World.layer, { buildPerTest: true })("A mail account with a consent", (test) => {
  test.effect("is used once its owner has consented, and renews what it has got", () =>
    Effect.gen(function* () {
      const { http, received } = yield* tokens;
      yield* Effect.gen(function* () {
        const adminId = yield* addAdmin("Ada");
        const admin = asAdmin(adminId);
        const id = yield* MailAccounts.add({ ...own, service: google });
        assert.deepStrictEqual(yield* calls, [], "nobody can sign in yet");
        assert.isFalse((yield* view(id)).isOpen);
        assert.strictEqual((yield* Effect.flip(outgoing))._tag, "ModuleError");

        const url = yield* admin(operation(MailAccounts.ask(id)));
        const asked = Record.fromEntries(url.searchParams);
        assert.strictEqual(`${url.origin}${url.pathname}`, "https://accounts.google.com/o/oauth2/v2/auth");
        World.isWith(asked, {
          client_id: "wsctl",
          redirect_uri: "https://my.example/api/mail-accounts/consent",
          login_hint: address,
          access_type: "offline",
          code_challenge_method: "S256",
        });
        const state = asked["state"] ?? "";
        yield* admin(MailAccounts.consented({ state, code: "code" }, adminId));
        World.isWith(yield* view(id), { isOpen: true, trouble: null });
        assert.deepStrictEqual(yield* calls, [`check ${address}`]);
        assert.strictEqual(yield* token, "one");

        const exchanged = new URLSearchParams((yield* received)[0]?.body);
        World.isWith(Record.fromEntries(exchanged), { code: "code", client_secret: "first" });
        const verifier = Redacted.make(exchanged.get("code_verifier") ?? "");
        assert.strictEqual(Base64Url.encode(yield* Tokens.digestOf(verifier)), asked["code_challenge"]);

        yield* TestClock.adjust(Duration.minutes(59));
        assert.strictEqual(yield* token, "two");
        assert.strictEqual(yield* token, "two");
        const renewals = Array.drop(yield* received, 1);
        assert.lengthOf(renewals, 1);
        assert.strictEqual(new URLSearchParams(renewals[0]?.body).get("refresh_token"), "again");
      }).pipe(through(http));
    }),
  );

  test.effect("takes a consent only from the administrator who was sent for it, and within the hour", () =>
    Effect.gen(function* () {
      const { http, received } = yield* tokens;
      yield* Effect.gen(function* () {
        const adminId = yield* addAdmin("Ada");
        const eve = yield* addAdmin("Eve");
        const id = yield* MailAccounts.add({ ...own, service: google });
        const url = yield* asAdmin(adminId)(operation(MailAccounts.ask(id)));
        const state = url.searchParams.get("state") ?? "";
        const back = (parameters: Readonly<Record<string, string>>, who = adminId) =>
          answerOf(asAdmin(who)(MailAccounts.consented({ code: "code", ...parameters }, who)));
        assert.strictEqual(yield* back({ state }, eve), "link_expired");
        assert.strictEqual(yield* back({ state: `${state}A` }), "link_expired");
        assert.strictEqual(yield* back({}), "link_expired");
        yield* TestClock.adjust(Duration.minutes(61));
        assert.strictEqual(yield* back({ state }), "link_expired");
        assert.deepStrictEqual(yield* received, []);
        assert.isFalse((yield* view(id)).isOpen);
      }).pipe(through(http));
    }),
  );

  test.effect("says what went wrong, and forgets the consent for another mailbox", () =>
    Effect.gen(function* () {
      const { http } = yield* service((form) =>
        form.get("code") === "right"
          ? { body: '{ "access_token": "one", "refresh_token": "again" }' }
          : {
              status: 400,
              body: '{ "error": "invalid_grant", "error_description": "The code is wrong.\\r\\nTrace: 1" }',
            },
      );
      yield* Effect.gen(function* () {
        const adminId = yield* addAdmin("Ada");
        const admin = asAdmin(adminId);
        const id = yield* MailAccounts.add({ ...own, service: google });
        const state = (yield* admin(operation(MailAccounts.ask(id)))).searchParams.get("state") ?? "";
        const trouble = (parameters: Readonly<Record<string, string>>) =>
          Effect.andThen(
            admin(MailAccounts.consented({ state, ...parameters }, adminId)),
            Effect.map(view(id), (account) => account.trouble),
          );
        assert.strictEqual(yield* trouble({ error: "access_denied" }), "access_denied");
        assert.strictEqual(yield* trouble({ code: "wrong" }), "The code is wrong.");
        assert.isNull(yield* trouble({ code: "right" }));

        const { secret: _, ...edit } = { ...own, service: google };
        yield* MailAccounts.edit(id, { ...edit, sends: false });
        assert.isTrue((yield* view(id)).isOpen);
        yield* MailAccounts.edit(id, { ...edit, address: Email.make("other@example.com") });
        assert.isFalse((yield* view(id)).isOpen);
      }).pipe(through(http));
    }),
  );
});
