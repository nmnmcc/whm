/** How files get from a request to where they are kept, and how they are sent. */
import { Array, ByteSize, Context, Effect, FileSystem, Layer, Stream } from "effect";
import { HttpServerResponse, Multipart } from "effect/http";
import type { RateLimiter } from "effect/persistence";

import { FilesFor, UploadLimit } from "#domain/api/Files";
import { limitsOf } from "#domain/Files";

import { Actor } from "../Actor.ts";
import { type sending, type StoredFile, type Upload, withFiles } from "../Attachments.ts";
import type { Database } from "../database/Database.ts";
import * as Limits from "../Limits.ts";
import { office } from "../Operation.ts";
import type * as Pictures from "../Pictures.ts";

/** Forms with files are on the disk before anybody looks at what is in them. */
const forms: Limits.Limit = { limit: 60, window: "1 hour" };

const countForm = (actor: Actor["Service"]) =>
  actor._tag === "Guest"
    ? Limits.allow(["form", Limits.visitorOf(actor.ip)], forms)
    : actor._tag === "User"
      ? Limits.allow(["form", actor.id], forms)
      : Effect.void;

/**
 * A little more than is accepted can be sent, so that people are told which
 * of their files is too large, or that there are too many. Whoever sends more
 * than that is cut off.
 */
export const layer = Layer.effect(
  UploadLimit,
  Effect.map(
    Effect.context<Database | RateLimiter.RateLimiter>(),
    (services) =>
      (httpEffect, { endpoint }) =>
        Effect.gen(function* () {
          yield* Effect.provideContext(countForm(yield* Actor), services);
          const { settings } = yield* Effect.provideContext(office, services);
          const { megabytes, most } = limitsOf(settings)[Context.get(endpoint.annotations, FilesFor)];
          const limits = Multipart.limitsServices({
            maxParts: 2 * most,
            maxFieldSize: "1 MiB",
            maxTotalSize: ByteSize.mebibytes((most + 1) * megabytes),
          });
          return yield* Effect.provideContext(httpEffect, limits);
        }),
  ),
);

/** What lies in a temporary directory until the request is answered. */
interface Sent {
  readonly files?: ReadonlyArray<Multipart.PersistedFile>;
}

interface Form<I> extends Sent {
  readonly input: I;
}

export const uploadsOf = ({ files = [] }: Sent) =>
  Effect.map(FileSystem.FileSystem, ({ stream }) =>
    Array.map(files, ({ name, path }): Upload => ({ name, content: Stream.orDie(stream(path)) })),
  );

/** Keeps the files of a form if what its input is for succeeds. */
export const keeping = <I, A, E, R>(
  form: Form<I>,
  record: (input: I, files: ReadonlyArray<StoredFile>) => Effect.Effect<A, E, R>,
  kind: Parameters<typeof withFiles>[2],
) => Effect.flatMap(uploadsOf(form), (uploads) => withFiles(uploads, (files) => record(form.input, files), kind));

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

/** Shows a picture. The same address always has the same one. Only the browser keeps one that not everybody may see. */
export const picture = (
  { content, size, type }: Effect.Success<ReturnType<typeof Pictures.sending>>,
  isPublic: boolean,
) =>
  HttpServerResponse.stream(content, {
    contentType: type,
    contentLength: size,
    headers: {
      "cache-control": `${isPublic ? "public" : "private"}, max-age=31536000, immutable`,
      "content-security-policy": "default-src 'none'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
