/**
 * Files that come with messages, and others that staff send. They lie in the
 * directory of data under random names. What people call them is kept in the database only and never
 * becomes a path.
 */
import { inArray, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import {
  Array,
  ByteSize,
  Config,
  Context,
  DateTime,
  Duration,
  Effect,
  FileSystem,
  HashSet,
  Layer,
  Option,
  Path,
  pipe,
  Record,
  Stream,
  String,
} from "effect";
import { SecureRandom } from "effect/crypto";
import * as Mime from "effect/http/Mime";

import { Refused } from "#domain/Errors";
import { type FilePurpose, isAcceptedType, limitsOf } from "#domain/Files";
import type { Settings } from "#domain/Settings";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import type { Enclosure } from "./mail/Enclosures.ts";
import { office } from "./Operation.ts";

export class Storage extends Context.Service<
  Storage,
  {
    /** Writes what a stream brings under a name that is not in use, and answers how many bytes that were. */
    readonly write: <E, R>(name: string, content: Stream.Stream<Uint8Array, E, R>) => Effect.Effect<number, E, R>;
    readonly read: (name: string) => Stream.Stream<Uint8Array>;
    /** Removes a file if there is one. */
    readonly remove: (name: string) => Effect.Effect<void>;
    /** The names of the files that nobody has written to since then. */
    readonly untouchedSince: (then: DateTime.Utc) => Effect.Effect<ReadonlyArray<string>>;
  }
>()("wsctl/server/Attachments/Storage") {
  /** The files are in `attachments` within the directory `WSCTL_DATA_DIR`. Nobody else on the machine can read them. */
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = path.join(yield* Config.NonEmptyString("WSCTL_DATA_DIR"), "attachments");
      yield* files.makeDirectory(directory, { recursive: true, mode: 0o700 });
      const pathOf = (name: string) => path.join(directory, name);
      const isOlder = (then: DateTime.Utc) => (name: string) =>
        files.stat(pathOf(name)).pipe(
          Effect.map(({ mtime }) =>
            Option.exists(mtime, (touched) => DateTime.isLessThan(DateTime.fromDateUnsafe(touched), then)),
          ),
          // It can be removed while the list is read.
          Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(false)),
        );
      return Storage.of({
        write: (name, content) =>
          Effect.scoped(
            Effect.gen(function* () {
              const file = yield* Effect.orDie(files.open(pathOf(name), { flag: "wx", mode: 0o600 }));
              yield* Stream.runForEach(content, (bytes) => Effect.orDie(file.writeAll(bytes)));
              yield* Effect.orDie(file.sync);
              const { size } = yield* Effect.orDie(file.stat);
              return Number(size);
            }),
          ),
        read: (name) => Stream.orDie(files.stream(pathOf(name))),
        remove: (name) => Effect.orDie(files.remove(pathOf(name), { force: true })),
        untouchedSince: (then) =>
          files.readDirectory(directory).pipe(Effect.flatMap(Effect.filter(isOlder(then))), Effect.orDie),
      });
    }),
  );
}

/** A file that someone sends. */
export interface Upload<E = never, R = never> {
  readonly name: string;
  readonly content: Stream.Stream<Uint8Array, E, R>;
}

/** A file that lies in the directory, as the database refers to it. */
export type StoredFile = Pick<typeof tables.attachments.$inferSelect, "name" | "size" | "storedAs">;

const longestName = 200;

/**
 * What people get to see as the name of a file: the last part of a path on
 * any system, without characters that would make it look like another name.
 */
export const cleanName = (name: string): string =>
  pipe(
    name,
    String.replace(/^.*[/\\]/su, ""),
    String.replaceAll(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ""),
    String.normalize("NFC"),
    String.takeRight(longestName),
    String.toWellFormed,
    String.trim,
  );

/** Whether the operator accepts files with messages of the type that a name shows. */
export const isAccepted = (name: string, settings: Settings): boolean =>
  isAcceptedType(cleanName(name), limitsOf(settings).messages.types);

/** The size of the largest file that the operator accepts with a message. */
export const largest = (settings: Settings) => ByteSize.mebibytes(limitsOf(settings).messages.megabytes);

const refusal = (name: string) => new Refused({ rule: "attachment_refused", detail: name });

/**
 * Puts files into the directory and has an operation record them. They are
 * removed unless it succeeds. Once they are written, nothing but the
 * operation itself decides about that, not even a visitor who leaves.
 */
export const withFiles = Effect.fn("Attachments.withFiles")(function* <E, R, A, E2, R2>(
  uploads: ReadonlyArray<Upload<E, R>>,
  record: (files: ReadonlyArray<StoredFile>) => Effect.Effect<A, E2, R2>,
  purpose: FilePurpose = "messages",
) {
  const { settings } = yield* office;
  const { megabytes, most, types } = limitsOf(settings)[purpose];
  if (uploads.length > most) return yield* refuse("attachments_too_many");
  const storage = yield* Storage;
  const random = yield* SecureRandom.SecureRandom;
  const named = yield* Effect.forEach(uploads, ({ content, name }) =>
    Effect.map(random.uuidV4(), (storedAs) => ({ content, name: cleanName(name), storedAs })),
  );
  const store = Effect.forEach(named, ({ content, name, storedAs }) =>
    isAcceptedType(name, types)
      ? Effect.map(
          storage.write(
            storedAs,
            Stream.limitBytes<E | Refused, R>(content, ByteSize.mebibytes(megabytes), () => Stream.fail(refusal(name))),
          ),
          (size): StoredFile => ({ name, size, storedAs }),
        )
      : Effect.fail(refusal(name)),
  );
  return yield* Effect.uninterruptibleMask((restore) =>
    restore(store).pipe(
      Effect.flatMap(record),
      Effect.onError(() => Effect.forEach(named, ({ storedAs }) => storage.remove(storedAs), { discard: true })),
    ),
  );
});

/** Types that a program can be told without harm. Anything else is merely bytes. */
const harmless = [
  "application/gzip",
  "application/pdf",
  "application/zip",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
];

const mediaTypeOf = (name: string): string =>
  Mime.getType(name).pipe(
    Option.filter((type) => Array.contains(harmless, type)),
    Option.getOrElse(() => "application/octet-stream"),
  );

/** Has a browser save a file under its name, whatever it is, rather than show it (RFC 8187). */
export const dispositionOf = (name: string): string =>
  pipe(
    encodeURIComponent(name),
    String.replaceAll("'", "%27"),
    String.replaceAll("(", "%28"),
    String.replaceAll(")", "%29"),
    String.replaceAll("*", "%2A"),
    (escaped) => `attachment; filename*=UTF-8''${escaped}`,
  );

/** A file to be sent to someone who may have it. */
export const sending = ({ name, size, storedAs }: StoredFile) =>
  Effect.map(Storage, ({ read }) => ({
    name,
    size,
    mediaType: mediaTypeOf(name),
    disposition: dispositionOf(name),
    content: read(storedAs),
  }));

/** A file that goes along with a mail. */
export const enclosed = Effect.fn("Attachments.enclosed")(function* ({ name, storedAs }: StoredFile) {
  const { read } = yield* Storage;
  const parts = yield* Stream.runCollect(read(storedAs));
  return { name, type: mediaTypeOf(name), content: Buffer.concat(parts) } satisfies Enclosure;
});

/** Removes files that no record refers to, such as those of deleted accounts. One that was just written has no record yet. */
export const sweep = Effect.gen(function* () {
  const { read } = yield* Database;
  const storage = yield* Storage;
  const { settings } = yield* office;
  const then = DateTime.subtractDuration(yield* DateTime.now, Duration.days(1));
  const { attachments, downloads, pictures, projectFiles, templateFiles } = tables;
  yield* Effect.forEach(Array.chunksOf(yield* storage.untouchedSince(then), 1000), (names) =>
    Effect.gen(function* () {
      const rows = yield* unionAll(
        read.select({ storedAs: attachments.storedAs }).from(attachments).where(inArray(attachments.storedAs, names)),
        read
          .select({ storedAs: sql<string>`${downloads.storedAs}`.as("stored_as") })
          .from(downloads)
          .where(inArray(downloads.storedAs, names)),
        read.select({ storedAs: pictures.storedAs }).from(pictures).where(inArray(pictures.storedAs, names)),
        read
          .select({ storedAs: templateFiles.storedAs })
          .from(templateFiles)
          .where(inArray(templateFiles.storedAs, names)),
        read
          .select({ storedAs: projectFiles.storedAs })
          .from(projectFiles)
          .where(inArray(projectFiles.storedAs, names)),
      );
      const used = HashSet.fromIterable([
        ...Array.map(rows, (row) => row.storedAs),
        ...Array.flatMap(Record.values(settings.lookFiles), (file) => (file === null ? [] : [file.storedAs])),
      ]);
      yield* Effect.forEach(names, (name) => (HashSet.has(used, name) ? Effect.void : storage.remove(name)));
    }),
  );
}).pipe(Effect.withSpan("Attachments.sweep"));
