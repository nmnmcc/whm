import { assert, layer } from "@effect/vitest";
import { Array, Clock, Context, Duration, Effect, Layer, Option, Redacted, Ref, Schema, String } from "effect";
import { Digest } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { Jwk, Jwt } from "effect/jose";
import { TestClock } from "effect/testing";

import { NotFound, Refused } from "#domain/Errors";
import type { ProviderInput, Return, ReturnAnswer } from "#domain/Identities";
import type { UserId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import { Email, Slug } from "#domain/Text";
import type { ProviderKind, SignInChange } from "#domain/Vocabulary";
import * as Accounts from "#server/Accounts";
import { Actor } from "#server/Actor";
import * as Credentials from "#server/Credentials";
import { Database } from "#server/database/Database";
import * as FirstOrders from "#server/FirstOrders";
import * as Identities from "#server/Identities";
import { inquiry, known, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import { OpenId } from "#server/security/OpenId";
import * as Totp from "#server/security/Totp";

import { type Received, simulate } from "../support/http.ts";
import * as World from "../support/world.ts";

const issuer = "https://id.example.com";
const slug = Slug.make("example");
const clientId = "wsctl-client";
const ada = Email.make("ada@example.com");
const password = Redacted.make("correct horse battery");
const here = "198.51.100.7";
const fromHere = Effect.provideService(Actor, { _tag: "Guest", ip: here } as const);

const Claims = Schema.Struct({
  iss: Schema.String,
  sub: Schema.String,
  aud: Schema.String,
  exp: Schema.Int,
  iat: Schema.Int,
  nonce: Schema.String,
  name: Schema.String,
  email: Schema.String,
  email_verified: Schema.Boolean,
});

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));
const json = (body: string) => ({ body, headers: { "content-type": "application/json" } });

/** Somebody as the service knows them, and what it puts into their token besides. */
interface Visitor {
  readonly sub: string;
  readonly name?: string;
  readonly email?: string;
  readonly isVerified?: boolean;
  /** What a service that is not the right one, or not careful, would write. */
  readonly forged?: Partial<typeof Claims.Type>;
}

/** A service that speaks OpenID Connect, or the one of GitHub, played by a function. */
const service = Effect.gen(function* () {
  const pair = yield* Jwk.generateKeyPair({ algorithm: "ES256", kid: "now" });
  const key = yield* Jwk.importPrivate(pair.privateKey, "ES256");
  const stranger = yield* Effect.flatMap(Jwk.generateKeyPair({ algorithm: "ES256", kid: "now" }), ({ privateKey }) =>
    Jwk.importPrivate(privateKey, "ES256"),
  );
  const discovery = yield* toJson({
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/keys`,
  });
  const keys = yield* toJson({ keys: [pair.publicKey] });
  const user = yield* toJson({ id: 583231, login: "octocat", name: null });
  const emails = yield* toJson([
    { email: "old@example.com", primary: false, verified: true },
    { email: "octocat@example.com", primary: true, verified: true },
  ]);
  // The tokens for which each code is redeemed.
  const issued = new Map<string, string>();
  const answer = ({ method, url, body }: Received) => {
    const asked = `${method} ${url.origin}${url.pathname}`;
    const tokens = issued.get(new URLSearchParams(body).get("code") ?? "");
    const isRedeemed = asked === `POST ${issuer}/token` || asked === "POST https://github.com/login/oauth/access_token";
    return asked === `GET ${issuer}/.well-known/openid-configuration`
      ? json(discovery)
      : asked === `GET ${issuer}/keys`
        ? json(keys)
        : isRedeemed && tokens !== undefined
          ? json(tokens)
          : asked === "GET https://api.github.com/user"
            ? json(user)
            : asked === "GET https://api.github.com/user/emails"
              ? json(emails)
              : { status: 404, body: "{}" };
  };
  const { http, received } = yield* simulate(answer);

  /** Sets out to the service, signs in there and comes back with what it gave. */
  const visit = Effect.fnUntraced(function* (
    visitor: Visitor,
    options: { readonly by?: UserId; readonly isForged?: boolean; readonly to?: Slug } = {},
  ) {
    const departed =
      options.by === undefined
        ? yield* Identities.setOut(options.to ?? slug, "/orders")
        : yield* Identities.setOutToConnect(options.by, options.to ?? slug);
    const parameters = new URL(departed.url).searchParams;
    const at = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const claims = {
      iss: issuer,
      sub: visitor.sub,
      aud: clientId,
      iat: at,
      exp: at + 300,
      nonce: parameters.get("nonce") ?? "",
      name: visitor.name ?? "Ada Lovelace",
      email: visitor.email ?? ada,
      email_verified: visitor.isVerified ?? true,
      ...visitor.forged,
    };
    const code = `code-${issued.size}`;
    const token = yield* Jwt.sign(Claims, claims, options.isForged ? stranger : key);
    issued.set(code, yield* toJson({ access_token: "access", token_type: "Bearer", id_token: Redacted.value(token) }));
    const back = { code: Redacted.make(code), state: parameters.get("state") ?? "" };
    return { note: departed.note, back, url: new URL(departed.url), parameters, slug: options.to ?? slug };
  });

  // The one of the world is kept for all who ask for it.
  const services = yield* Layer.build(Layer.fresh(OpenId.layer).pipe(Layer.provide(http)));
  const openId = Context.get(services, OpenId);
  const asking = <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.provideService(effect, OpenId, openId);
  return { asking, received, visit };
});

/** The last request that was sent with a body. */
const posted = (all: ReadonlyArray<Received>) =>
  Option.getOrUndefined(Array.findLast(all, ({ method }) => method === "POST"));

const configure = (kind: ProviderKind = "oidc", values: Partial<ProviderInput> = {}) =>
  Identities.addProvider({
    kind,
    name: "Example",
    slug,
    issuer: kind === "oidc" ? new URL(issuer) : null,
    clientId,
    secret: Redacted.make("client secret"),
    enabled: true,
    ...values,
  });

const arrive = (
  { back, note, slug: at }: { readonly note: string | null; readonly back: Return; readonly slug: Slug },
  signedIn: UserId | null = null,
) => Identities.arrive(note, at, back, signedIn).pipe(fromHere);

const why = (error: unknown): string =>
  Schema.is(Refused)(error) ? error.rule : Schema.is(NotFound)(error) ? "not_found" : "failed";

/** Why something was refused, or else what came of it. */
const outcome = <A, E, R>(effect: Effect.Effect<{ readonly answer: ReturnAnswer } & A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => why(error),
    onSuccess: ({ answer }): string => answer._tag,
  });

const refusal = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => why(error),
    onSuccess: (): string => "done",
  });

const newcomer = {
  name: "Ada Lovelace",
  company: "",
  address: World.registrant.address,
  phone: null,
  taxId: "",
  language: "en",
  timeZone: "Europe/London",
  marketing: false,
  email: ada,
  currency: World.usd,
} as const;

const register = (email = ada) =>
  Effect.gen(function* () {
    yield* Accounts.register({ ...newcomer, email, password }).pipe(fromHere);
    const { read } = yield* Database;
    const { id } = yield* known(read.query.users.findFirst({ where: { email } }));
    return { _tag: "User", id } satisfies Person;
  });

const userOf = (email: Email) =>
  Effect.flatMap(Database, ({ read }) => known(read.query.users.findFirst({ where: { email } })));

/** What someone was told of, in order. */
const told = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(mails), (message): ReadonlyArray<SignInChange> =>
    message._tag === "SignInChanged" ? [message.change] : [],
  );
});

layer(World.layer, { buildPerTest: true })("Signing in with another service", (test) => {
  test.effect("makes an account for whoever is new, and lets them in with it from then on", () =>
    Effect.gen(function* () {
      const { asking, received, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const first = yield* visit({ sub: "248289761001" });
        const challenge = first.parameters.get("code_challenge");
        assert.strictEqual(first.parameters.get("code_challenge_method"), "S256");
        assert.strictEqual(first.parameters.get("client_id"), clientId);
        const unknown = yield* arrive(first);
        assert.deepStrictEqual(unknown.answer, { _tag: "Unknown", next: "/orders" });
        assert.isNull(unknown.token);

        // The code was redeemed with the secret, and with the verifier that only wsctl knew.
        const redeemed = yield* known(Effect.map(received, (all) => posted(all)));
        const form = new URLSearchParams(redeemed.body);
        const digest = yield* Digest.Digest;
        const verifier = new TextEncoder().encode(form.get("code_verifier") ?? "");
        assert.strictEqual(Base64Url.encode(yield* digest.digest(Digest.sha256, verifier)), challenge);
        assert.strictEqual(form.get("redirect_uri"), first.parameters.get("redirect_uri"));
        assert.isTrue(String.endsWith("/login/with/example")(form.get("redirect_uri") ?? ""));
        assert.isTrue(String.startsWith("Basic ")(redeemed.headers["authorization"] ?? ""));

        const described = yield* Identities.newcomer(unknown.note);
        assert.deepStrictEqual(described, { provider: "Example", name: "Ada Lovelace", email: ada, next: "/orders" });
        const made = yield* Identities.register(unknown.note, newcomer).pipe(fromHere);
        assert.strictEqual(made.next, "/orders");
        // The service has made sure that the address is hers, and she has no password.
        World.isWith(yield* userOf(ada), { passwordHash: null });
        assert.isNotNull((yield* userOf(ada)).verifiedAt);
        assert.strictEqual(
          yield* refusal(Identities.register(unknown.note, newcomer).pipe(fromHere)),
          "users_email_taken",
        );

        const again = yield* arrive(yield* visit({ sub: "248289761001", email: "other@example.com" }));
        assert.deepStrictEqual(again.answer, { _tag: "Entered", next: "/orders" });
        assert.isNotNull(again.token);
        const [connected] = yield* inquiry(Identities.own((yield* userOf(ada)).id));
        World.isWith(connected, { slug, name: "Example", email: ada });
        assert.isNotNull(connected?.lastUsedAt);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("makes it together with a first order, or not at all", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        yield* World.setRules({ verifyEmail: true });
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const { note } = yield* arrive(yield* visit({ sub: "248289761001" }));
        const order = {
          cart: {
            products: [World.cartProduct(plan)],
            domains: [],
            renewals: [],
            renewedServices: [],
            promotion: null,
          },
          registrant: null,
          gateway: null,
          notes: "",
          referrer: null,
        };
        const place = (total: number, back = note) =>
          FirstOrders.placeFromElsewhere(back, {
            account: newcomer,
            order: { ...order, total: World.dollars(total).amount },
          }).pipe(fromHere);
        assert.strictEqual(yield* refusal(place(900)), "price_changed");
        assert.strictEqual(yield* refusal(place(1000, null)), "elsewhere_expired");
        assert.isUndefined(yield* Database.use(({ read }) => read.query.users.findFirst()));
        // The service has made sure of the address, so that she need not confirm it before.
        World.isWith((yield* place(1000)).invoice, { total: 1000 });
        const again = yield* arrive(yield* visit({ sub: "248289761001" }));
        assert.strictEqual(again.answer._tag, "Entered");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("asks for a confirmation of an address that the service has not made sure of", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const { note } = yield* arrive(yield* visit({ sub: "1", isVerified: false }));
        yield* Identities.register(note, newcomer).pipe(fromHere);
        World.isWith(yield* userOf(ada), { verifiedAt: null });
        // Whoever reads the mails there and chooses a password is the only one who gets in then.
        const { id } = yield* userOf(ada);
        yield* operation(Credentials.sendReset({ _tag: "User", id }));
        yield* Credentials.resetPassword({ token: yield* World.lastLink, password }).pipe(fromHere);
        assert.isNotNull((yield* userOf(ada)).verifiedAt);
        const back = yield* arrive(yield* visit({ sub: "1", isVerified: false }));
        assert.strictEqual(back.answer._tag, "Unknown");

        const other = Email.make("lena@example.com");
        const second = yield* arrive(yield* visit({ sub: "2" }));
        yield* Identities.register(second.note, { ...newcomer, email: other }).pipe(fromHere);
        World.isWith(yield* userOf(other), { verifiedAt: null });
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("asks for the second step, as with a password", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const person = yield* register();
        const connected = yield* arrive(yield* visit({ sub: "7" }, { by: person.id }), person.id);
        assert.deepStrictEqual(connected.answer, { _tag: "Entered", next: "/account/security" });
        assert.isNull(connected.token);

        const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
        const code = Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));
        yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code }));
        // Each code works once.
        yield* TestClock.adjust(Duration.seconds(30));

        const asked = yield* arrive(yield* visit({ sub: "7" }));
        assert.strictEqual(asked.answer._tag, "SecondStep");
        assert.isNull(asked.token);
        const wrong = Redacted.make("000000");
        assert.strictEqual(yield* outcome(Identities.prove(asked.note, { code: wrong }).pipe(fromHere)), "totp_wrong");
        assert.strictEqual(
          yield* outcome(Identities.prove(null, { code: yield* code }).pipe(fromHere)),
          "elsewhere_expired",
        );
        const entered = yield* Identities.prove(asked.note, { code: yield* code }).pipe(fromHere);
        assert.deepStrictEqual(entered.answer, { _tag: "Entered", next: "/orders" });
        assert.isNotNull(entered.token);
        assert.deepStrictEqual(yield* told, ["identity_added", "authenticator_added"]);

        // A note counts no longer than what it stands for, and asking with it again does not renew it.
        const late = yield* arrive(yield* visit({ sub: "7" }));
        yield* TestClock.adjust(Duration.minutes(10));
        const again = yield* Identities.prove(late.note, { code: null }).pipe(fromHere);
        yield* TestClock.adjust(Duration.minutes(6));
        const expired = Identities.prove(again.note, { code: yield* code }).pipe(fromHere);
        assert.strictEqual(yield* outcome(expired), "elsewhere_expired");
        const cut = yield* arrive(yield* visit({ sub: "7" }));
        yield* operation(Identities.disconnect(person.id, slug));
        const gone = Identities.prove(cut.note, { code: yield* code }).pipe(fromHere);
        assert.strictEqual(yield* outcome(gone), "elsewhere_expired");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("takes back only the browser that set out, and not for long", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        yield* configure("oidc", { slug: Slug.make("other"), name: "Other" });
        const away = yield* visit({ sub: "1" });
        assert.strictEqual(yield* outcome(arrive({ ...away, note: null })), "elsewhere_expired");
        assert.strictEqual(yield* outcome(arrive({ ...away, note: "forged" })), "elsewhere_expired");
        const swapped = { ...away, back: { ...away.back, state: "guessed" } };
        assert.strictEqual(yield* outcome(arrive(swapped)), "elsewhere_expired");
        assert.strictEqual(yield* outcome(arrive({ ...away, slug: Slug.make("other") })), "elsewhere_expired");
        yield* TestClock.adjust(Duration.minutes(16));
        assert.strictEqual(yield* outcome(arrive(away)), "elsewhere_expired");
        // Whoever was asked for nothing more has nothing to show.
        const unknown = yield* arrive(yield* visit({ sub: "1" }));
        assert.strictEqual(
          yield* outcome(Identities.prove(unknown.note, { code: null }).pipe(fromHere)),
          "elsewhere_expired",
        );
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("believes only tokens that the service made for wsctl, for this visit", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const failing = (visitor: Visitor, isForged = false) =>
          Effect.flatMap(visit(visitor, { isForged }), (away) => outcome(arrive(away)));
        assert.strictEqual(yield* failing({ sub: "1", forged: { nonce: "again" } }), "elsewhere_failed");
        assert.strictEqual(yield* failing({ sub: "1", forged: { aud: "someone else" } }), "elsewhere_failed");
        assert.strictEqual(yield* failing({ sub: "1", forged: { iss: "https://evil.example" } }), "elsewhere_failed");
        assert.strictEqual(yield* failing({ sub: "1" }, true), "elsewhere_failed");
        const at = Math.floor((yield* Clock.currentTimeMillis) / 1000);
        assert.strictEqual(yield* failing({ sub: "1", forged: { exp: at - 120 } }), "elsewhere_failed");
        // A code that the service does not know.
        const away = yield* visit({ sub: "1" });
        const unknown = { ...away, back: { ...away.back, code: Redacted.make("made up") } };
        assert.strictEqual(yield* outcome(arrive(unknown)), "elsewhere_failed");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("connects an account there only to whoever set out, once", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const owner = yield* register();
        const lena = yield* register(Email.make("lena@example.com"));
        // Somebody else who is signed in in that browser does not get it.
        const away = yield* visit({ sub: "7" }, { by: owner.id });
        assert.strictEqual(yield* outcome(arrive(away, lena.id)), "elsewhere_expired");
        assert.strictEqual(yield* outcome(arrive(away, null)), "elsewhere_expired");
        assert.strictEqual(yield* outcome(arrive(yield* visit({ sub: "7" }, { by: owner.id }), owner.id)), "Entered");
        const taken = yield* visit({ sub: "7" }, { by: lena.id });
        assert.strictEqual(yield* outcome(arrive(taken, lena.id)), "identities_taken");
        const second = yield* visit({ sub: "8" }, { by: owner.id });
        assert.strictEqual(yield* outcome(arrive(second, owner.id)), "identities_one_each");

        yield* operation(Identities.disconnect(owner.id, slug));
        assert.isEmpty(yield* inquiry(Identities.own(owner.id)));
        assert.strictEqual(yield* outcome(arrive(yield* visit({ sub: "7" }))), "Unknown");
        assert.deepStrictEqual(yield* told, ["identity_added", "identity_removed"]);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("asks GitHub by its API, as it has no OpenID Connect", () =>
    Effect.gen(function* () {
      const { asking, received, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure("github", { name: "GitHub" });
        const away = yield* visit({ sub: "unused" });
        assert.strictEqual(`${away.url.origin}${away.url.pathname}`, "https://github.com/login/oauth/authorize");
        const { note } = yield* arrive(away);
        assert.deepStrictEqual(yield* Identities.newcomer(note), {
          provider: "GitHub",
          name: "octocat",
          email: Email.make("octocat@example.com"),
          next: "/orders",
        });
        const asked = yield* received;
        const token = yield* known(Effect.succeed(posted(asked)));
        assert.strictEqual(new URLSearchParams(token.body).get("client_secret"), "client secret");
        assert.isTrue(Array.every(asked, ({ isVerified }) => isVerified));
        assert.isTrue(Array.some(asked, ({ headers }) => headers["user-agent"] === "wsctl"));
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("are set up by staff only where they can be found", () =>
    Effect.gen(function* () {
      const { asking } = yield* service;
      return yield* Effect.gen(function* () {
        const elsewhere = new URL("https://nowhere.example.com");
        assert.strictEqual(yield* refusal(configure("oidc", { issuer: elsewhere })), "elsewhere_failed");
        const id = yield* configure();
        // GitHub needs not to be looked for.
        assert.strictEqual(yield* refusal(configure("github", { name: "GitHub" })), "identity_providers_slug_taken");
        const [found] = yield* inquiry(Identities.providers);
        World.isWith(found, { id, name: "Example", people: 0 });
        assert.strictEqual(found?.issuer?.href, `${issuer}/`);
        assert.isTrue(String.endsWith("/login/with/example")(found?.returnUrl ?? ""));
        assert.deepStrictEqual(yield* inquiry(Identities.offered), [{ slug, name: "Example" }]);

        const edit = {
          kind: "oidc",
          name: "Example",
          slug,
          issuer: new URL(issuer),
          clientId,
          enabled: false,
        } as const;
        const other = { ...edit, kind: "github", issuer: null } as const;
        assert.strictEqual(yield* refusal(Identities.editProvider(id, other)), "module_settings_incomplete");
        yield* Identities.editProvider(id, edit);
        assert.isEmpty(yield* inquiry(Identities.offered));
        assert.strictEqual(yield* refusal(Identities.setOut(slug, "/").pipe(fromHere)), "not_found");
        yield* operation(Identities.removeProvider(id));
        assert.isEmpty(yield* inquiry(Identities.providers));
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );
});
