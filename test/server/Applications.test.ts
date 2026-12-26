import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Exit, Layer, Record, Redacted, Ref, Schema, String, Struct } from "effect";
import { Base64, Base64Url } from "effect/encoding";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { Jwks, Jwt } from "effect/jose";
import { TestClock } from "effect/testing";

import { customerCookie } from "#domain/api/Access";
import { Claims } from "#domain/Applications";
import type { SecretId } from "#domain/Ids";
import { Language } from "#domain/Language";
import type { Person } from "#domain/Person";
import type { Replacement } from "#domain/Secrets";
import { Email } from "#domain/Text";
import type { SignInChange } from "#domain/Vocabulary";
import { asThemselves } from "#server/Actor";
import * as Applications from "#server/Applications";
import * as Connections from "#server/Connections";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Provider from "#server/http/Provider";
import { inquiry, operation } from "#server/Operation";
import * as Secrets from "#server/Secrets";
import * as Sessions from "#server/Sessions";
import * as SigningKeys from "#server/SigningKeys";
import { Tallies } from "#server/Tallies";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const issuer = "https://my.example";
const home = "https://forum.example/back";
// The example of RFC 7636.
const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** Asks wsctl as a browser or a program does, at the address of the installation. */
const ask = Effect.fnUntraced(function* (path: string, init: RequestInit = {}) {
  const answer = yield* HttpRouter.toHttpEffect(Provider.layer);
  const request = HttpServerRequest.fromWeb(new Request(new URL(path, issuer), init));
  return HttpServerResponse.toWeb(yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, request));
});

const bodyOf =
  <A, I>(schema: Schema.Codec<A, I>) =>
  (response: Response) =>
    Effect.flatMap(
      Effect.promise(() => response.json()),
      Schema.decodeUnknownEffect(Schema.toCodecJson(schema)),
    );

const ProtocolError = Schema.Struct({ error: Schema.String });
const errorOf = (response: Response) => Effect.map(bodyOf(ProtocolError)(response), ({ error }) => error);

const where = (response: Response) => new URL(response.headers.get("location") ?? "");

const encoder = new TextEncoder();
const basic = (id: string, secret: string) => `Basic ${Base64.encode(encoder.encode(`${id}:${secret}`))}`;

const IdClaims = Schema.Struct({
  iss: Schema.String,
  sub: Schema.String,
  aud: Schema.String,
  nonce: Schema.String,
  name: Schema.String,
  locale: Language,
  email: Email,
  email_verified: Schema.Boolean,
});

/** What someone was told of, in order. */
const told = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(mails), (message): ReadonlyArray<SignInChange> =>
    message._tag === "SignInChanged" ? [message.change] : [],
  );
});

/** A forum, and somebody who is signed in here. */
const forum = Effect.gen(function* () {
  const { clientId, secret } = yield* operation(
    Applications.add({ name: "Forum", address: new URL("https://forum.example"), returnAddresses: [home] }),
  );
  const { id } = yield* World.addCustomer();
  const person = yield* World.ownerOf(id);
  const token = yield* operation(Sessions.begin(person, ["password"]));
  const cookie = `${customerCookie.key}=${Redacted.value(token)}`;
  const asked = (more: Readonly<Record<string, string>> = {}, headers: Readonly<Record<string, string>> = { cookie }) =>
    ask(
      `/oauth/authorize?${new URLSearchParams({
        client_id: clientId,
        redirect_uri: home,
        response_type: "code",
        scope: "openid profile email",
        state: "s1",
        nonce: "n1",
        code_challenge: challenge,
        code_challenge_method: "S256",
        ...more,
      })}`,
      { headers },
    );
  const exchange = (fields: Readonly<Record<string, string>>, shown = Redacted.value(secret)) =>
    ask("/oauth/token", {
      method: "POST",
      body: new URLSearchParams(fields),
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: basic(clientId, shown) },
    });
  return { clientId, secret, person, asked, exchange };
});

/** Lets the program have what it asks for, and answers the code with which it comes back. */
const allowed = Effect.fnUntraced(function* (person: Extract<Person, { _tag: "User" }>, response: Response) {
  const request = where(response).searchParams.get("request") ?? "";
  const { url } = yield* operation(asThemselves(person, "198.51.100.7")(Applications.allow(request, person.id)));
  return new URL(url).searchParams.get("code") ?? "";
});

const redeemed = (code: string) => ({
  grant_type: "authorization_code",
  code,
  redirect_uri: home,
  code_verifier: verifier,
});

layer(Layer.merge(World.layer, HttpServer.layerServices), { buildPerTest: true })(
  "Signing in to other applications",
  (test) => {
    test.effect("asks someone once, and tells the application who they are", () =>
      Effect.gen(function* () {
        const { asked, clientId, exchange, person } = yield* forum;
        const first = yield* asked();
        assert.strictEqual(first.status, 303);
        assert.strictEqual(where(first).pathname, "/consent");
        const request = where(first).searchParams.get("request") ?? "";
        const { claims: shown, ...question } = yield* inquiry(Applications.question(request, person.id));
        World.isWith(question, { name: "Forum", isAllowed: false });

        const { url } = yield* operation(asThemselves(person, "198.51.100.7")(Applications.allow(request, person.id)));
        const back = new URL(url);
        assert.strictEqual(`${back.origin}${back.pathname}`, home);
        assert.deepStrictEqual([back.searchParams.get("state"), back.searchParams.get("iss")], ["s1", issuer]);
        const code = back.searchParams.get("code") ?? "";

        const answered = yield* exchange(redeemed(code));
        assert.strictEqual(answered.status, 200);
        assert.strictEqual(answered.headers.get("cache-control"), "no-store");
        const tokens = yield* bodyOf(Applications.TokenAnswer)(answered);
        assert.strictEqual(tokens.scope, "openid profile email");
        const keys = yield* Effect.flatMap(ask("/oauth/keys"), bodyOf(Jwks.KeySet));
        const { claims } = yield* Jwt.verifyWithKeySet(IdClaims, tokens.id_token, {
          algorithms: ["RS256"],
          issuer,
          audience: clientId,
        }).pipe(Effect.provideServiceEffect(Jwks.Jwks, Jwks.makeLocal(keys)));
        World.isWith(claims, {
          sub: person.id,
          nonce: "n1",
          name: "Ada Lovelace",
          locale: "en",
          email_verified: true,
        });
        // What is sent is what they saw before they allowed it.
        assert.deepStrictEqual(Struct.pick(claims, ["sub", "name", "locale", "email", "email_verified"]), shown);
        // A code is good once.
        assert.strictEqual(yield* Effect.flatMap(exchange(redeemed(code)), errorOf), "invalid_grant");

        const info = (token: string) => ask("/oauth/userinfo", { headers: { authorization: `Bearer ${token}` } });
        const learnt = yield* Effect.flatMap(info(tokens.access_token), bodyOf(Claims));
        World.isWith(learnt, { sub: person.id, name: "Ada Lovelace", locale: "en", email_verified: true });
        assert.strictEqual((yield* info("nothing")).status, 401);

        // Next time they go straight back.
        const again = yield* asked();
        assert.strictEqual(`${where(again).origin}${where(again).pathname}`, home);
        assert.isNotNull(where(again).searchParams.get("code"));
        // Who wants to learn more asks again.
        assert.strictEqual(where(yield* asked({ prompt: "consent" })).pathname, "/consent");
      }),
    );

    test.effect("gives nothing to whoever shows the wrong things, or comes too late", () =>
      Effect.gen(function* () {
        const { asked, exchange, person } = yield* forum;
        const code = yield* allowed(person, yield* asked());
        const wrong = (fields: Readonly<Record<string, string>>, shown?: string) =>
          Effect.flatMap(exchange(fields, shown), errorOf);
        assert.strictEqual(yield* wrong(redeemed(code), "guessed"), "invalid_client");
        assert.strictEqual(yield* wrong({ ...redeemed(code), grant_type: "password" }), "unsupported_grant_type");
        assert.strictEqual(yield* wrong({ ...redeemed(code), code_verifier: challenge }), "invalid_grant");
        const late = yield* allowed(person, yield* asked({ prompt: "consent" }));
        yield* TestClock.adjust(Duration.minutes(3));
        assert.strictEqual(yield* wrong(redeemed(late)), "invalid_grant");
        const elsewhere = yield* allowed(person, yield* asked({ prompt: "consent" }));
        assert.strictEqual(
          yield* wrong({ ...redeemed(elsewhere), redirect_uri: "https://forum.example/" }),
          "invalid_grant",
        );
      }),
    );

    test.effect("lets the former secret work beside the new one, until it ends or is ended", () =>
      Effect.gen(function* () {
        const { asked, clientId, exchange, person, secret } = yield* forum;
        /** What a program gets for a good code with this secret. */
        const statusWith = Effect.fnUntraced(function* (shown: Redacted.Redacted) {
          const code = yield* allowed(person, yield* asked({ prompt: "consent" }));
          return (yield* exchange(redeemed(code), Redacted.value(shown))).status;
        });
        const replace = (days: Replacement["days"]) => operation(Applications.replaceSecret(clientId, { days }));
        const secrets = inquiry(Secrets.list({ applicationId: clientId }));

        const second = yield* replace(7);
        assert.notStrictEqual(Redacted.value(second.secret), Redacted.value(secret));
        assert.deepStrictEqual([yield* statusWith(secret), yield* statusWith(second.secret)], [200, 200]);
        const [present, former] = yield* secrets;
        World.isWith(present, { endsAt: null, lastUsedAt: yield* DateTime.now });
        assert.deepStrictEqual(former?.endsAt, DateTime.add(yield* DateTime.now, { days: 7 }));

        // One that ends already does not end later, because yet another one has come.
        const third = yield* replace(30);
        assert.deepStrictEqual((yield* secrets)[2]?.endsAt, former?.endsAt);
        yield* TestClock.adjust(Duration.days(7));
        assert.deepStrictEqual(
          [yield* statusWith(secret), yield* statusWith(second.secret), yield* statusWith(third.secret)],
          [401, 200, 200],
        );

        const [last, before] = yield* secrets;
        assert(last !== undefined && before !== undefined);
        // Without the present one nobody could sign in there.
        const ending = (id: SecretId) => Effect.exit(operation(Applications.endSecret(clientId, id)));
        assert.isTrue(Exit.isFailure(yield* ending(last.id)));
        assert.isTrue(Exit.isSuccess(yield* ending(before.id)));
        assert.deepStrictEqual([yield* statusWith(second.secret), yield* statusWith(third.secret)], [401, 200]);
        // With no day left the former one is of no use at once.
        const fourth = yield* replace(0);
        assert.deepStrictEqual([yield* statusWith(third.secret), yield* statusWith(fourth.secret)], [401, 200]);
        assert.lengthOf(yield* secrets, 1);
      }),
    );

    test.effect("tells staff how it went there, and who signed in last", () =>
      Effect.gen(function* () {
        const { asked, clientId, exchange, person } = yield* forum;
        yield* exchange(redeemed(yield* allowed(person, yield* asked())));
        yield* asked({ redirect_uri: "https://evil.example/back" });
        yield* asked({ response_type: "token" });
        yield* asked({ response_type: "token" });
        yield* exchange(redeemed("none"), "guessed");
        yield* exchange(redeemed("none"));
        // That somebody does not want it, or is not signed in yet, is no failure.
        const request = where(yield* asked({ prompt: "consent" })).searchParams.get("request") ?? "";
        yield* inquiry(Applications.deny(request));
        yield* asked({ prompt: "none" }, {});
        yield* Tallies.use(({ write }) => write);

        const now = yield* DateTime.now;
        const staff = asAdmin(yield* addAdmin("Root"));
        const { signIns, standing } = yield* inquiry(Connections.application(clientId)).pipe(staff);
        assert.deepStrictEqual(signIns.today, { done: 1, failed: 5 });
        assert.deepStrictEqual(
          Record.fromEntries(Array.map(signIns.failures, ({ count, why }) => [why, count] as const)),
          { address: 1, code: 1, request: 2, secret: 1 },
        );
        assert.deepStrictEqual(signIns.lately, [{ id: person.id, name: "Ada Lovelace", at: now }]);
        World.isWith(standing, { succeededAt: now, trouble: null });
        // Who may not see customers learns only how often.
        const without = asAdmin(yield* addAdmin("Technician"));
        yield* operation(
          Writer.use((writer) =>
            writer
              .update(tables.roles)
              .set({ permissions: ["settings"] })
              .where(eq(tables.roles.name, "Technician")),
          ),
        );
        assert.isNull((yield* inquiry(Connections.application(clientId)).pipe(without)).signIns.lately);
        World.isWith(standing.days.at(-1), { worked: 1, failed: 5 });
      }),
    );

    test.effect("is tested by looking whether people can be sent back", () =>
      Effect.gen(function* () {
        const { websites } = yield* World.Outside;
        const { clientId } = yield* forum;
        const trial = Connections.test({ _tag: "Application", id: clientId });
        yield* Ref.set(websites, { "forum.example": { addresses: [], shows: null } });
        World.isWith(yield* trial, { _tag: "Fails" });
        yield* Ref.set(websites, {});
        assert.deepStrictEqual(yield* trial, { _tag: "Works" });
        // What runs on the computer of somebody can only be reached there.
        const own = { name: "Forum", address: new URL("https://forum.example") };
        yield* operation(Applications.edit(clientId, { ...own, returnAddresses: ["http://localhost:8080/back"] }));
        assert.deepStrictEqual(yield* trial, { _tag: "Untried" });
      }),
    );

    test.effect("sends nobody to an address that the application did not name", () =>
      Effect.gen(function* () {
        const { asked } = yield* forum;
        const refused = yield* asked({ redirect_uri: "https://evil.example/back" });
        assert.strictEqual(refused.status, 400);
        assert.isNull(refused.headers.get("location"));
        assert.strictEqual((yield* asked({ client_id: "01948a3e-0000-7000-8000-000000000000" })).status, 400);
        // What else is wrong the application learns itself.
        const errorAt = (response: Response) => where(response).searchParams.get("error");
        assert.strictEqual(errorAt(yield* asked({ scope: "email" })), "invalid_scope");
        assert.strictEqual(errorAt(yield* asked({ response_type: "token" })), "unsupported_response_type");
        assert.strictEqual(errorAt(yield* asked({ code_challenge_method: "plain" })), "invalid_request");
        assert.strictEqual(errorAt(yield* asked({ prompt: "none" }, {})), "login_required");
        assert.strictEqual(errorAt(yield* asked({ prompt: "none" })), "consent_required");
        // Strangers sign in on the way.
        assert.strictEqual(where(yield* asked({}, {})).pathname, "/consent");
      }),
    );

    test.effect("sends nobody to an address that the application names no more", () =>
      Effect.gen(function* () {
        const { asked, clientId, person } = yield* forum;
        const request = where(yield* asked()).searchParams.get("request") ?? "";
        const moved = ["https://forum.example/elsewhere"];
        const forumNow = { name: "Forum", address: new URL("https://forum.example"), returnAddresses: moved };
        yield* operation(Applications.edit(clientId, forumNow));
        const allowing = operation(asThemselves(person, "198.51.100.7")(Applications.allow(request, person.id)));
        assert.isTrue(Exit.isFailure(yield* Effect.exit(allowing)));
        assert.isTrue(Exit.isFailure(yield* Effect.exit(inquiry(Applications.deny(request)))));
        assert.isTrue(Exit.isFailure(yield* Effect.exit(inquiry(Applications.question(request, person.id)))));
      }),
    );

    test.effect("gives no code for whoever still has to set up a second step", () =>
      Effect.gen(function* () {
        const { asked, person } = yield* forum;
        yield* World.setRules({ customerSecondStep: true });
        const first = yield* asked();
        assert.strictEqual(where(first).pathname, "/consent");
        const request = where(first).searchParams.get("request") ?? "";
        const allowing = operation(asThemselves(person, "198.51.100.7")(Applications.allow(request, person.id)));
        assert.isTrue(Exit.isFailure(yield* Effect.exit(allowing)));
      }),
    );

    test.effect("forgets what someone withdraws, and tells them what they allowed", () =>
      Effect.gen(function* () {
        const { asked, clientId, exchange, person } = yield* forum;
        const code = yield* allowed(person, yield* asked());
        const tokens = yield* Effect.flatMap(exchange(redeemed(code)), bodyOf(Applications.TokenAnswer));
        World.isWith((yield* inquiry(Applications.allowed(person.id)))[0], { name: "Forum" });
        assert.deepStrictEqual(yield* told, ["application_allowed"]);

        yield* operation(asThemselves(person, "")(Applications.withdraw(person.id, clientId)));
        assert.lengthOf(yield* inquiry(Applications.allowed(person.id)), 0);
        const info = yield* ask("/oauth/userinfo", { headers: { authorization: `Bearer ${tokens.access_token}` } });
        assert.strictEqual(info.status, 401);
        assert.strictEqual(where(yield* asked()).pathname, "/consent");
      }),
    );

    test.effect("changes its key after a while, which programs can learn of before anything is signed with it", () =>
      Effect.gen(function* () {
        const { asked, exchange, person } = yield* forum;
        const names = Effect.map(Effect.flatMap(ask("/oauth/keys"), bodyOf(Jwks.KeySet)), ({ keys }) =>
          Array.map(keys, ({ kid }) => kid),
        );
        /** The name of the key that has signed for somebody now. */
        const signer = Effect.gen(function* () {
          const code = yield* allowed(person, yield* asked({ prompt: "consent" }));
          const { id_token } = yield* Effect.flatMap(exchange(redeemed(code)), bodyOf(Applications.TokenAnswer));
          const [header] = String.split(id_token, ".");
          const Header = Schema.fromJsonString(Schema.Struct({ kid: Schema.String }));
          return (yield* Schema.decodeEffect(Header)(yield* Effect.fromResult(Base64Url.decodeString(header)))).kid;
        });
        const [first] = yield* names;
        assert.strictEqual(yield* signer, first);

        yield* TestClock.adjust(Duration.days(90));
        // The one that has come beside it signs a day later.
        assert.strictEqual(yield* signer, first);
        const [second, ...others] = yield* names;
        assert.deepStrictEqual(others, [first]);
        yield* TestClock.adjust(Duration.hours(25));
        assert.strictEqual(yield* signer, second);
        assert.deepStrictEqual(yield* names, [second, first]);
        yield* TestClock.adjust(Duration.days(2));
        assert.strictEqual(yield* signer, second);
        assert.deepStrictEqual(yield* names, [second]);

        // Whoever fears for the key has another one at once.
        yield* operation(SigningKeys.replace);
        const replaced = yield* names;
        assert.lengthOf(replaced, 1);
        assert.notDeepEqual(replaced, [second]);
        assert.deepStrictEqual([yield* signer], replaced);
      }),
    );

    test.effect("says where everything is", () =>
      Effect.gen(function* () {
        const Discovery = Schema.Struct({
          issuer: Schema.String,
          token_endpoint: Schema.String,
          jwks_uri: Schema.String,
        });
        const described = yield* Effect.flatMap(ask("/.well-known/openid-configuration"), bodyOf(Discovery));
        assert.deepStrictEqual(described, {
          issuer,
          token_endpoint: `${issuer}/oauth/token`,
          jwks_uri: `${issuer}/oauth/keys`,
        });
      }),
    );
  },
);
