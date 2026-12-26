/** How files get from a request to where they are kept, and how they are sent. */
import { Array, ByteSize, Context, DateTime, Effect, FileSystem, Layer, Stream, String } from "effect";
import { Etag, HttpServerRequest, HttpServerResponse, Multipart } from "effect/http";
import type { RateLimiter } from "effect/persistence";

import { FilesFor, UploadLimit } from "#domain/api/Files";
import { limitsOf } from "#domain/Files";

import { Actor } from "../Actor.ts";
import { type sending, type StoredFile, type Upload, withFiles } from "../Attachments.ts";
import type { Database } from "../database/Database.ts";
import * as Limits from "../Limits.ts";
import { office } from "../Operation.ts";
import type * as Pictures from "../Pictures.ts";
import type * as Portraits from "../Portraits.ts";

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

/** Nothing that somebody sent does anything when a browser shows it. */
const harmless = { "content-security-policy": "default-src 'none'; sandbox", "x-content-type-options": "nosniff" };

/** Sends a file such that no browser shows it, or takes it for something else. */
export const download = ({ content, disposition, mediaType, size }: Effect.Success<ReturnType<typeof sending>>) =>
  HttpServerResponse.stream(content, {
    contentType: mediaType,
    contentLength: size,
    headers: {
      "cache-control": "private, no-store",
      "content-disposition": disposition,
      ...harmless,
    },
  });

/** Shows the picture that stands for somebody. The same address always has the same one, and only the browser keeps it. */
export const portrait = ({ content, size, type }: Effect.Success<ReturnType<typeof Portraits.sending>>) =>
  HttpServerResponse.stream(content, {
    contentType: type,
    contentLength: size,
    headers: { ...harmless, "cache-control": "private, max-age=31536000, immutable" },
  });

/**
 * Shows a picture that texts show. Another one can take its place at the same address, so whoever has it asks each time
 * whether it is still the same, and does not load it again if it is.
 */
export const picture = Effect.fnUntraced(function* ({
  content,
  since,
  size,
  type,
}: Effect.Success<ReturnType<typeof Pictures.sending>>) {
  const { headers } = yield* HttpServerRequest.HttpServerRequest;
  const etag = Etag.toString({ _tag: "Strong", value: `${DateTime.toEpochMillis(since)}` });
  const shared = { ...harmless, "cache-control": "public, no-cache", etag };
  return String.includes(etag)(headers["if-none-match"] ?? "")
    ? HttpServerResponse.empty({ status: 304, headers: shared })
    : HttpServerResponse.stream(content, { contentType: type, contentLength: size, headers: shared });
});
