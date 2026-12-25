import { BrowserCrypto, BrowserRuntime, BrowserWorkerRunner } from "@effect/platform-browser";
import { PgliteClient } from "@effect/sql-pglite";
/** The thread of the demo: a world, and a visitor who is signed in on both sides of it. */
import postgresFiles from "@electric-sql/pglite/pglite.data?url";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Fiber,
  Layer,
  Option,
  Ref,
  Result,
  Schema,
  Stream,
  Struct,
  SubscriptionRef,
  TxReentrantLock,
} from "effect";
import { Cookies, FetchHttpClient, Headers, HttpClient, HttpClientRequest } from "effect/http";
import { RpcServer } from "effect/rpc";
import { SqlClient } from "effect/sql";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { usualDecimals } from "#domain/Money";
import { CurrencyCode, Email } from "#domain/Text";
import { extensions } from "#server/database/Pglite";
import { Assets, fromBuild, Manifest } from "#server/http/Assets";
import { type Letter as Sent, Mailer } from "#server/mail/Mailer";

import * as Browser from "./Browser.ts";
import { Channels, scan } from "./Elsewhere.ts";
import type { Request } from "./Exchange.ts";
import * as Press from "./Press.ts";
import { lena, staffEmail } from "./Sample.ts";
import { Channel, type Code, Day, type Letter, Opening, type Progress, Stage, type Step } from "./Stage.ts";
import * as Story from "./Story.ts";
import * as Time from "./Time.ts";
import * as World from "./World.ts";

/** What the page around the demo has said when it started this thread. */
class Visitor extends Context.Service<Visitor, Opening>()("wsctl/demo/Visitor") {
  static readonly layer = Layer.effect(this, Effect.orDie(Schema.decodeEffect(Opening)(self.name)));
}

/** A file of the demo. */
const fetched = Effect.fnUntraced(function* (path: string) {
  const { files } = yield* Visitor;
  const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
  return yield* client.get(new URL(path, files));
}, Effect.orDie);

const bytes = (path: string) => Effect.orDie(Effect.flatMap(fetched(path), ({ arrayBuffer }) => arrayBuffer));

/** How far the world is, for whoever waits. */
class Beginning extends Context.Service<Beginning, SubscriptionRef.SubscriptionRef<Progress>>()(
  "wsctl/demo/Beginning",
) {
  static readonly layer = Layer.effect(this, SubscriptionRef.make<Progress>({ _tag: "Underway", step: "files" }));
}

/** Tells what comes next, and lets go for a moment so that it is heard: what follows keeps the whole thread busy. */
const next = (step: Step) =>
  Effect.flatMap(Beginning, (beginning) => SubscriptionRef.set(beginning, { _tag: "Underway", step })).pipe(
    Effect.andThen(Effect.sleep("1 millis")),
  );

/** The database as it was put away, and PostgreSQL itself. All of it comes at once, as it is most of what the demo weighs. */
const stored = Layer.unwrap(
  Effect.gen(function* () {
    const [loadDataDir, fsBundle] = yield* Effect.all(
      [
        Effect.map(bytes("world.bin"), (dump) => new Blob([dump], { type: "application/gzip" })),
        Effect.flatMap(bytes(postgresFiles), (packed) =>
          Effect.promise(() =>
            new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).blob(),
          ),
        ),
      ],
      { concurrency: "unbounded" },
    );
    yield* next("database");
    return PgliteClient.layer({ extensions, loadDataDir, fsBundle });
  }),
);

const Last = Schema.Tuple([Schema.Struct({ at: Schema.Finite })]);

/**
 * The clock goes on where the database was put away, so that nothing is
 * overdue that was not then. The links of old mails lead to this visitor.
 */
const awake = Layer.effectDiscard(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { url } = yield* Visitor;
    const [{ at }] = yield* Effect.flatMap(
      sql`SELECT extract(epoch FROM max(created_at))::float8 * 1000 AS at FROM activities`,
      Schema.decodeUnknownEffect(Last),
    );
    yield* Time.set(at);
    yield* sql`UPDATE email_logs SET body = replace(body, ${Story.address.href}, ${url.href})`;
    yield* next("server");
  }).pipe(Effect.orDie),
);

/** So many mails are kept. */
const room = 50;

/** The mails that were sent, the latest first. */
class Mailbox extends Context.Service<Mailbox, SubscriptionRef.SubscriptionRef<ReadonlyArray<Sent>>>()(
  "wsctl/demo/Mailbox",
) {
  static readonly layer = Layer.effect(this, SubscriptionRef.make<ReadonlyArray<Sent>>([]));
}

const mailer = Layer.effect(
  Mailer,
  Effect.map(Mailbox, (mailbox) =>
    Mailer.of({
      usual: { address: "mail.example.com:587", from: Email.make("billing@example.com") },
      send: (_, letter) => SubscriptionRef.update(mailbox, (before) => Array.take(Array.prepend(before, letter), room)),
      check: () => Effect.void,
    }),
  ),
);

/** A mail as someone sees it who looks at all of them. */
const shown = ({ enclosures, from, html, id, recipient, subject }: Sent): Letter => ({
  id,
  sender: from.name,
  recipient,
  subject,
  html,
  enclosures: Array.map(enclosures, ({ name }) => name),
});

const assets = Layer.effect(
  Assets,
  Effect.gen(function* () {
    const { files } = yield* Visitor;
    const { text } = yield* fetched("client/manifest.json");
    const manifest = yield* Effect.orDie(Effect.flatMap(text, Schema.decodeEffect(Manifest)));
    return Assets.of({ vite: null, build: null, tags: fromBuild(manifest, new URL("client/", files)) });
  }),
);

const printer = Layer.unwrap(Effect.map(Visitor, ({ files }) => Press.layer(files)));

const world = Layer.unwrap(Effect.map(Visitor, ({ url }) => World.layer(url))).pipe(
  Layer.provide([mailer, printer, assets]),
  Layer.provideMerge(awake),
  Layer.provideMerge(stored),
);

const today = DateTime.withCurrentZoneOffset(CalendarDate.today, 0);

const Done = Schema.Tuple([Day.mapFields(Struct.omit(["today"]))]);

/** Lets a day pass, and looks up what was done in it. */
const passed = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const before = DateTime.formatIso(yield* DateTime.now);
  yield* Time.passDay;
  const [done] = yield* Effect.flatMap(
    sql`
      SELECT
        (SELECT count(*)::int FROM invoices WHERE created_at > ${before}::timestamptz) AS invoices,
        (SELECT count(*)::int FROM transactions WHERE refund_of IS NULL AND created_at > ${before}::timestamptz) AS payments,
        (SELECT count(*)::int FROM email_logs WHERE created_at > ${before}::timestamptz) AS mails
    `,
    Schema.decodeUnknownEffect(Done),
  );
  return { ...done, today: yield* today };
});

/** An amount as a channel writes it, in the usual decimals of its currency. */
const moneyOf = (amount: string, currency: string) =>
  Option.flatMap(Schema.decodeOption(CurrencyCode)(currency), (code) => {
    const decimals = usualDecimals(code);
    return Option.map(Amount.parse(amount, decimals), (units) => ({ amount: units, currency: { code, decimals } }));
  });

/** Everyone who takes part once the world is open: two who are signed in, and what they can ask for. */
const play = Effect.gen(function* () {
  const { client } = yield* World.World;
  const channels = yield* Channels;
  const codesOf = (channel: Channel) =>
    Effect.map(channels[channel].waiting, (waiting) =>
      Array.filterMap(waiting, ({ amount, code, currency, subject, trade }) =>
        Option.match(code === null ? Option.none() : moneyOf(amount, currency), {
          onNone: () => Result.failVoid,
          onSome: (money): Result.Result<Code, void> => Result.succeed({ channel, trade, amount: money, subject }),
        }),
      ),
    );
  const codes = Effect.map(Effect.forEach(Channel.literals, codesOf), Array.flatten);
  const { language, timeZone, url } = yield* Visitor;
  const services = yield* Effect.context<Effect.Services<typeof passed>>();

  // An answer out of a service worker cannot set cookies, so that they are kept here.
  const jar = yield* Ref.make(Cookies.empty);
  // Their session says on what they are, as it does where a browser signs in by itself.
  const theirs = HttpClient.mapRequest(client, HttpClientRequest.setHeader("user-agent", navigator.userAgent));
  const browser = yield* Effect.provideService(Browser.open(url.href, jar), HttpClient.HttpClient, theirs);
  const customer = yield* Ref.make(lena);
  const signedIn = Effect.gen(function* () {
    yield* Browser.signIn(browser, "customer", yield* Ref.get(customer));
    yield* Browser.signIn(browser, "staff", staffEmail);
  }).pipe(Effect.orDie);
  // Whoever asks for something waits until it is clear who is signed in. A day that passes ends the sessions before it
  // begins new ones, and somebody else comes in only once the one before has left.
  const door = yield* TxReentrantLock.make();

  yield* next("guests");
  yield* signedIn;
  yield* Effect.gen(function* () {
    const { account, self } = browser.customer;
    yield* account.edit({ payload: { ...(yield* account.get()), language, timeZone } });
    yield* self.edit({ payload: { ...(yield* self.get()), language } });
    const { staffSelf } = browser.staff;
    yield* staffSelf.edit({ payload: { ...(yield* staffSelf.get()), language, timeZone } });
  }).pipe(Effect.orDie);

  const asked = Browser.keepingIn(jar)(client);
  return {
    answer: Effect.fnUntraced(function* ({ body, headers, method, url: address }: Request) {
      const request = HttpClientRequest.empty.pipe(
        HttpClientRequest.setMethod(method),
        HttpClientRequest.setUrl(address),
        HttpClientRequest.setHeaders({ ...headers, "accept-language": language }),
        body.length === 0 ? (empty) => empty : HttpClientRequest.bodyUint8Array(body, headers["content-type"]),
      );
      const response = yield* TxReentrantLock.withReadLock(door, asked.execute(request));
      return {
        status: response.status,
        // The demo shows the pages in frames of its own, which their policy forbids everywhere else.
        headers: Headers.remove(response.headers, "content-security-policy"),
        body: new Uint8Array(yield* response.arrayBuffer),
      };
    }, Effect.orDie),
    // Sessions end while nobody is there, so that the visitor signs in each day.
    passDay: passed.pipe(Effect.provideContext(services), Effect.orDie, Effect.tap(signedIn), (day) =>
      TxReentrantLock.withWriteLock(door, day),
    ),
    // A telephone that is held to the screen sees a new code within a second.
    codes: Stream.changes(Stream.mapEffect(Stream.tick("1 second"), () => codes)),
    pay: (channel: Channel, trade: string) => Effect.provideService(scan(client, channel, trade), Channels, channels),
    // Who is a guest, or only invited so far, sees what everyone does who is not signed in.
    welcome: (email: string) =>
      Browser.signIn(browser, "customer", email).pipe(
        Effect.andThen(Ref.set(customer, email)),
        Effect.catch(() => browser.shared.entrance.signOut({ params: { realm: "customer" } })),
        Effect.ignore,
        (entering) => TxReentrantLock.withWriteLock(door, entering),
      ),
  };
});

/** What can be asked for once the world is open. */
class Scene extends Context.Service<Scene, Effect.Success<typeof play>>()("wsctl/demo/Scene") {}

const handlers = Stage.toLayer(
  Effect.gen(function* () {
    const mailbox = yield* Mailbox;
    const beginning = yield* Beginning;
    // The page hears from this thread while the world is still being made.
    const scene = yield* Layer.build(Layer.effect(Scene, play).pipe(Layer.provide(world))).pipe(
      Effect.map(Context.get(Scene)),
      Effect.tap(Effect.flatMap(today, (day) => SubscriptionRef.set(beginning, { _tag: "Open", today: day }))),
      Effect.orDie,
      Effect.forkScoped,
      Effect.map(Fiber.join),
    );
    return {
      Progress: () => Stream.merge(SubscriptionRef.changes(beginning), Stream.drain(Stream.fromEffect(scene))),
      Answer: (request) => Effect.flatMap(scene, ({ answer }) => answer(request)),
      PassDay: () => Effect.flatMap(scene, ({ passDay }) => passDay),
      Welcome: ({ email }) => Effect.flatMap(scene, ({ welcome }) => welcome(email)),
      Letters: () => Stream.map(SubscriptionRef.changes(mailbox), Array.map(shown)),
      Codes: () => Stream.unwrap(Effect.map(scene, ({ codes }) => codes)),
      Scan: ({ channel, trade }) => Effect.flatMap(scene, ({ pay }) => pay(channel, trade)),
      Enclosure: ({ letter, name }) =>
        SubscriptionRef.get(mailbox).pipe(
          Effect.map(Array.findFirst(({ id }) => id === letter)),
          Effect.flatMap(Effect.fromOption),
          Effect.flatMap(({ enclosures }) =>
            Effect.fromOption(Array.findFirst(enclosures, (each) => each.name === name)),
          ),
          Effect.map(({ content, type }) => ({ type, content: new Uint8Array(content) })),
          Effect.orDie,
        ),
    };
  }),
);

RpcServer.layer(Stage).pipe(
  Layer.provide(handlers),
  Layer.provide([Mailbox.layer, Beginning.layer]),
  Layer.provide([RpcServer.layerProtocolWorkerRunner, FetchHttpClient.layer, Visitor.layer, BrowserCrypto.layer]),
  Layer.provide(BrowserWorkerRunner.layer),
  Layer.launch,
  BrowserRuntime.runMain,
);
