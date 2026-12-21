/**
 * Objects in a bucket of a service that speaks the API of Amazon S3: what AWS
 * documents for PutObject, GetObject, DeleteObject, ListObjectsV2 and uploads
 * in several parts, and nothing else, so that other services understand it too.
 */
import { Array, DateTime, Effect, Option, pipe, Ref, Result, Schema, Stream, String } from "effect";
import { Digest, type Mac } from "effect/crypto";
import type { Xml } from "effect/encoding";
import { type HttpClient, HttpClientRequest } from "effect/http";

import type { Bucket } from "#domain/Stores";

import { contentOf, element, elementsAt, elementsIn, write } from "../modules/Elements.ts";
import { type Answer, exchange, isSuccess, opened } from "../modules/Http.ts";
import { refused, unreachable } from "../modules/ModuleError.ts";
import { emptyPayload, encoded, queryOf, sign } from "./Signature.ts";
import type { Listed, Place } from "./Storage.ts";

/** S3 wants at least 5 MiB in each part but the last. More would only take more memory. */
export const partSize = 8 * 1024 * 1024;

type Method = "DELETE" | "GET" | "POST" | "PUT";
type Query = ReadonlyArray<readonly [string, string]>;

const Failure = Schema.Struct({ Code: Schema.String, Message: Schema.optionalKey(Schema.String) });

/** Says what the service said, in its own words, which hold no secret. */
const failed = ({ status, text }: Answer) =>
  elementsAt(["Error"], text).pipe(
    Effect.map(Array.head),
    Effect.flatMap(Effect.fromOption),
    Effect.flatMap((error) => Schema.decodeUnknownEffect(Failure)(contentOf(error))),
    Effect.map(({ Code, Message }) => (Message === undefined ? Code : `${Code}: ${Message}`)),
    Effect.orElseSucceed(() => `The store answered with status ${status}.`),
    Effect.flatMap((detail) => (status >= 500 || status === 429 ? unreachable(detail) : refused(detail))),
  );

const senseless = () => unreachable("The answer of the store makes no sense.");

/** The root of an answer in XML. */
const rootOf = (name: string, { text }: Answer) =>
  Effect.flatMap(elementsAt([name], text), (found) => Effect.fromOption(Array.head(found)));

const Started = Schema.Struct({ UploadId: Schema.String });

const Page = Schema.Struct({
  IsTruncated: Schema.Literals(["true", "false"]),
  NextContinuationToken: Schema.optionalKey(Schema.String),
});

const Entry = Schema.Struct({
  Key: Schema.String,
  LastModified: Schema.DateTimeUtcFromString,
  Size: Schema.FiniteFromString,
});

const sizeOf = (pieces: ReadonlyArray<Uint8Array>) => Array.reduce(pieces, 0, (size, { length }) => size + length);

const joined = (pieces: ReadonlyArray<Uint8Array>) => {
  const whole = new Uint8Array(sizeOf(pieces));
  Array.reduce(pieces, 0, (at, piece) => {
    whole.set(piece, at);
    return at + piece.length;
  });
  return whole;
};

/** The parts of an object as they are written: each as large as a part may be, but the last. */
const partsOf = <E, R>(content: Stream.Stream<Uint8Array, E, R>) =>
  Stream.mapAccum(
    content,
    (): ReadonlyArray<Uint8Array> => [],
    (held, piece): readonly [ReadonlyArray<Uint8Array>, ReadonlyArray<Uint8Array>] => {
      const all = [...held, piece];
      return sizeOf(all) >= partSize ? [[], [joined(all)]] : [all, []];
    },
    { onHalt: (held) => (Array.isReadonlyArrayNonEmpty(held) ? [joined(held)] : []) },
  );

/** How far an object has been written. A part waits until the next one is there, as the last one may be the only one. */
interface Writing {
  readonly held: Option.Option<Uint8Array>;
  readonly sent: ReadonlyArray<Xml.Element>;
  readonly size: number;
}

const utf8 = (text: string) => new TextEncoder().encode(text);

/** Opens buckets through a client of HTTP. */
export const bucketOf = Effect.fnUntraced(function* (client: HttpClient.HttpClient) {
  const crypto = yield* Effect.context<Digest.Digest | Mac.Mac>();

  return (bucket: Bucket): Place => {
    const { endpoint } = bucket;
    const base = String.replace(/\/+$/u, "")(endpoint.pathname);
    const host = bucket.pathStyle ? endpoint.host : `${bucket.bucket}.${endpoint.host}`;
    const root = bucket.pathStyle ? `${base}/${encoded(bucket.bucket)}` : base;
    const prefix = bucket.prefix === "" ? "" : `${String.replace(/\/+$/u, "")(bucket.prefix)}/`;
    const pathOf = (name: string) =>
      `${root}/${pipe(`${prefix}${name}`, String.split("/"), Array.map(encoded), Array.join("/"))}`;

    const requestOf = (method: Method, path: string, query: Query, body?: Uint8Array) =>
      Effect.gen(function* () {
        const digest = yield* Digest.Digest;
        const payload = body === undefined ? emptyPayload : yield* digest.digestHex(Digest.sha256, body);
        const headers = yield* sign(bucket, bucket.region, yield* DateTime.now, {
          method,
          host,
          path,
          query,
          headers: {},
          payload,
        });
        const search = Array.isReadonlyArrayNonEmpty(query) ? `?${queryOf(query)}` : "";
        const request = HttpClientRequest.setHeaders(
          HttpClientRequest.make(method)(`${endpoint.protocol}//${host}${path}${search}`),
          headers,
        );
        return body === undefined
          ? request
          : HttpClientRequest.bodyUint8Array(request, body, "application/octet-stream");
      }).pipe(Effect.provideContext(crypto));

    /** Asks for something whose answer is short. */
    const ask = (method: Method, path: string, query: Query, body?: Uint8Array) =>
      requestOf(method, path, query, body).pipe(
        Effect.flatMap((request) => exchange(client, request)),
        Effect.filterOrElse(isSuccess, failed),
      );

    const begin = (path: string) =>
      Effect.flatMap(ask("POST", path, [["uploads", ""]]), (answer) =>
        rootOf("InitiateMultipartUploadResult", answer).pipe(
          Effect.flatMap((started) => Schema.decodeUnknownEffect(Started)(contentOf(started))),
          Effect.map(({ UploadId }) => UploadId),
          Effect.catch(senseless),
        ),
      );

    const send = (path: string, uploadId: string, number: number, bytes: Uint8Array) =>
      ask(
        "PUT",
        path,
        [
          ["partNumber", `${number}`],
          ["uploadId", uploadId],
        ],
        bytes,
      ).pipe(
        Effect.flatMap(({ headers }) =>
          Option.match(Option.fromNullishOr(headers["etag"]), {
            onNone: senseless,
            onSome: (tag) => Effect.succeed(element("Part", element("PartNumber", `${number}`), element("ETag", tag))),
          }),
        ),
      );

    const complete = (path: string, uploadId: string, sent: ReadonlyArray<Xml.Element>) =>
      // A document of its own making is always well-formed.
      Effect.orDie(write(element("CompleteMultipartUpload", ...sent))).pipe(
        Effect.flatMap((document) => ask("POST", path, [["uploadId", uploadId]], utf8(document))),
        // The service may fail after it has begun to answer, and then says so in an answer of success.
        Effect.flatMap((finished) =>
          Effect.matchEffect(rootOf("Error", finished), {
            onSuccess: () => failed(finished),
            onFailure: () => Effect.void,
          }),
        ),
      );

    const put: Place["write"] = (name, content) =>
      Effect.gen(function* () {
        const path = pathOf(name);
        const upload = yield* Ref.make(Option.none<string>());
        const begun = Effect.flatMap(
          Ref.get(upload),
          Option.match({
            onSome: Effect.succeed,
            onNone: () => Effect.tap(begin(path), (uploadId) => Ref.set(upload, Option.some(uploadId))),
          }),
        );
        const flushed = ({ held, sent }: Writing) =>
          Option.match(held, {
            onNone: () => Effect.succeed(sent),
            onSome: (bytes) =>
              begun.pipe(
                Effect.flatMap((uploadId) => send(path, uploadId, sent.length + 1, bytes)),
                Effect.map((part) => [...sent, part]),
              ),
          });
        const writing = Effect.gen(function* () {
          const last = yield* Stream.runFoldEffect(
            partsOf(content),
            (): Writing => ({ held: Option.none(), sent: [], size: 0 }),
            (before, bytes) =>
              Effect.map(flushed(before), (sent) => ({
                held: Option.some(bytes),
                sent,
                size: before.size + bytes.length,
              })),
          );
          const uploadId = yield* Ref.get(upload);
          if (Option.isNone(uploadId)) {
            yield* ask(
              "PUT",
              path,
              [],
              Option.getOrElse(last.held, () => new Uint8Array()),
            );
          } else {
            yield* complete(path, uploadId.value, yield* flushed(last));
          }
          return last.size;
        });
        return yield* writing.pipe(
          Effect.onError(() =>
            Effect.flatMap(Ref.get(upload), (uploadId) =>
              Option.match(uploadId, {
                onNone: () => Effect.void,
                // Parts that stay take room in the bucket, but there is nothing else to do if this fails as well.
                onSome: (id) => Effect.ignore(ask("DELETE", path, [["uploadId", id]])),
              }),
            ),
          ),
        );
      });

    const page = (token: Option.Option<string>) =>
      ask("GET", root === "" ? "/" : root, [
        ["list-type", "2"],
        ["prefix", prefix],
        ...Option.toArray(Option.map(token, (next): readonly [string, string] => ["continuation-token", next])),
      ]).pipe(
        Effect.flatMap((answer) =>
          Effect.gen(function* () {
            const result = yield* rootOf("ListBucketResult", answer);
            const { IsTruncated, NextContinuationToken } = yield* Schema.decodeUnknownEffect(Page)(contentOf(result));
            const entries = yield* Schema.decodeUnknownEffect(Schema.Array(Entry))(
              Array.map(
                Array.filter(elementsIn(result), ({ name }) => name === "Contents"),
                contentOf,
              ),
            );
            const listed = Array.flatMap(entries, ({ Key, LastModified, Size }): ReadonlyArray<Listed> => {
              const name = String.slice(prefix.length)(Key);
              // What lies deeper belongs to something else.
              return String.startsWith(prefix)(Key) && !String.includes("/")(name)
                ? [{ name, size: Size, modified: LastModified }]
                : [];
            });
            const next = IsTruncated === "true" ? Option.fromUndefinedOr(NextContinuationToken) : Option.none<string>();
            return [listed, Option.map(next, Option.some)] as const;
          }).pipe(Effect.catch(senseless)),
        ),
      );

    return {
      write: put,
      read: (name) =>
        requestOf("GET", pathOf(name), []).pipe(
          Effect.flatMap((request) => opened(client, request)),
          Effect.flatMap((answer) =>
            Result.isSuccess(answer) ? Effect.succeed(answer.success) : failed(answer.failure),
          ),
          Stream.unwrap,
        ),
      remove: (name) => Effect.asVoid(ask("DELETE", pathOf(name), [])),
      list: Stream.paginate(Option.none<string>(), page),
    };
  };
});
