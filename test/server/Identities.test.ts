import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import {
  Array,
  Clock,
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Redacted,
  Ref,
  Schema,
  String,
  Struct,
} from "effect";
import { Digest } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { Jwk, Jwt } from "effect/jose";
import { TestClock } from "effect/testing";

import { NotFound, Refused, TooMany } from "#domain/Errors";
import type { ProviderInput, Return, ReturnAnswer } from "#domain/Identities";
import type { ProductId, UserId } from "#domain/Ids";
import { Email, Slug } from "#domain/Text";
import type { ProviderKind, SignInChange } from "#domain/Vocabulary";
import { Actor } from "#server/Actor";
import * as Connections from "#server/Connections";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import { users } from "#server/database/schema/index";
import * as Entrance from "#server/Entrance";
import * as FirstOrders from "#server/FirstOrders";
import * as Identities from "#server/Identities";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import { OpenId } from "#server/security/OpenId";
import * as Totp from "#server/security/Totp";
import * as Sessions from "#server/Sessions";
import * as SignInServices from "#server/SignInServices";
import { Tallies } from "#server/Tallies";

import { type Received, simulate } from "../support/http.ts";
import { overtaken } from "../support/overtaken.ts";
import * as World from "../support/world.ts";

const issuer = "https://id.example.com";
/** A service that would have wsctl ask for somebody without encryption. */
const plain = "https://plain.example.com";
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
  const careless = yield* toJson({
    issuer: plain,
    authorization_endpoint: `${plain}/authorize`,
    token_endpoint: `${plain}/token`,
    jwks_uri: `${plain}/keys`,
    userinfo_endpoint: String.replace("https:", "http:")(`${plain}/userinfo`),
  });
  const keys = yield* toJson({ keys: [pair.publicKey] });
  const user = yield* toJson({ id: 583231, login: "octocat", name: null });
  const emails = yield* toJson([
    { email: "old@example.com", primary: false, verified: true },
    { email: "octocat@example.com", primary: true, verified: true },
  ]);
  // The tokens for which each code is redeemed.
  const issued = new Map<string, string>();
  // What it says instead, as long as something is wrong with it.
  const instead = new Map<string, { readonly status: number; readonly body: string }>();
  const answer = ({ method, url, body }: Received) => {
    const asked = `${method} ${url.origin}${url.pathname}`;
    const trouble = instead.get(asked);
    if (trouble !== undefined) return trouble;
    const tokens = issued.get(new URLSearchParams(body).get("code") ?? "");
    const isRedeemed = asked === `POST ${issuer}/token` || asked === "POST https://github.com/login/oauth/access_token";
    return asked === `GET ${issuer}/.well-known/openid-configuration`
      ? json(discovery)
      : asked === `GET ${plain}/.well-known/openid-configuration`
        ? json(careless)
        : asked === `GET ${issuer}/keys`
          ? json(keys)
          : isRedeemed
            ? tokens === undefined
              ? { ...json(`{"error":"invalid_grant"}`), status: 400 }
              : json(tokens)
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
    options: { readonly by?: UserId | undefined; readonly isForged?: boolean; readonly to?: Slug } = {},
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
  return { asking, instead, received, visit };
});

/** The last request that was sent with a body. */
const posted = (all: ReadonlyArray<Received>) =>
  Option.getOrUndefined(Array.findLast(all, ({ method }) => method === "POST"));

const configure = (kind: ProviderKind = "oidc", values: Partial<ProviderInput> = {}) =>
  Effect.tap(
    Identities.addProvider({
      kind,
      name: "Example",
      slug,
      issuer: kind === "oidc" ? new URL(issuer) : null,
      clientId,
      secret: Redacted.make("client secret"),
      secretEndsOn: null,
      ...values,
    }),
    (id) => operation(SignInServices.offer(id)),
  );

const arrive = (
  { back, note, slug: at }: { readonly note: string | null; readonly back: Return; readonly slug: Slug },
  signedIn: UserId | null = null,
) => Identities.arrive(note, at, back, signedIn).pipe(fromHere);

const why = (error: unknown): string =>
  Schema.is(ModuleError)(error)
    ? error.reason
    : Schema.is(Refused)(error)
      ? error.rule
      : Schema.is(NotFound)(error)
        ? "not_found"
        : Schema.is(TooMany)(error)
          ? "too_many"
          : "failed";

/** Why something was refused, or else what came of it. */
const outcome = <A, E, R>(effect: Effect.Effect<{ readonly answer: ReturnAnswer } & A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => why(error),
    onSuccess: ({ answer }): string => answer._tag,
  });

/** What a browser has after somebody came back who is new, or was: the note, and whether the address is known to be theirs. */
type Arrived = Effect.Success<ReturnType<typeof arrive>>;

const nothingBegun = Redacted.make("");

/** Makes an account with what they came back with. The address is the one that the service made sure of, or a proven one. */
const enroll = ({ begun, note }: Pick<Arrived, "begun" | "note">, proven = begun) =>
  Identities.register(proven ?? nothingBegun, note, Struct.omit(newcomer, ["email"])).pipe(fromHere);

/** Orders a plan with what they came back with, and makes the account for it. */
const orderAs = (note: string | null, plan: ProductId, total: number) =>
  FirstOrders.placeFromElsewhere(note, {
    account: newcomer,
    order: {
      cart: { products: [World.cartProduct(plan)], domains: [], renewals: [], renewedServices: [], promotion: null },
      registrant: null,
      gateway: null,
      notes: "",
      referrer: null,
      total: World.dollars(total).amount,
    },
  }).pipe(fromHere);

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
  marketing: "none",
  email: ada,
  currency: World.usd,
} as const;

const register = (email = ada) => Effect.map(World.signUp({ email, password }).pipe(fromHere), ({ person }) => person);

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
        assert.isNull(unknown.passed);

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
        const said = { provider: "Example", name: "Ada Lovelace", email: ada, next: "/orders" };
        assert.deepStrictEqual(described, { slug, ...said });
        const made = yield* enroll(unknown);
        assert.strictEqual(made.next, "/orders");
        // The service has made sure that the address is hers, and she has no password.
        World.isWith(yield* userOf(ada), { passwordHash: null });
        assert.isNotNull((yield* userOf(ada)).verifiedAt);
        assert.strictEqual(yield* refusal(enroll(unknown)), "sign_in_expired");

        const again = yield* arrive(yield* visit({ sub: "248289761001", email: "other@example.com" }));
        assert.deepStrictEqual(again.answer, { _tag: "Entered", next: "/orders" });
        assert.isNotNull(again.passed);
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
        assert.strictEqual(yield* refusal(orderAs(note, plan, 900)), "price_changed");
        assert.strictEqual(yield* refusal(orderAs(null, plan, 1000)), "sign_in_expired");
        assert.isUndefined(yield* Database.use(({ read }) => read.query.users.findFirst()));
        // The service has made sure of the address, so that she need not confirm it before.
        World.isWith((yield* orderAs(note, plan, 1000)).invoice, { total: 1000 });
        const again = yield* arrive(yield* visit({ sub: "248289761001" }));
        assert.strictEqual(again.answer._tag, "Entered");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("makes one only with an address that is known to be theirs", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const unsure = yield* arrive(yield* visit({ sub: "1", isVerified: false }));
        assert.isNull(unsure.begun);
        assert.strictEqual(yield* refusal(enroll(unsure)), "sign_in_expired");
        assert.isUndefined(yield* Database.use(({ read }) => read.query.users.findFirst()));
        yield* enroll(unsure, yield* World.introduced(ada).pipe(fromHere));
        assert.isNotNull((yield* userOf(ada)).verifiedAt);
        const [hers] = yield* inquiry(Identities.own((yield* userOf(ada)).id));
        World.isWith(hers, { slug, email: ada });

        // It need not be the one that they have there.
        const lena = Email.make("lena@example.com");
        const other = yield* arrive(yield* visit({ sub: "2", email: "other@example.com" }));
        assert.isNotNull(other.begun);
        yield* enroll(other, yield* World.introduced(lena).pipe(fromHere));
        const [another] = yield* inquiry(Identities.own((yield* userOf(lena)).id));
        World.isWith(another, { slug, email: "other@example.com" });
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("does not tell whether somebody has an account with that address, which only the mail does", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const person = yield* register();
        const taken = yield* arrive(yield* visit({ sub: "7" }));
        const unsure = yield* arrive(yield* visit({ sub: "8", email: "lena@example.com", isVerified: false }));
        assert.deepStrictEqual(taken.answer, unsure.answer);
        assert.isNull(taken.begun);
        assert.isNull(unsure.begun);
        assert.isEmpty(yield* inquiry(Identities.own(person.id)));

        // With the code that they get then they are in the account that they have, and can connect it.
        const token = yield* Entrance.requestAccountCode({ email: ada, language: "en" }).pipe(fromHere);
        const entered = yield* Entrance.enterCode(token, yield* World.lastCode).pipe(fromHere);
        assert.strictEqual(entered.answer._tag, "Entered");
        assert.deepStrictEqual(yield* operation(Identities.join(person.id, taken.note)), { next: "/orders" });
        assert.strictEqual(yield* outcome(arrive(yield* visit({ sub: "7" }))), "Entered");
        assert.deepStrictEqual(yield* told, ["identity_added"]);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("connects what somebody came back with to whoever has shown who they are, and to nobody else", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        const id = yield* configure();
        const owner = yield* register();
        const lena = yield* register(Email.make("lena@example.com"));
        const joining = (person: typeof owner, note: string | null) =>
          refusal(operation(Identities.join(person.id, note)));
        const { note } = yield* arrive(yield* visit({ sub: "7" }));
        assert.strictEqual(yield* joining(owner, null), "sign_in_expired");
        assert.strictEqual(yield* joining(owner, "forged"), "sign_in_expired");
        // Whoever is still on the way there has shown nothing of an account there yet.
        assert.strictEqual(yield* joining(owner, (yield* visit({ sub: "7" })).note), "sign_in_expired");

        // Nobody waits with it for whoever has the address, and only takes the account over once they have proven it.
        const grace = Email.make("grace@example.com");
        const stranger = yield* World.comeUnproven({ email: grace, password }).pipe(fromHere);
        assert.strictEqual(yield* joining(stranger.person, note), "email_not_verified");

        assert.strictEqual(yield* joining(owner, note), "done");
        assert.strictEqual(yield* joining(lena, note), "identities_taken");
        const second = yield* arrive(yield* visit({ sub: "8" }));
        assert.strictEqual(yield* joining(owner, second.note), "identities_one_each");

        const late = yield* arrive(yield* visit({ sub: "9" }));
        const off = yield* arrive(yield* visit({ sub: "9" }));
        yield* TestClock.adjust(Duration.minutes(16));
        assert.strictEqual(yield* joining(lena, late.note), "sign_in_expired");
        yield* operation(Identities.removeProvider(id));
        assert.strictEqual(yield* joining(lena, off.note), "sign_in_expired");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("lets nobody wait in an account whose address is not proven yet", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
        const { note } = yield* arrive(yield* visit({ sub: "1", isVerified: false }));
        yield* orderAs(note, plan, 1000);
        World.isWith(yield* userOf(ada), { verifiedAt: null });
        // Whoever reads the mails there and chooses a password is the only one who gets in then.
        const { id } = yield* userOf(ada);
        yield* operation(Credentials.sendReset({ _tag: "User", id }));
        yield* World.resetPassword(yield* World.lastLink, password).pipe(fromHere);
        assert.isNotNull((yield* userOf(ada)).verifiedAt);
        const back = yield* arrive(yield* visit({ sub: "1", isVerified: false }));
        assert.strictEqual(back.answer._tag, "Unknown");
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
        assert.isNull(connected.passed);

        const { secret } = yield* inquiry(SecondSteps.proposeTotp(person));
        const code = Effect.map(Totp.code(secret), (digits) => Redacted.make(digits));
        yield* operation(SecondSteps.enableTotp(person, { secret, code: yield* code }));
        // Each code works once.
        yield* TestClock.adjust(Duration.seconds(30));

        const asked = yield* arrive(yield* visit({ sub: "7" }));
        assert.deepStrictEqual(asked.answer, { _tag: "SecondStep", next: "/orders" });
        const { passed } = asked;
        assert(passed !== null);
        const entered = yield* Entrance.showSecondStep("customer", passed.token, { code: yield* code }).pipe(fromHere);
        assert.isTrue(Option.isSome(yield* Sessions.customerOf(entered, "")));
        assert.deepStrictEqual(yield* told, ["identity_added", "authenticator_added"]);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("lets whoever changes their mind there go on where they were", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const person = yield* register();
        const declined = Effect.fnUntraced(function* (by?: UserId) {
          const away = yield* visit({ sub: "1" }, { by });
          const back = { ...away, back: { ...away.back, code: null } };
          assert.strictEqual(yield* outcome(arrive({ ...back, note: null }, by)), "sign_in_expired");
          return yield* arrive(back, by);
        });
        World.isWith(yield* declined(), {
          answer: { _tag: "Declined", next: "/login?next=%2Forders" },
          note: null,
          passed: null,
        });
        World.isWith(yield* declined(person.id), { answer: { _tag: "Declined", next: "/account/security" } });
        assert.isEmpty(yield* inquiry(Identities.own(person.id)));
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
        assert.strictEqual(yield* outcome(arrive({ ...away, note: null })), "sign_in_expired");
        assert.strictEqual(yield* outcome(arrive({ ...away, note: "forged" })), "sign_in_expired");
        const swapped = { ...away, back: { ...away.back, state: "guessed" } };
        assert.strictEqual(yield* outcome(arrive(swapped)), "sign_in_expired");
        assert.strictEqual(yield* outcome(arrive({ ...away, slug: Slug.make("other") })), "sign_in_expired");
        yield* TestClock.adjust(Duration.minutes(16));
        assert.strictEqual(yield* outcome(arrive(away)), "sign_in_expired");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("asks the service for a visitor no more often than they may set out to it", () =>
    Effect.gen(function* () {
      const { asking, received, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure();
        const away = yield* visit({ sub: "1" });
        // One note, and ever another code that somebody made up.
        const guessed = (guess: number) => ({ ...away, back: { ...away.back, code: Redacted.make(`guess ${guess}`) } });
        const outcomes = yield* Effect.forEach(Array.range(1, 40), (guess) => outcome(arrive(guessed(guess))));
        assert.strictEqual(Array.lastNonEmpty(outcomes), "too_many");
        const redeemed = Array.filter(yield* received, ({ url }) => url.pathname === "/token");
        assert.isAtMost(redeemed.length, 30);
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
        // A code that the service does not know is no failure of the service.
        const away = yield* visit({ sub: "1" });
        const unknown = { ...away, back: { ...away.back, code: Redacted.make("made up") } };
        assert.strictEqual(yield* outcome(arrive(unknown)), "sign_in_expired");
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
        assert.strictEqual(yield* outcome(arrive(away, lena.id)), "sign_in_expired");
        assert.strictEqual(yield* outcome(arrive(away, null)), "sign_in_expired");
        assert.strictEqual(yield* outcome(arrive(yield* visit({ sub: "7" }, { by: owner.id }), owner.id)), "Entered");
        const taken = yield* visit({ sub: "7" }, { by: lena.id });
        assert.strictEqual(yield* outcome(arrive(taken, lena.id)), "identities_taken");
        const second = yield* visit({ sub: "8" }, { by: owner.id });
        assert.strictEqual(yield* outcome(arrive(second, owner.id)), "identities_one_each");

        // Somebody comes in with it at the same moment.
        const last = yield* visit({ sub: "7" });
        const came = yield* overtaken(owner, Identities.disconnect(owner.id, slug), outcome(arrive(last)));
        assert.strictEqual(came, "sign_in_expired");
        assert.isEmpty(yield* inquiry(Identities.own(owner.id)));
        assert.strictEqual(yield* outcome(arrive(yield* visit({ sub: "7" }))), "Unknown");
        assert.deepStrictEqual(yield* told, ["identity_added", "identity_removed"]);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("asks GitHub by its API, as it has no OpenID Connect", () =>
    Effect.gen(function* () {
      const { asking, instead, received, visit } = yield* service;
      return yield* Effect.gen(function* () {
        yield* configure("github", { name: "GitHub" });
        const away = yield* visit({ sub: "unused" });
        assert.strictEqual(`${away.url.origin}${away.url.pathname}`, "https://github.com/login/oauth/authorize");
        const { note } = yield* arrive(away);
        assert.deepStrictEqual(yield* Identities.newcomer(note), {
          slug,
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

        // It says no with a status that means yes.
        const body = `{"error":"bad_verification_code","error_description":"The code passed is incorrect or expired."}`;
        instead.set("POST https://github.com/login/oauth/access_token", { status: 200, body });
        assert.strictEqual(yield* refusal(arrive(yield* visit({ sub: "" }))), "sign_in_expired");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("keeps nobody out who came in by it, once staff say that it is another service", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        const id = yield* configure();
        yield* enroll(yield* arrive(yield* visit({ sub: "7" })));
        const { id: userId } = yield* userOf(ada);
        const same = {
          kind: "oidc",
          name: "Renamed",
          slug,
          issuer: new URL(issuer),
          clientId,
          secretEndsOn: null,
        } as const;
        yield* Identities.editProvider(id, same);
        assert.lengthOf(yield* inquiry(Identities.own(userId)), 1);
        // She wants no codes by mail, as she has her account there.
        yield* operation(Credentials.allowMailCodes(userId, false));

        // At GitHub she is somebody else, or nobody. What she connected is of no use, so it does not count as a way in.
        yield* Identities.editProvider(id, { ...same, kind: "github", issuer: null, secret: Redacted.make("other") });
        const token = yield* Entrance.requestAccountCode({ email: ada, language: "en" }).pipe(fromHere);
        const entered = yield* Entrance.enterCode(token, yield* World.lastCode).pipe(fromHere);
        assert.strictEqual(entered.answer._tag, "Entered");
        assert.isEmpty(yield* inquiry(Identities.own(userId)));
        World.isWith(yield* inquiry(Identities.providerOf(id)), { people: 0 });
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("say how they do and who has nothing else, who hears of it once they are not offered any more", () =>
    Effect.gen(function* () {
      const { asking, visit } = yield* service;
      return yield* Effect.gen(function* () {
        const id = yield* configure();
        yield* enroll(yield* arrive(yield* visit({ sub: "7" })));
        const { id: hers } = yield* userOf(ada);
        const lena = Email.make("lena@example.com");
        yield* enroll(yield* arrive(yield* visit({ sub: "8", email: lena })));
        const { id: other } = yield* userOf(lena);
        yield* operation(
          Effect.flatMap(Effect.all([Writer, DateTime.now]), ([writer, passwordSince]) =>
            writer
              .update(users)
              .set({ passwordHash: "one that nobody knows", passwordSince })
              .where(eq(users.id, other)),
          ),
        );

        // A code that is made up is not the fault of the service, and one that it does not know what to do with is.
        const made = yield* visit({ sub: "7" });
        const madeUp = { ...made, back: { ...made.back, code: Redacted.make("made up") } };
        assert.strictEqual(yield* refusal(arrive(madeUp)), "sign_in_expired");
        assert.strictEqual(yield* refusal(arrive(yield* visit({ sub: "7" }, { isForged: true }))), "elsewhere_failed");
        yield* Tallies.use(({ write }) => write);
        World.isWith(yield* inquiry(Connections.signIn(id)), { today: { worked: 2, failed: 1 }, alone: 1 });

        const everybody = yield* inquiry(SignInServices.people(id, {}));
        assert.deepStrictEqual(
          Array.map(everybody.entries, ({ id: who, others }) => [who, others]),
          [
            [other, ["password", "mail"]],
            [hers, ["mail"]],
          ],
        );
        const alone = yield* inquiry(SignInServices.people(id, { only: "alone" }));
        assert.deepStrictEqual(Array.map(alone.entries, Struct.get("id")), [hers]);

        yield* operation(SignInServices.withdraw(id, { tells: true }));
        yield* operation(SignInServices.withdraw(id, { tells: true }));
        yield* World.work;
        assert.strictEqual(yield* World.mailsOf("SignInServiceOff"), 1);
        assert.isEmpty(yield* inquiry(Identities.offered));
        assert.strictEqual(yield* refusal(visit({ sub: "7" })), "not_found");

        yield* operation(SignInServices.offer(id));
        assert.strictEqual((yield* arrive(yield* visit({ sub: "7" }))).answer._tag, "Entered");
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("are said to fail, in their own words, for no longer than they do", () =>
    Effect.gen(function* () {
      const { asking, instead, visit } = yield* service;
      return yield* Effect.gen(function* () {
        const later = TestClock.adjust("1 minute");
        instead.set(`GET ${issuer}/.well-known/openid-configuration`, { status: 503, body: "" });
        assert.isTrue(yield* Effect.isFailure(configure()));
        instead.clear();
        const id = yield* configure();
        const standing = Effect.gen(function* () {
          yield* Tallies.use(({ write }) => write);
          const { standing: now } = yield* inquiry(Connections.signIn(id));
          return [now.state, now.trouble];
        });
        assert.deepStrictEqual(yield* standing, ["good", null]);

        yield* later;
        const over = `{"error":"invalid_client","error_description":"The secret is over.\\r\\nTrace ID: 7"}`;
        instead.set(`POST ${issuer}/token`, { status: 401, body: over });
        assert.strictEqual(yield* refusal(arrive(yield* visit({ sub: "7" }))), "elsewhere_failed");
        assert.deepStrictEqual(yield* standing, ["failing", "The secret is over."]);
        assert.strictEqual(yield* inquiry(Connections.broken), 1);

        yield* later;
        instead.clear();
        yield* arrive(yield* visit({ sub: "7" }));
        assert.deepStrictEqual(yield* standing, ["good", null]);
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );

  test.effect("are set up by staff only where they can be found", () =>
    Effect.gen(function* () {
      const { asking } = yield* service;
      return yield* Effect.gen(function* () {
        const elsewhere = new URL("https://nowhere.example.com");
        assert.strictEqual(yield* refusal(configure("oidc", { issuer: elsewhere })), "Unreachable");
        // Who somebody is, and the token to ask for it, go nowhere that anybody on the way can read and answer.
        const open = configure("oidc", { issuer: new URL(plain), slug: Slug.make("plain") });
        assert.strictEqual(yield* refusal(open), "Unreachable");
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
          secretEndsOn: null,
        } as const;
        const other = { ...edit, kind: "github", issuer: null } as const;
        assert.strictEqual(yield* refusal(Identities.editProvider(id, other)), "module_settings_incomplete");
        yield* operation(SignInServices.withdraw(id, { tells: false }));
        yield* Identities.editProvider(id, edit);
        assert.isEmpty(yield* inquiry(Identities.offered));
        assert.strictEqual(yield* refusal(Identities.setOut(slug, "/").pipe(fromHere)), "not_found");
        yield* operation(Identities.removeProvider(id));
        assert.isEmpty(yield* inquiry(Identities.providers));
      }).pipe(asking);
    }).pipe(Effect.scoped),
  );
});
