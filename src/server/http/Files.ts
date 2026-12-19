/** How files get from a request to where they are kept, and how they are sent. */
import { Array, ByteSize, Effect, FileSystem, Layer, Stream } from "effect";
import { HttpServerResponse, Multipart } from "effect/http";

import { UploadLimit } from "#domain/api/Files";
import { maxAttachments } from "#domain/Support";

import { type sending, type StoredFile, type Upload, withFiles } from "../Attachments.ts";
import type { Database } from "../database/Database.ts";
import { office } from "../Operation.ts";

/**
 * A little more than is accepted can be sent, so that people are told which
 * of their files is too large, or that there are too many. Whoever sends more
 * than that is cut off.
 */
export const layer = Layer.effect(
  UploadLimit,
  Effect.map(
    Effect.context<Database>(),
    (services) => (httpEffect) =>
      Effect.gen(function* () {
        const { settings } = yield* Effect.provideContext(office, services);
        const limits = Multipart.limitsServices({
          maxParts: 2 * maxAttachments,
          maxFieldSize: "1 MiB",
          maxTotalSize: ByteSize.mebibytes((maxAttachments + 1) * settings.attachmentMegabytes),
        });
        return yield* Effect.provideContext(httpEffect, limits);
      }),
  ),
);

interface Form<I> {
  readonly input: I;
  /** They lie in a temporary directory until the request is answered. */
  readonly files?: ReadonlyArray<Multipart.PersistedFile>;
}

export const uploadsOf = ({ files = [] }: Form<unknown>) =>
  Effect.map(FileSystem.FileSystem, ({ stream }) =>
    Array.map(files, ({ name, path }): Upload => ({ name, content: Stream.orDie(stream(path)) })),
  );

/** Keeps the files of a form if what its input is for succeeds. */
export const keeping = <I, A, E, R>(
  form: Form<I>,
  record: (input: I, files: ReadonlyArray<StoredFile>) => Effect.Effect<A, E, R>,
) => Effect.flatMap(uploadsOf(form), (uploads) => withFiles(uploads, (files) => record(form.input, files)));

/** Sends a file such that no browser shows it, or takes it for something else. */
export const download = ({ content, disposition, mediaType, size }: Effect.Success<ReturnType<typeof sending>>) =>
  HttpServerResponse.stream(content, {
    contentType: mediaType,
    contentLength: size,
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": disposition,
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
