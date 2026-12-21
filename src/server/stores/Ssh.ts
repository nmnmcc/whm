/**
 * Files on servers that take them by SFTP, through ssh2, which speaks it in
 * JavaScript alone. Each call opens its own connection, as copies are rare
 * and a connection that waits would only break off in between.
 */
import { NodeStream } from "@effect/platform-node";
import { Array, DateTime, Effect, Layer, Option, Predicate, Redacted, Result, Schema, Stream, String } from "effect";
import { Base64, Hex } from "effect/encoding";
// A module of CommonJS, whose `utils` Node does not see among its names.
import ssh2, { type Client, type FileEntryWithStats, type SFTPWrapper } from "ssh2";

import type { SftpTarget } from "#domain/Backups";

import { ModuleError, refused } from "../modules/ModuleError.ts";
import { Sftp } from "./Sftp.ts";
import type { Listed, Place } from "./Storage.ts";

/** In bytes. SFTP servers take at least as much in one request. */
const pieceSize = 32 * 1024;

const noSuchFile = 2;

const Failure = Schema.Struct({ code: Schema.optionalKey(Schema.Union([Schema.Finite, Schema.String])) });

/** What went wrong, in the words of ssh2 or of the server, which hold no secret. */
const failureOf = (error: unknown): ModuleError => {
  const message = error instanceof Error ? error.message : "The connection failed.";
  const code = Option.getOrUndefined(
    Option.flatMapNullishOr(Schema.decodeUnknownOption(Failure)(error), (failure) => failure.code),
  );
  // Errors of the network have names such as `ECONNREFUSED`, and those of SFTP have numbers.
  return new ModuleError({
    reason: Predicate.isString(code) || /timed out/iu.test(message) ? "Unreachable" : "Refused",
    detail: message,
  });
};

/** Such as `ssh-keygen -l` shows it, from the digest of the key in hexadecimal, which ssh2 makes. */
export const fingerprintOf = (digest: string): string =>
  `SHA256:${Base64.encodeUnpadded(Result.getOrElse(Hex.decode(digest), () => new Uint8Array()))}`;

const connected = (server: SftpTarget, privateKey: Redacted.Redacted) =>
  Effect.acquireRelease(
    Effect.callback<{ readonly client: Client; readonly sftp: SFTPWrapper }, ModuleError>((resume) => {
      const client = new ssh2.Client();
      let presented = "";
      client.once("ready", () =>
        client.sftp((error, sftp) =>
          resume(error === undefined ? Effect.succeed({ client, sftp }) : Effect.fail(failureOf(error))),
        ),
      );
      client.once("error", (error) =>
        resume(
          presented !== "" && presented !== server.hostKey
            ? refused(`The server presents the key ${presented}, which is not the one that was given.`)
            : Effect.fail(failureOf(error)),
        ),
      );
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
      return Effect.sync(() => client.end());
    }),
    ({ client }) => Effect.sync(() => client.end()),
  );

/** Calls a function of SFTP that tells by a callback whether it worked. */
const called = <A>(call: (done: (error: Error | undefined | null, value: A) => void) => void) =>
  Effect.callback<A, ModuleError>((resume) => {
    call((error, value) => resume(Predicate.isNullish(error) ? Effect.succeed(value) : Effect.fail(failureOf(error))));
  });

const isMissing = Schema.is(Schema.Struct({ code: Schema.Literal(noSuchFile) }));

const placeOf = (server: SftpTarget, privateKey: Redacted.Redacted): Place => {
  const pathOf = (name: string) =>
    server.directory === "" ? name : `${String.replace(/\/+$/u, "")(server.directory)}/${name}`;
  const session = connected(server, privateKey);
  return {
    write: (name, content) =>
      Effect.scoped(
        Effect.gen(function* () {
          const { sftp } = yield* session;
          const path = pathOf(name);
          // Another name until the file is whole, so that nobody takes half of it for all.
          const partial = `${path}.part`;
          const handle = yield* called<Buffer>((done) => sftp.open(partial, "w", { mode: 0o600 }, done));
          const size = yield* Stream.runFoldEffect(
            content,
            () => 0,
            (at, bytes) =>
              Effect.as(
                Effect.forEach(
                  Array.range(0, Math.ceil(bytes.length / pieceSize) - 1),
                  (index) => {
                    const piece = Buffer.from(bytes.subarray(index * pieceSize, (index + 1) * pieceSize));
                    return called<undefined>((done) =>
                      sftp.write(handle, piece, 0, piece.length, at + index * pieceSize, (error) =>
                        done(error, undefined),
                      ),
                    );
                  },
                  { discard: true },
                ),
                at + bytes.length,
              ),
          );
          yield* called<undefined>((done) => sftp.close(handle, (error) => done(error, undefined)));
          yield* Effect.ignore(called<undefined>((done) => sftp.unlink(path, (error) => done(error, undefined))));
          yield* called<undefined>((done) => sftp.rename(partial, path, (error) => done(error, undefined)));
          return size;
        }),
      ),
    read: (name) =>
      Stream.unwrap(
        Effect.map(session, ({ sftp }) =>
          NodeStream.fromReadable<Uint8Array, ModuleError>({
            evaluate: () => sftp.createReadStream(pathOf(name)),
            onError: failureOf,
          }),
        ),
      ),
    remove: (name) =>
      Effect.scoped(
        Effect.flatMap(session, ({ sftp }) =>
          Effect.callback<void, ModuleError>((resume) =>
            sftp.unlink(pathOf(name), (error) =>
              resume(Predicate.isNullish(error) || isMissing(error) ? Effect.void : Effect.fail(failureOf(error))),
            ),
          ),
        ),
      ),
    list: Stream.unwrap(
      Effect.map(session, ({ sftp }) =>
        Stream.fromEffect(
          called<ReadonlyArray<FileEntryWithStats>>((done) =>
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
