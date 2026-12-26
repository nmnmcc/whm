/**
 * The places where files can lie: the directory of data on the machine
 * itself, buckets of object stores, and servers that take files by SFTP. Each
 * place knows files by their names alone. Which file lies in which place is
 * for `Stores` to know.
 */
import { Array, Context, DateTime, Effect, FileSystem, Layer, Option, Path, Stream } from "effect";

import type { Bucket } from "#domain/Stores";

import { Http } from "../modules/Http.ts";
import { type ModuleError, refused } from "../modules/ModuleError.ts";
import * as Variables from "../Variables.ts";
import { bucketOf } from "./Bucket.ts";

/** A file as a place lists it. */
export interface Listed {
  readonly name: string;
  /** In bytes. */
  readonly size: number;
  readonly modified: DateTime.Utc;
}

export interface Place {
  /**
   * Writes what a stream brings under a name, in the place of what was there, and answers how many bytes that were. A
   * place where files are seen before they are whole calls this one by the name of the draft until then. If a connection
   * breaks off, that stays there, so whoever writes under ever new names uses one draft for all of them, and writes one
   * after the other.
   */
  readonly write: <E, R>(
    name: string,
    content: Stream.Stream<Uint8Array, E, R>,
    draft?: string,
  ) => Effect.Effect<number, E | ModuleError, R>;
  /** What a file holds. One that is not there is refused. */
  readonly read: (name: string) => Stream.Stream<Uint8Array, ModuleError>;
  /** Removes a file if there is one. */
  readonly remove: (name: string) => Effect.Effect<void, ModuleError>;
  /** Every file there is, in no order. */
  readonly list: Stream.Stream<Listed, ModuleError>;
}

/** Where files lie that do not lie elsewhere. */
export const directory = Effect.gen(function* () {
  const path = yield* Path.Path;
  return path.join(yield* Variables.dataDirectory.config, "attachments");
});

const missing = (name: string) => refused(`${name} is not there.`);

export class Storage extends Context.Service<
  Storage,
  {
    /** The directory `attachments` within `WSCTL_DATA_DIR`, which nobody else on the machine can read. */
    readonly disk: Place;
    readonly bucket: (bucket: Bucket) => Place;
  }
>()("wsctl/server/stores/Storage") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const place = yield* directory;
      yield* files.makeDirectory(place, { recursive: true, mode: 0o700 });
      const pathOf = (name: string) => path.join(place, name);
      const disk: Place = {
        write: (name, content) =>
          Effect.scoped(
            Effect.gen(function* () {
              const file = yield* Effect.orDie(files.open(pathOf(name), { flag: "w", mode: 0o600 }));
              yield* Stream.runForEach(content, (bytes) => Effect.orDie(file.writeAll(bytes)));
              yield* Effect.orDie(file.sync);
              const { size } = yield* Effect.orDie(file.stat);
              return Number(size);
            }),
          ),
        read: (name) =>
          files.stream(pathOf(name)).pipe(
            Stream.catchReason(
              "PlatformError",
              "NotFound",
              () => Stream.fromEffect(missing(name)),
              (_, error) => Stream.die(error),
            ),
          ),
        remove: (name) => Effect.orDie(files.remove(pathOf(name), { force: true })),
        list: files.readDirectory(place).pipe(
          Effect.flatMap(
            Effect.forEach((name) =>
              files.stat(pathOf(name)).pipe(
                Effect.map(({ mtime, size }): ReadonlyArray<Listed> => [
                  {
                    name,
                    size: Number(size),
                    modified: Option.match(mtime, {
                      onNone: () => DateTime.makeUnsafe(0),
                      onSome: DateTime.fromDateUnsafe,
                    }),
                  },
                ]),
                // It can be removed while the list is read.
                Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed([])),
              ),
            ),
          ),
          Effect.map(Array.flatten),
          Effect.orDie,
          Stream.fromEffect,
          Stream.flattenIterable,
        ),
      };
      const { verifying } = yield* Http;
      return Storage.of({ disk, bucket: yield* bucketOf(verifying) });
    }),
  );
}
