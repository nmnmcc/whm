/**
 * Signs requests to object stores as Amazon publishes it for Signature
 * Version 4, with the signature in the header `Authorization`. Services that
 * speak the API of S3 accept it as well.
 */
import { Array, DateTime, Effect, Order, pipe, Record, Redacted, String } from "effect";
import { Digest, Mac } from "effect/crypto";
import { Hex } from "effect/encoding";

/** The keys of an account at the service. */
export interface Keys {
  readonly accessKey: string;
  readonly secretKey: Redacted.Redacted;
}

/** A request before it is signed. */
export interface Unsigned {
  readonly method: string;
  readonly host: string;
  /** The path as it is sent, each part encoded by `encoded`. */
  readonly path: string;
  readonly query: ReadonlyArray<readonly [string, string]>;
  /** What is sent and signed besides `host` and the headers that the signature adds. */
  readonly headers: Readonly<Record<string, string>>;
  /** The digest of the body in hexadecimal, or `UNSIGNED-PAYLOAD`. */
  readonly payload: string;
}

const algorithm = "AWS4-HMAC-SHA256";

/** What the digest of no body is. */
export const emptyPayload = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

/** What `encodeURIComponent` leaves as it is, although RFC 3986 reserves it. */
const reserved = [
  ["!", "%21"],
  ["'", "%27"],
  ["(", "%28"],
  [")", "%29"],
  ["*", "%2A"],
] as const;

/** Encodes everything but letters, digits and `-._~`, as RFC 3986 reserves it. */
export const encoded = (text: string): string =>
  Array.reduce(reserved, encodeURIComponent(text), (done, [sign, code]) => String.replaceAll(sign, code)(done));

/** The parameters in the order of their names, as they are signed and sent. */
export const queryOf = (query: Unsigned["query"]): string =>
  pipe(
    Array.sort(
      Array.map(query, ([name, value]) => [encoded(name), encoded(value)] as const),
      Order.Tuple([Order.String, Order.String]),
    ),
    Array.map(([name, value]) => `${name}=${value}`),
    Array.join("&"),
  );

/** Such as `20130524T000000Z`. */
const stampOf = (now: DateTime.Utc): string => String.replace(/[-:]|\.\d{3}/gu, "")(DateTime.formatIso(now));

const utf8 = (text: string) => new TextEncoder().encode(text);

/** The headers to send with the request, the signature among them. */
export const sign = Effect.fn("Signature.sign")(function* (
  { accessKey, secretKey }: Keys,
  region: string,
  now: DateTime.Utc,
  { headers, host, method, path, payload, query }: Unsigned,
) {
  const digest = yield* Digest.Digest;
  const mac = yield* Mac.Mac;
  const stamp = stampOf(now);
  const day = String.slice(0, 8)(stamp);
  const scope = `${day}/${region}/s3/aws4_request`;
  const sent = { ...headers, "x-amz-content-sha256": payload, "x-amz-date": stamp };
  const signed = Array.sort(
    Array.map(
      Record.toEntries({ ...sent, host }),
      ([name, value]) => [String.toLowerCase(name), String.trim(String.replace(/\s+/gu, " ")(value))] as const,
    ),
    Order.mapInput(Order.String, ([name]: readonly [string, string]) => name),
  );
  const names = Array.join(
    Array.map(signed, ([name]) => name),
    ";",
  );
  const canonical = Array.join(
    [method, path, queryOf(query), ...Array.map(signed, ([name, value]) => `${name}:${value}`), "", names, payload],
    "\n",
  );
  const told = Array.join([algorithm, stamp, scope, yield* digest.digestHex(Digest.sha256, utf8(canonical))], "\n");
  const keyOf = (secret: Uint8Array, text: string) =>
    Effect.flatMap(Mac.key(Mac.hmacSha256, secret), (key) => mac.sign(key, utf8(text)));
  const key = yield* Effect.reduce(
    [day, region, "s3", "aws4_request"],
    () => utf8(`AWS4${Redacted.value(secretKey)}`),
    keyOf,
  );
  const signature = Hex.encode(yield* keyOf(key, told));
  return {
    ...sent,
    authorization: `${algorithm} Credential=${accessKey}/${scope},SignedHeaders=${names},Signature=${signature}`,
  };
}, Effect.orDie);
