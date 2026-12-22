/**
 * APIv3 of WeChat Pay, which it speaks in mainland China and outside it. Each
 * request is signed with the key of the merchant, and each answer and
 * notification by WeChat Pay: with its public key, or with one of its
 * platform certificates, which it hands out encrypted with the APIv3 key of
 * the merchant. What a notification reports is encrypted with that key too.
 *
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012365342
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012153196
 * @see https://pay.weixin.qq.com/doc/v3/merchant/4012551764
 * @see https://pay.weixin.qq.com/doc/global/v3/en/4012357140
 */
import { Certificates, Failure, Gateway, Http, Tables } from "@nmnmcc/wsctl/plugin";
import { and, eq, lte } from "drizzle-orm";
import { Array, Clock, DateTime, Effect, Option, Redacted, Result, Schema, String } from "effect";
import { Aead, Digest, KeyFormat, SecureRandom, Signature } from "effect/crypto";
import { Base64, Hex } from "effect/encoding";
import { Headers, HttpClientRequest } from "effect/http";

import { certificates, fetches } from "./Tables.ts";

/** How WeChat Pay signs, and how merchants sign for it. */
export const rsa = Signature.rsaPkcs1v15({ hash: Digest.sha256, modulusLength: 2048 });

/** Seconds that a signature stays good, so that one that was caught cannot be sent again later. */
const tolerance = 5 * 60;

/** Anyone can name a certificate that is not known, so they are fetched again at most once a minute. */
const refetching = { minutes: 1 } as const;

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The account of a merchant, in one region of WeChat Pay. */
export interface Account {
  readonly host: string;
  /** Where its platform certificates are handed out. */
  readonly certificates: string;
  /** The merchant who signs: the merchant itself, or the institution of a sub-merchant. */
  readonly merchantId: string;
  readonly certificateSerial: string;
  readonly privateKey: Redacted.Redacted;
  readonly apiV3Key: Redacted.Redacted;
  /** The public key of WeChat Pay and its ID, if the merchant has one. */
  readonly publicKey: Option.Option<{ readonly id: string; readonly text: string }>;
}

/** An answer of WeChat Pay, and whether it bears a valid signature of WeChat Pay. */
export interface Answer extends Http.Answer {
  readonly verified: boolean;
}

/** What WeChat Pay encrypts with the APIv3 key: what notifications report, and its certificates. */
const Encrypted = Schema.Struct({
  algorithm: Schema.Literal("AEAD_AES_256_GCM"),
  ciphertext: Schema.String,
  associated_data: Schema.optionalKey(Schema.String),
  nonce: Schema.String,
});

const Envelope = Schema.Struct({ event_type: Schema.String, resource: Encrypted });

const Downloaded = Schema.Struct({
  data: Schema.Array(Schema.Struct({ serial_no: Schema.String, encrypt_certificate: Encrypted })),
});

const Problem = Schema.Struct({ code: Schema.String, message: Schema.optionalKey(Schema.String) });

const problemOf = (text: string) => Schema.decodeOption(Schema.fromJsonString(Problem))(text);

/** The code of an error that WeChat Pay answered, such as `ORDER_NOT_EXIST`. */
export const codeOf = ({ text }: Pick<Http.Answer, "text">): string =>
  Option.match(problemOf(text), { onNone: () => "", onSome: ({ code }) => code });

/** Fails as WeChat Pay answered, in its words. */
export const failed = ({ status, text }: Pick<Http.Answer, "status" | "text">) =>
  Gateway.failure(
    status,
    Option.match(problemOf(text), {
      onNone: () => `WeChat Pay answered with status ${status}.`,
      onSome: ({ code, message }) => (message === undefined ? code : `${code}: ${message}`),
    }),
  );

/** Reads what WeChat Pay sent, as the schema says it is. */
export const decoded =
  <S extends Schema.Constraint>(schema: S) =>
  (text: string): Effect.Effect<S["Type"], Failure.ModuleError, S["DecodingServices"]> =>
    Schema.decodeEffect(Schema.fromJsonString(schema))(text).pipe(
      Effect.catch(() => Failure.unreachable("WeChat Pay sent what makes no sense.")),
    );

const encoded = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

/** Signs a request: the header that carries the signature of the merchant. */
export const authorization = (request: {
  readonly merchantId: string;
  readonly certificateSerial: string;
  readonly key: Signature.PrivateKey;
  readonly method: string;
  /** With its parameters. */
  readonly path: string;
  readonly timestamp: string;
  readonly nonce: string;
  readonly body: string;
}) =>
  Effect.map(
    Signature.Signature.use((signer) =>
      signer.sign(
        request.key,
        utf8(`${request.method}\n${request.path}\n${request.timestamp}\n${request.nonce}\n${request.body}\n`),
      ),
    ),
    (signature) =>
      `WECHATPAY2-SHA256-RSA2048 mchid="${request.merchantId}",nonce_str="${request.nonce}",` +
      `signature="${Base64.encode(signature)}",timestamp="${request.timestamp}",serial_no="${request.certificateSerial}"`,
  );

/** What WeChat Pay puts beside a signed answer or notification. */
interface Signed {
  readonly serial: string;
  readonly timestamp: string;
  readonly nonce: string;
  readonly signature: string;
}

const signedOf = (headers: Headers.Headers): Option.Option<Signed> =>
  Option.all({
    serial: Headers.get(headers, "wechatpay-serial"),
    timestamp: Headers.get(headers, "wechatpay-timestamp"),
    nonce: Headers.get(headers, "wechatpay-nonce"),
    signature: Headers.get(headers, "wechatpay-signature"),
  });

/** Whether WeChat Pay signed what came with these headers, from where it signs. */
export const isSigned = (headers: Headers.Headers): boolean => Option.isSome(signedOf(headers));

const isFresh = ({ timestamp }: Signed) =>
  Effect.map(
    Clock.currentTimeMillis,
    (now) => /^\d{1,12}$/.test(timestamp) && Math.abs(now / 1000 - globalThis.Number(timestamp)) <= tolerance,
  );

/**
 * Whether a message bears a signature of the key, made within five minutes.
 * Signatures that WeChat Pay makes wrong on purpose, to see whether they are
 * checked, begin with `WECHATPAY/SIGNTEST/` and fail like any other.
 */
export const isSignedBy = (
  key: Signature.PublicKey,
  headers: Headers.Headers,
  body: string,
): Effect.Effect<boolean, never, Signature.Signature> =>
  Option.match(signedOf(headers), {
    onNone: () => Effect.succeed(false),
    onSome: (signed) =>
      Effect.flatMap(isFresh(signed), (fresh) => (fresh ? matches(key, signed, body) : Effect.succeed(false))),
  });

const matches = (key: Signature.PublicKey, { nonce, signature, timestamp }: Signed, body: string) =>
  Result.match(Base64.decode(signature), {
    onFailure: () => Effect.succeed(false),
    onSuccess: (bytes) =>
      Signature.Signature.use((signer) =>
        signer.verify(key, bytes, utf8(`${timestamp}\n${nonce}\n${body}\n`)).pipe(Effect.orElseSucceed(() => false)),
      ),
  });

/** A public key of WeChat Pay as it is pasted: in PEM, or only its Base64, with breaks or spaces anywhere. */
const publicKeyOf = (text: string) =>
  Result.match(Base64.decode(String.replace(/-----[^-]+-----|\s/g, "")(text)), {
    onFailure: () => Failure.refused("The WeChat Pay public key is not in PEM, as in pub_key.pem."),
    onSuccess: (spki) =>
      KeyFormat.decodePublic(KeyFormat.spki, rsa, spki).pipe(
        Effect.catch(() => Failure.refused("The WeChat Pay public key is not in PEM, as in pub_key.pem.")),
      ),
  });

/** Certificates are named by their serial number, which headers write in capitals, maybe with zeros in front. */
const serialOf = (text: string): string => String.replace(/^0+(?=.)/, "")(String.toUpperCase(text));

/** Talks to WeChat Pay with the account of a merchant. */
export const connect = Effect.fnUntraced(function* (account: Account) {
  const { verifying } = yield* Http.Http;
  const signatures = yield* Signature.Signature;
  const aead = yield* Aead.Aead;
  const random = yield* SecureRandom.SecureRandom;
  const { read, transaction } = yield* Tables.Database;
  const services = yield* Effect.context<Signature.Signature>();

  const privateKey = yield* KeyFormat.decodePrivate(
    KeyFormat.pem(KeyFormat.pkcs8),
    rsa,
    String.trim(Redacted.value(account.privateKey)),
  ).pipe(
    Effect.catch(() =>
      Failure.refused("The private key of the API certificate is not in PEM, as in apiclient_key.pem."),
    ),
  );
  const apiV3Key = yield* Aead.key(Aead.aes256Gcm, utf8(Redacted.value(account.apiV3Key))).pipe(
    Effect.catch(() => Failure.refused("The APIv3 key does not have 32 characters.")),
  );
  const publicKey = yield* Effect.transposeOption(
    Option.map(account.publicKey, ({ id, text }) => Effect.map(publicKeyOf(text), (key) => ({ id, key }))),
  );

  const signedBy = (key: Signature.PublicKey, headers: Headers.Headers, body: string) =>
    Effect.provideContext(isSignedBy(key, headers, body), services);

  /** Opens what WeChat Pay encrypted with the APIv3 key. */
  const opened = ({ associated_data = "", ciphertext, nonce }: typeof Encrypted.Type) =>
    Result.match(Base64.decode(ciphertext), {
      onFailure: () => Failure.unreachable("WeChat Pay sent what is not encrypted."),
      onSuccess: (bytes) =>
        aead.decrypt(apiV3Key, bytes, { nonce: utf8(nonce), aad: utf8(associated_data) }).pipe(
          Effect.map((plain) => new TextDecoder().decode(plain)),
          Effect.catch(() => Failure.refused("What WeChat Pay sent cannot be decrypted with the APIv3 key.")),
        ),
    });

  const send = Effect.fnUntraced(function* (method: "GET" | "POST", path: string, body: Option.Option<Schema.Json>) {
    const text = yield* Option.match(body, {
      onNone: () => Effect.succeed(""),
      onSome: (json) => Effect.orDie(encoded(json)),
    });
    const timestamp = Math.floor((yield* Clock.currentTimeMillis) / 1000).toString();
    const nonce = String.toUpperCase(Hex.encode(yield* random.randomBytes(16)));
    const signature = yield* authorization({
      ...account,
      key: privateKey,
      method,
      path,
      timestamp,
      nonce,
      body: text,
    }).pipe(Effect.provideService(Signature.Signature, signatures), Effect.orDie);
    const request = HttpClientRequest.make(method)(`${account.host}${path}`, {
      headers: {
        authorization: signature,
        accept: "application/json",
        "user-agent": "wsctl",
        // WeChat Pay then signs its answers with the public key, also while it changes over to it.
        ...Option.match(publicKey, { onNone: () => ({}), onSome: ({ id }) => ({ "wechatpay-serial": id }) }),
      },
    });
    return yield* Http.exchange(
      verifying,
      Option.isSome(body) ? HttpClientRequest.bodyText(request, text, "application/json") : request,
    );
  });

  /** The key of a certificate that is kept and valid now. */
  const kept = (serial: string) =>
    Effect.gen(function* () {
      const [row] = yield* Effect.orDie(
        read
          .select({ text: certificates.certificate })
          .from(certificates)
          .where(and(eq(certificates.merchantId, account.merchantId), eq(certificates.serial, serial))),
      );
      if (row === undefined) return Option.none<Signature.PublicKey>();
      const certificate = yield* Effect.option(Certificates.read(row.text));
      if (Option.isNone(certificate) || !Certificates.isValidAt(certificate.value, yield* DateTime.now)) {
        return Option.none<Signature.PublicKey>();
      }
      return yield* Certificates.keyOf(certificate.value);
    });

  /**
   * Fetches the platform certificates. They are trusted because they open
   * with the APIv3 key, which only WeChat Pay knows besides the merchant, and
   * the answer that brings them is signed by one of them.
   */
  const fetch = Effect.gen(function* () {
    const answer = yield* Effect.filterOrElse(send("GET", account.certificates, Option.none()), Http.isSuccess, failed);
    const { data } = yield* Http.json(Downloaded)(answer);
    const found = yield* Effect.forEach(data, ({ encrypt_certificate }) =>
      Effect.flatMap(opened(encrypt_certificate), (text) =>
        Effect.map(Certificates.read(text), (certificate) => ({ text, certificate })),
      ),
    );
    const signer = Array.findFirst(found, ({ certificate }) =>
      Option.exists(signedOf(answer.headers), ({ serial }) => serialOf(serial) === certificate.serialHex),
    );
    const key = yield* Effect.map(
      Effect.transposeOption(Option.map(signer, ({ certificate }) => Certificates.keyOf(certificate))),
      Option.flatten,
    );
    const isGenuine = Option.isSome(key) && (yield* signedBy(key.value, answer.headers, answer.text));
    if (!isGenuine)
      return yield* Failure.unreachable("The platform certificates bear no valid signature of WeChat Pay.");
    return yield* transaction(
      Effect.forEach(
        found,
        ({ certificate, text }) =>
          Tables.Writer.use((writer) =>
            writer
              .insert(certificates)
              .values({ merchantId: account.merchantId, serial: certificate.serialHex, certificate: text })
              .onConflictDoUpdate({
                target: [certificates.merchantId, certificates.serial],
                set: { certificate: text },
              }),
          ),
        { discard: true },
      ),
    ).pipe(Effect.orDie);
  });

  /** Whether the certificates may be fetched now, which then counts as the last time that they were. */
  const mayFetch = Effect.gen(function* () {
    const fetchedAt = yield* DateTime.now;
    const noted = yield* transaction(
      Tables.Writer.use((writer) =>
        writer
          .insert(fetches)
          .values({ merchantId: account.merchantId, fetchedAt })
          .onConflictDoUpdate({
            target: fetches.merchantId,
            set: { fetchedAt },
            setWhere: lte(fetches.fetchedAt, DateTime.subtract(fetchedAt, refetching)),
          })
          .returning({ merchantId: fetches.merchantId }),
      ),
    ).pipe(Effect.orDie);
    return Array.isReadonlyArrayNonEmpty(noted);
  });

  const download = Effect.flatMap(mayFetch, (may) => (may ? fetch : Effect.void));

  /** The key that a serial number in the headers names: the public key, or a platform certificate. */
  const keyFor = (serial: string) =>
    Effect.gen(function* () {
      if (Option.isSome(publicKey) && serial === publicKey.value.id) return Option.some(publicKey.value.key);
      // Other public keys are of other merchants, and no certificate has such a name.
      if (String.startsWith("PUB_KEY_ID_")(serial)) return Option.none();
      const known = yield* kept(serialOf(serial));
      if (Option.isSome(known)) return known;
      yield* download;
      return yield* kept(serialOf(serial));
    });

  const verify = (headers: Headers.Headers, body: string) =>
    Option.match(signedOf(headers), {
      onNone: () => Effect.succeed(false),
      onSome: ({ serial }) =>
        Effect.flatMap(keyFor(serial), (key) =>
          Option.match(key, { onNone: () => Effect.succeed(false), onSome: (found) => signedBy(found, headers, body) }),
        ),
    });

  /**
   * Sends a request and tells whether WeChat Pay signed the answer. What it
   * refuses for a wrong signature of the merchant it does not sign, and a
   * success without its signature is not believed.
   */
  const exchange = (method: "GET" | "POST", path: string, body: Option.Option<Schema.Json> = Option.none()) =>
    Effect.gen(function* () {
      const answer = yield* send(method, path, body);
      const verified = yield* verify(answer.headers, answer.text);
      if (Http.isSuccess(answer) && !verified) {
        return yield* Failure.unreachable("The answer bears no valid signature of WeChat Pay.");
      }
      return { ...answer, verified } satisfies Answer;
    });

  /** Sends a request whose success has the shape of the schema. */
  const call = <S extends Schema.Constraint>(
    method: "GET" | "POST",
    path: string,
    body: Schema.Json,
    schema: S,
  ): Effect.Effect<S["Type"], Failure.ModuleError, S["DecodingServices"]> =>
    Effect.flatMap(exchange(method, path, Option.some(body)), (answer) =>
      Http.isSuccess(answer) ? decoded(schema)(answer.text) : failed(answer),
    );

  /** Verifies a notification, and opens what it reports. */
  const notified = (notification: Gateway.Notification) =>
    Effect.gen(function* () {
      if (!(yield* verify(notification.headers, notification.body))) {
        return yield* Failure.refused("The notification bears no valid signature of WeChat Pay.");
      }
      const { event_type, resource } = yield* Gateway.notice(Envelope)(notification);
      return { event: event_type, text: yield* opened(resource) };
    });

  return { exchange, call, notified };
});

export type Api = Effect.Success<ReturnType<typeof connect>>;
