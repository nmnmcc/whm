/** The thread of the demo: a world, and a visitor who is signed in on both sides of it. */
import { BrowserCrypto, BrowserRuntime, BrowserWorkerRunner } from "@effect/platform-browser";
import { PgliteClient } from "@effect/sql-pglite";
import { Array, Context, DateTime, Effect, Layer, Ref, Schema, Semaphore, Stream, SubscriptionRef } from "effect";
import { Cookies, FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { RpcServer } from "effect/rpc";
import { SqlClient } from "effect/sql";

import * as CalendarDate from "#domain/CalendarDate";
import { Assets, fromBuild, Manifest } from "#server/http/Assets";
import { type Letter as Sent, Mailer } from "#server/mail/Mailer";

import * as Browser from "./Browser.ts";
import * as Press from "./Press.ts";
import { lena, staffEmail } from "./Sample.ts";
import { type Letter, Opening, Stage } from "./Stage.ts";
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

/** The database as it was put away. */
const stored = Layer.unwrap(
  Effect.gen(function* () {
    const { arrayBuffer } = yield* fetched("world.bin");
    const loadDataDir = new Blob([yield* Effect.orDie(arrayBuffer)], { type: "application/gzip" });
    return PgliteClient.layer({ loadDataDir });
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
    return Assets.of({ vite: null, tags: fromBuild(manifest, new URL("client/", files)) });
  }),
);

const printer = Layer.unwrap(Effect.map(Visitor, ({ files }) => Press.layer(files)));

const world = Layer.unwrap(Effect.map(Visitor, ({ url }) => World.layer(url))).pipe(
  Layer.provide([mailer, printer, assets]),
  Layer.provideMerge(awake),
  Layer.provideMerge(stored),
);

const today = DateTime.withCurrentZoneOffset(CalendarDate.today, 0);

const handlers = Stage.toLayer(
  Effect.gen(function* () {
    const { client } = yield* World.World;
    const { language, timeZone, url } = yield* Visitor;
    const mailbox = yield* Mailbox;
    const services = yield* Effect.context<Effect.Services<typeof Time.passDay>>();

    // An answer out of a service worker cannot set cookies, so that they are kept here.
    const jar = yield* Ref.make(Cookies.empty);
    const browser = yield* Effect.provideService(Browser.open(url.href, jar), HttpClient.HttpClient, client);
    const customer = yield* Ref.make(lena);
    // One at a time, or else who has just left would come back in.
    const door = yield* Semaphore.make(1);
    const signedIn = Effect.gen(function* () {
      yield* Browser.signIn(browser, "customer", yield* Ref.get(customer));
      yield* Browser.signIn(browser, "staff", staffEmail);
    }).pipe(Effect.orDie, (entering) => door.withPermit(entering));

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
      Answer: Effect.fnUntraced(function* ({ body, headers, method, url: address }) {
        const request = HttpClientRequest.empty.pipe(
          HttpClientRequest.setMethod(method),
          HttpClientRequest.setUrl(address),
          HttpClientRequest.setHeaders({ ...headers, "accept-language": language }),
          body.length === 0 ? (empty) => empty : HttpClientRequest.bodyUint8Array(body, headers["content-type"]),
        );
        const response = yield* asked.execute(request);
        return {
          status: response.status,
          headers: response.headers,
          body: new Uint8Array(yield* response.arrayBuffer),
        };
      }, Effect.orDie),
      Today: () => today,
      // Sessions end while nobody is there, so that the visitor signs in each day.
      PassDay: () =>
        Time.passDay.pipe(Effect.provideContext(services), Effect.andThen(signedIn), Effect.andThen(today)),
      // Who is a guest, or only invited so far, sees what everyone does who is not signed in.
      Welcome: ({ email }) =>
        Browser.signIn(browser, "customer", email).pipe(
          Effect.andThen(Ref.set(customer, email)),
          Effect.catch(() => browser.shared.entrance.signOut({ params: { realm: "customer" } })),
          Effect.ignore,
        ),
      Letters: () => Stream.map(SubscriptionRef.changes(mailbox), Array.map(shown)),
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
  Layer.provide(world),
  Layer.provide(Mailbox.layer),
  Layer.provide([RpcServer.layerProtocolWorkerRunner, FetchHttpClient.layer, Visitor.layer, BrowserCrypto.layer]),
  Layer.provide(BrowserWorkerRunner.layer),
  Layer.launch,
  BrowserRuntime.runMain,
);
