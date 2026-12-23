/**
 * Files on servers that take them by SFTP, through ssh2, which speaks it in
 * JavaScript alone. Each call opens its own connection, as copies are rare
 * and a connection that waits would only break off in between.
 */
import { NodeStream } from "@effect/platform-node";
import { Array, DateTime, Deferred, Effect, Layer, Predicate, Redacted, Result, Schema, Stream, String } from "effect";
import { Base64, Hex } from "effect/encoding";
// A module of CommonJS, whose `utils` Node does not see among its names.
import ssh2, { type FileEntryWithStats, type SFTPWrapper } from "ssh2";

import type { SftpTarget } from "#domain/Backups";

import { ModuleError, refused, unreachable } from "../modules/ModuleError.ts";
import { Sftp } from "./Sftp.ts";
import type { Listed, Place } from "./Storage.ts";

/** In bytes. SFTP servers take at least as much in one request. */
const pieceSize = 32 * 1024;

const noSuchFile = 2;

/** How the server says no: an answer of SFTP has a number, and nobody was let in after the last way of signing in. */
const isRefusal = Schema.is(
  Schema.Union([
    Schema.Struct({ code: Schema.Finite }),
    Schema.Struct({ level: Schema.Literal("client-authentication") }),
  ]),
);

/** What went wrong, in the words of ssh2 or of the server, which hold no secret. */
const failureOf = (error: unknown): ModuleError =>
  new ModuleError({
    // Whatever else goes wrong, the server has not answered, such as when the connection breaks off.
    reason: isRefusal(error) ? "Refused" : "Unreachable",
    detail: error instanceof Error ? error.message : "The connection failed.",
  });

/** Such as `ssh-keygen -l` shows it, from the digest of the key in hexadecimal, which ssh2 makes. */
export const fingerprintOf = (digest: string): string =>
  `SHA256:${Base64.encodeUnpadded(Result.getOrElse(Hex.decode(digest), () => new Uint8Array()))}`;

/** Every request is small, so a server that takes longer to answer one will not do it any more. */
const patience = "2 minutes";

/** Hands over what ssh2 answers, or how it has failed. */
type Answer<A> = (error: Error | null | undefined, value: A) => void;

/** A connection on which every request is answered, if only with how the connection has ended. */
const connected = Effect.fnUntraced(function* (server: SftpTarget, privateKey: Redacted.Redacted) {
  const ended = yield* Deferred.make<never, ModuleError>();
  const client = yield* Effect.acquireRelease(
    Effect.sync(() => new ssh2.Client()),
    (open) => Effect.sync(() => open.end()),
  );
  let presented = "";
  client.on("error", (error) =>
    Deferred.doneUnsafe(
      ended,
      presented !== "" && presented !== server.hostKey
        ? refused(`The server presents the key ${presented}, which is not the one that was given.`)
        : Effect.fail(failureOf(error)),
    ),
  );
  client.on("close", () => Deferred.doneUnsafe(ended, unreachable("The connection has ended.")));
  const ask = <A>(call: (done: Answer<A>) => void) =>
    Effect.raceFirst(
      Deferred.await(ended),
      Effect.callback<A, ModuleError>((resume) => {
        call((error, value) =>
          resume(Predicate.isNullish(error) ? Effect.succeed(value) : Effect.fail(failureOf(error))),
        );
      }),
    ).pipe(
      Effect.timeoutOrElse({
        duration: patience,
        orElse: () => unreachable(`The server did not answer for ${patience}.`),
      }),
    );
  yield* ask<undefined>((done) => {
    client.once("ready", () => done(null, undefined));
    client.connect({
      host: server.host,
      port: server.port,
      username: server.user,
      privateKey: Redacted.value(privateKey),
      hostHash: "sha256",
      hostVerifier: (digest: string) => {
        presented = fingerprintOf(digest);
        return presented === server.hostKey;
      },
      readyTimeout: 30_000,
    });
  });
  // Each request waits for the answer to the one before it. TCP would keep the end of a request until then as well.
  client.setNoDelay(true);
  return { ask, ended, sftp: yield* ask<SFTPWrapper>((done) => client.sftp(done)) };
});
type Session = Effect.Success<ReturnType<typeof connected>>;

const isMissing = Schema.is(Schema.Struct({ code: Schema.Literal(noSuchFile) }));

/** Removes a file if there is one. */
const removed = ({ ask, sftp }: Session, path: string) =>
  ask<undefined>((done) => sftp.unlink(path, (error) => done(isMissing(error) ? null : error, undefined)));

const placeOf = (server: SftpTarget, privateKey: Redacted.Redacted): Place => {
  const pathOf = (name: string) =>
    server.directory === "" ? name : `${String.replace(/\/+$/u, "")(server.directory)}/${name}`;
  const session = connected(server, privateKey);
  return {
    write: (name, content, draft = `${name}.part`) =>
      Effect.scoped(
        Effect.gen(function* () {
          const opened = yield* session;
          const { ask, sftp } = opened;
          const path = pathOf(name);
          const unfinished = pathOf(draft);
          // What broke off before makes room first. What breaks off now goes with the scope. What is whole has its own
          // name by then.
          yield* Effect.acquireRelease(removed(opened, unfinished), () => Effect.ignore(removed(opened, unfinished)));
          const size = yield* Effect.acquireUseRelease(
            ask<Buffer>((done) => sftp.open(unfinished, "wx", { mode: 0o600 }, done)),
            (handle) =>
              Stream.runFoldEffect(
                content,
                () => 0,
                (at, bytes) =>
                  Effect.as(
                    Effect.forEach(
                      Array.range(0, Math.ceil(bytes.length / pieceSize) - 1),
                      (index) => {
                        const piece = Buffer.from(bytes.subarray(index * pieceSize, (index + 1) * pieceSize));
                        return ask<undefined>((done) =>
                          sftp.write(handle, piece, 0, piece.length, at + index * pieceSize, (error) =>
                            done(error, undefined),
                          ),
                        );
                      },
                      { discard: true },
                    ),
                    at + bytes.length,
                  ),
              ),
            (handle) => ask<undefined>((done) => sftp.close(handle, (error) => done(error, undefined))),
          );
          yield* removed(opened, path);
          yield* ask<undefined>((done) => sftp.rename(unfinished, path, (error) => done(error, undefined)));
          return size;
        }),
      ),
    read: (name) =>
      Stream.unwrap(
        Effect.map(session, ({ ended, sftp }) =>
          NodeStream.fromReadable<Uint8Array, ModuleError>({
            evaluate: () => sftp.createReadStream(pathOf(name)),
            onError: failureOf,
          }).pipe(Stream.interruptWhen(Deferred.await(ended))),
        ),
      ),
    remove: (name) => Effect.scoped(Effect.flatMap(session, (opened) => removed(opened, pathOf(name)))),
    list: Stream.unwrap(
      Effect.map(session, ({ ask, sftp }) =>
        Stream.fromEffect(
          ask<ReadonlyArray<FileEntryWithStats>>((done) =>
            sftp.readdir(server.directory === "" ? "." : server.directory, done),
          ),
        ).pipe(
          Stream.flattenIterable,
          Stream.filter(({ attrs }) => attrs.isFile()),
          Stream.map(({ attrs, filename }): Listed => ({
            name: filename,
            size: attrs.size,
            modified: DateTime.makeUnsafe(attrs.mtime * 1000),
          })),
        ),
      ),
    ),
  };
};

export const layer = Layer.succeed(
  Sftp,
  Sftp.of({
    place: placeOf,
    makeKey: (comment) =>
      Effect.sync(() => {
        const made = ssh2.utils.generateKeyPairSync("ed25519", { comment });
        return { privateKey: Redacted.make(made.private), publicKey: made.public };
      }),
  }),
);
