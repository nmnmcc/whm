/**
 * A whole wsctl without a machine of its own: the server that operators run,
 * with a database in WebAssembly, and other systems that are only played. It
 * answers requests that never cross a network.
 */
import * as Drizzle from "drizzle-orm/effect-pglite";
import {
  Array,
  ConfigProvider,
  Context,
  DateTime,
  Deferred,
  Effect,
  FileSystem,
  Layer,
  MutableHashMap,
  Option,
  type Scope,
  Sink,
  Stream,
} from "effect";
import { Digest, Kdf } from "effect/crypto";
import {
  HttpBody,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpEffect,
  HttpRouter,
  HttpServer,
  HttpServerRequest,
  HttpServerResponse,
} from "effect/http";
import { RateLimiter } from "effect/persistence";

import { Refused } from "#domain/Errors";
import * as Captcha from "#server/Captcha";
import { Changes } from "#server/database/Changes";
import { Database, Queries } from "#server/database/Database";
import { Dumper } from "#server/database/Dumper";
import { relations } from "#server/database/relations";
import { Footing } from "#server/Footing";
import * as Answers from "#server/http/Answers";
import { Backend } from "#server/http/Backend";
import { Http } from "#server/modules/Http";
import { refused, unreachable, unsupported } from "#server/modules/ModuleError";
import * as Program from "#server/Program";
import { Releases } from "#server/Releases";
import { Leaks } from "#server/security/Leaks";
import { OpenId } from "#server/security/OpenId";
import { Passwords } from "#server/security/Passwords";
import { Sftp } from "#server/stores/Sftp";
import { type Place, Storage } from "#server/stores/Storage";

import * as Counter from "./Counter.ts";
import * as Elsewhere from "./Elsewhere.ts";
import * as Internet from "./Internet.ts";

/** Nothing in the demo is secret, so this is not either. */
const secretKey = "VGhpcyBpcyBubyBzZWNyZXQgYXQgYWxsLCByZWFsbHk=";

const configuration = (url: URL) =>
  ConfigProvider.layer(ConfigProvider.fromEnv({ env: { WSCTL_URL: url.href, WSCTL_SECRET_KEY: secretKey } }));

const database = Database.layer.pipe(Layer.provide(Layer.effect(Queries, Drizzle.makeWithDefaults({ relations }))));

/** A browser has no Argon2id, and here is nothing to protect. */
const passwords = Passwords.layerOf(Kdf.pbkdf2({ hash: Digest.sha256, iterations: 1000 }));

/** For the same reason no puzzle takes any work. The story of the demo alone has more than a hundred sign-ins. */
const puzzles = Layer.succeed(Captcha.Effort, 0);

/** Whoever plays with the demo signs in as someone who was there before, so it has no list to show around. */
const leaks = Layer.succeed(
  Leaks,
  Leaks.of({ isKnown: () => Effect.succeed(false), isReported: () => Effect.succeed(false) }),
);

/** The demo speaks to no other service, so nobody signs in with one. */
const elsewhere = Effect.fail(new Refused({ rule: "elsewhere_failed" }));
const openId = Layer.succeed(
  OpenId,
  OpenId.of({ depart: () => elsewhere, redeem: () => elsewhere, check: () => elsewhere }),
);

/** Nor can it reach hCaptcha or Turnstile, if somebody chooses one. */
const offline = HttpClient.make((request) =>
  Effect.fail(
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request, description: "The demo has no network." }),
    }),
  ),
);
const http = Layer.succeed(Http, Http.of({ verifying: offline, pinned: () => offline, outward: offline }));

/** Nor any object store. */
const unreached = unreachable("Nothing outside of the demo can be reached.");

const nowhere: Place = {
  write: () => unreached,
  read: () => Stream.fromEffect(unreached),
  remove: () => unreached,
  list: Stream.fromEffect(unreached),
};

/** Keeps files on the machine for as long as the world is open. */
const storage = Layer.sync(Storage, () => {
  const all = MutableHashMap.empty<string, { readonly bytes: Uint8Array; readonly writtenAt: DateTime.Utc }>();
  return Storage.of({
    disk: {
      write: (name, content) =>
        Effect.gen(function* () {
          const bytes = yield* Stream.mkUint8Array(content);
          MutableHashMap.set(all, name, { bytes, writtenAt: yield* DateTime.now });
          return bytes.length;
        }),
      read: (name) =>
        Option.match(MutableHashMap.get(all, name), {
          onNone: () => Stream.fromEffect(refused(`${name} is not there.`)),
          onSome: ({ bytes }) => Stream.succeed(bytes),
        }),
      remove: (name) => Effect.sync(() => MutableHashMap.remove(all, name)),
      list: Stream.suspend(() =>
        Stream.fromIterable(
          Array.map(Array.fromIterable(all), ([name, { bytes, writtenAt }]) => ({
            name,
            size: bytes.length,
            modified: writtenAt,
          })),
        ),
      ),
    },
    bucket: () => nowhere,
  });
});

const without = unsupported("The demo makes no copies.");

/** The demo has neither a server to send copies to, nor a database that `pg_dump` could read, nor a disk or clocks. It asks nobody for releases. */
const copies = Layer.mergeAll(
  Layer.succeed(Sftp, Sftp.of({ place: () => nowhere, makeKey: () => unreached })),
  Layer.succeed(Dumper, Dumper.of({ dump: () => without, restore: () => without })),
  Releases.none,
  Footing.none,
);

export class World extends Context.Service<
  World,
  {
    /** Answers a request. The answer is there as a whole. */
    readonly answer: (
      request: HttpClientRequest.HttpClientRequest,
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse>;
    /** Asks the world without any browser around it. */
    readonly client: HttpClient.HttpClient;
  }
>()("wsctl/demo/World") {}

/** Waits for the rest of an answer that comes in pieces. */
const whole = Effect.fnUntraced(function* (response: HttpServerResponse.HttpServerResponse) {
  if (response.body._tag === "Empty" || response.body._tag === "Uint8Array") return response;
  const bytes = yield* Effect.orDie(HttpServerResponse.toClientResponse(response).arrayBuffer);
  return HttpServerResponse.setBody(response, HttpBody.uint8Array(new Uint8Array(bytes), response.body.contentType));
});

/** Writes a form with files as it would cross a network. */
const packed = (request: HttpClientRequest.HttpClientRequest) =>
  Effect.gen(function* () {
    if (request.body._tag !== "FormData") return request;
    const form = new Response(request.body.formData);
    const bytes = yield* Effect.promise(() => form.arrayBuffer());
    return HttpClientRequest.bodyUint8Array(request, new Uint8Array(bytes), form.headers.get("content-type") ?? "");
  });

/** What comes with each request. */
type Requested = HttpServerRequest.HttpServerRequest | Scope.Scope;

const routes = HttpRouter.toHttpEffect(Answers.below(Layer.merge(Answers.layer, Counter.layer)));

const world = Effect.gen(function* () {
  const services = yield* Effect.context<Exclude<Effect.Services<Effect.Success<typeof routes>>, Requested>>();
  const handler = yield* routes;
  const answer = Effect.fn("World.answer")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answered = yield* Deferred.make<HttpServerResponse.HttpServerResponse>();
    yield* HttpEffect.toHandled(handler, (_, response) =>
      Effect.flatMap(whole(response), (made) => Deferred.succeed(answered, made)),
    ).pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromClientRequest(request)),
      Effect.provideContext(services),
    );
    return yield* Deferred.await(answered);
  });
  return World.of({
    answer,
    client: HttpClient.make((request) =>
      packed(request).pipe(
        Effect.flatMap(answer),
        Effect.map((response) => HttpServerResponse.toClientResponse(response, { request })),
      ),
    ),
  });
});

/** The files that people send lie here until their request is answered. */
const uploads = Layer.sync(FileSystem.FileSystem, () => {
  const all = MutableHashMap.empty<string, ReadonlyArray<Uint8Array<ArrayBuffer>>>();
  const partsOf = (path: string) =>
    Option.getOrElse(MutableHashMap.get(all, path), Array.empty<Uint8Array<ArrayBuffer>>);
  return FileSystem.makeNoop({
    makeTempDirectoryScoped: () => Effect.succeed("/uploads"),
    sink: (path) =>
      Sink.map(
        Sink.collect<Uint8Array>(),
        (parts) =>
          void MutableHashMap.set(
            all,
            path,
            Array.map(parts, (part) => new Uint8Array(part)),
          ),
      ),
    stream: (path) => Stream.fromIterable(partsOf(path)),
    readFile: (path) =>
      Effect.map(
        Effect.promise(() => new Blob([...partsOf(path)]).arrayBuffer()),
        (content) => new Uint8Array(content),
      ),
  });
});

/** Opens a world that browsers find at an address. Its mailer, its printer and the scripts of its pages depend on where it is. */
export const layer = (url: URL) =>
  Layer.effect(World, world).pipe(
    Layer.provideMerge(Program.background),
    Layer.provide([Backend.layer, Changes.layer]),
    Layer.provideMerge(Program.mails),
    Layer.provideMerge(Layer.merge(Elsewhere.layer, Internet.layer(Effect.succeed(Internet.sample)))),
    Layer.provideMerge(Program.core),
    Layer.provideMerge(Elsewhere.plugins),
    Layer.provideMerge(
      Layer.mergeAll(passwords, puzzles, leaks, openId, http, storage, copies, database, RateLimiter.layerStoreMemory),
    ),
    Layer.provide(uploads),
    Layer.provide(HttpServer.layerServices),
    Layer.provide(configuration(url)),
  );
