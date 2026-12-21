/**
 * An object store that speaks the API of Amazon S3 as AWS documents it, with
 * what it holds in memory. It checks the signature of every request and the
 * digest of every body, and lists two objects a page, so that drivers have to
 * follow the pages.
 */
import { Array, Context, DateTime, Effect, HashMap, Layer, Option, Order, pipe, Redacted, Ref, String } from "effect";
import { Digest, type Mac } from "effect/crypto";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "effect/http";

import { sign } from "#server/stores/Signature";

/** The keys that the store knows. */
export const keys = { accessKey: "wsctl-test", secretKey: Redacted.make("not so secret") };

interface Stored {
  readonly bytes: Uint8Array;
  readonly modified: DateTime.Utc;
}

export class ObjectStore extends Context.Service<
  ObjectStore,
  {
    /** By host and path, such as `files.s3.example/prefix/name`. */
    readonly objects: Ref.Ref<HashMap.HashMap<string, Stored>>;
    /** The parts of uploads that are not complete yet. */
    readonly uploads: Ref.Ref<HashMap.HashMap<string, HashMap.HashMap<number, Uint8Array>>>;
    /** Whether it answers that it cannot do anything now. */
    readonly isDown: Ref.Ref<boolean>;
  }
>()("wsctl/test/ObjectStore") {
  static readonly layer = Layer.effect(
    this,
    Effect.all({
      objects: Ref.make(HashMap.empty<string, Stored>()),
      uploads: Ref.make(HashMap.empty<string, HashMap.HashMap<number, Uint8Array>>()),
      isDown: Ref.make(false),
    }),
  );
}

const pageSize = 2;

const xml = (status: number, body: string, headers: Readonly<Record<string, string>> = {}) => ({
  status,
  body,
  headers,
});

const failure = (status: number, code: string, message: string) =>
  xml(status, `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`);

const bodyOf = ({ body }: HttpClientRequest.HttpClientRequest): Uint8Array =>
  body._tag === "Uint8Array" ? body.body : new Uint8Array();

const escaped = (text: string) =>
  pipe(text, String.replaceAll("&", "&amp;"), String.replaceAll("<", "&lt;"), String.replaceAll(">", "&gt;"));

/** Whether a request is signed as the store's keys would sign it. */
const isSigned = Effect.fnUntraced(function* (
  request: HttpClientRequest.HttpClientRequest,
  url: URL,
  body: Uint8Array,
) {
  const digest = yield* Digest.Digest;
  const payload = request.headers["x-amz-content-sha256"] ?? "";
  if (payload !== (yield* digest.digestHex(Digest.sha256, body))) return false;
  const stamp = request.headers["x-amz-date"] ?? "";
  const at = DateTime.make(
    String.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/u, "$1-$2-$3T$4:$5:$6Z")(stamp),
  );
  if (Option.isNone(at)) return false;
  const region = pipe(
    String.split(request.headers["authorization"] ?? "", "/"),
    Array.get(2),
    Option.getOrElse(() => ""),
  );
  const { authorization } = yield* sign(keys, region, at.value, {
    method: request.method,
    host: url.host,
    path: url.pathname,
    query: [...url.searchParams],
    headers: {},
    payload,
  });
  return authorization === request.headers["authorization"];
});

/** A client that leads every request to the store, whatever its address. */
export const client = Effect.gen(function* () {
  const { isDown, objects, uploads } = yield* ObjectStore;
  const services = yield* Effect.context<Digest.Digest | Mac.Mac>();

  const answer = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest, url: URL) {
    if (yield* Ref.get(isDown)) return failure(503, "ServiceUnavailable", "Please try again.");
    const body = bodyOf(request);
    if (!(yield* isSigned(request, url, body))) {
      return failure(403, "SignatureDoesNotMatch", "The request signature we calculated does not match.");
    }
    const key = `${url.host}${decodeURIComponent(url.pathname)}`;
    const query = url.searchParams;
    const uploadId = query.get("uploadId");
    const now = yield* DateTime.now;

    if (request.method === "GET" && query.get("list-type") === "2") {
      // A bucket in the host is listed at `/`, one in the path without a slash at its end.
      const bucketRoot = String.endsWith("/")(key) ? key : `${key}/`;
      const prefix = `${bucketRoot}${query.get("prefix") ?? ""}`;
      const stored = yield* Ref.get(objects);
      const all = Array.sort(
        Array.filter(Array.fromIterable(stored), ([name]) => String.startsWith(prefix)(name)),
        Order.mapInput(Order.String, ([name]: readonly [string, Stored]) => name),
      );
      const start = Number(query.get("continuation-token") ?? "0");
      const page = all.slice(start, start + pageSize);
      const isTruncated = start + pageSize < all.length;
      const contents = Array.map(
        page,
        ([name, { bytes, modified }]) =>
          `<Contents><Key>${escaped(String.slice(name, bucketRoot.length))}</Key><LastModified>${DateTime.formatIso(modified)}</LastModified><ETag>"x"</ETag><Size>${bytes.length}</Size><StorageClass>STANDARD</StorageClass></Contents>`,
      );
      return xml(
        200,
        `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>bucket</Name><Prefix>${escaped(query.get("prefix") ?? "")}</Prefix><KeyCount>${page.length}</KeyCount><MaxKeys>${pageSize}</MaxKeys><IsTruncated>${isTruncated}</IsTruncated>${Array.join(contents, "")}${isTruncated ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>` : ""}</ListBucketResult>`,
      );
    }
    if (request.method === "POST" && query.has("uploads")) {
      const id = `upload-${HashMap.size(yield* Ref.get(uploads)) + 1}`;
      yield* Ref.update(uploads, HashMap.set(id, HashMap.empty()));
      return xml(
        200,
        `<?xml version="1.0" encoding="UTF-8"?><InitiateMultipartUploadResult><Bucket>bucket</Bucket><Key>k</Key><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`,
      );
    }
    if (uploadId !== null) {
      const parts = HashMap.get(yield* Ref.get(uploads), uploadId);
      if (Option.isNone(parts)) return failure(404, "NoSuchUpload", "The specified upload does not exist.");
      if (request.method === "PUT") {
        const number = Number(query.get("partNumber"));
        yield* Ref.update(uploads, HashMap.set(uploadId, HashMap.set(parts.value, number, body)));
        return xml(200, "", { etag: `"part-${number}"` });
      }
      yield* Ref.update(uploads, HashMap.remove(uploadId));
      if (request.method === "DELETE") return xml(204, "");
      const listed = Array.map(
        Array.fromIterable(String.matchAll(new TextDecoder().decode(body), /<PartNumber>(\d+)<\/PartNumber>/gu)),
        ([, number]) => Number(number),
      );
      const pieces = Array.getSomes(Array.map(listed, (number) => HashMap.get(parts.value, number)));
      const whole = new Uint8Array(Array.reduce(pieces, 0, (size, { length }) => size + length));
      Array.reduce(pieces, 0, (at, piece) => {
        whole.set(piece, at);
        return at + piece.length;
      });
      yield* Ref.update(objects, (all) => HashMap.set(all, key, { bytes: whole, modified: now }));
      return xml(
        200,
        `<?xml version="1.0" encoding="UTF-8"?><CompleteMultipartUploadResult><ETag>"x"</ETag></CompleteMultipartUploadResult>`,
      );
    }
    if (request.method === "PUT") {
      yield* Ref.update(objects, (all) => HashMap.set(all, key, { bytes: body, modified: now }));
      return xml(200, "", { etag: '"x"' });
    }
    if (request.method === "DELETE") {
      yield* Ref.update(objects, HashMap.remove(key));
      return xml(204, "");
    }
    return Option.match(HashMap.get(yield* Ref.get(objects), key), {
      onNone: () => failure(404, "NoSuchKey", "The specified key does not exist."),
      onSome: ({ bytes }) => ({ status: 200, body: new Uint8Array(bytes), headers: {} }),
    });
  });

  return HttpClient.make((request, url) =>
    answer(request, url).pipe(
      Effect.map(({ body, headers, status }) =>
        HttpClientResponse.fromWeb(request, new Response(status === 204 ? null : body, { status, headers })),
      ),
      Effect.provideContext(services),
    ),
  );
});
