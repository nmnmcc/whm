/**
 * UnionPay's messages: fields that their sender signs together. The merchant
 * signs with the key of its signing certificate and names it by `certId`;
 * UnionPay signs with a key whose certificate it sends along in
 * `signPubKeyCert`, which CFCA issued.
 */
import { Certificates, Failure } from "@nmnmcc/wsctl/plugin";
import { Array, DateTime, Effect, Option, Order, pipe, Record, Result, String } from "effect";
import { Digest, Signature } from "effect/crypto";
import { Base64 } from "effect/encoding";

import type { Authority } from "./Authorities.ts";

/** A message, by the names of its fields. */
export type Fields = Readonly<Record<string, string>>;

/** How both sides sign: RSA with SHA-256. */
export const rsa = Signature.rsaPkcs1v15({ hash: Digest.sha256, modulusLength: 2048 });

const utf8 = (text: string) => new TextEncoder().encode(text);

/**
 * What is signed: every field but the signature, sorted by name, as
 * `name=value` joined by `&` without encoding, of which the SHA-256 in
 * lower-case hexadecimal digits is signed as text.
 */
const signedOf = (fields: Fields) =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;
    const text = pipe(
      Record.toEntries(fields),
      Array.filter(([name]) => name !== "signature"),
      Array.sortWith(([name]) => name, Order.String),
      Array.map(([name, value]) => `${name}=${value}`),
      Array.join("&"),
    );
    return utf8(yield* digest.digestHex(Digest.sha256, utf8(text)));
  });

/** Signs a message with the key of its sender. */
export const sign = Effect.fnUntraced(function* (key: Signature.PrivateKey<typeof rsa>, fields: Fields) {
  const signature = yield* Signature.Signature;
  const signed = yield* signature.sign(key, yield* signedOf(fields)).pipe(Effect.orDie);
  return { ...fields, signature: Base64.encode(signed) };
});

/** Whether a message is signed with a key. */
export const isSignedBy = Effect.fnUntraced(function* (key: Signature.PublicKey, fields: Fields) {
  const decoded = Base64.decode(Option.getOrElse(Record.get(fields, "signature"), () => ""));
  if (Result.isFailure(decoded)) return false;
  const signature = yield* Signature.Signature;
  return yield* signature.verify(key, decoded.success, yield* signedOf(fields)).pipe(Effect.orElseSucceed(() => false));
});

/**
 * Reads an answer of UnionPay, whose values are not encoded: a value runs to
 * the next `&`, but not within `{…}` or `[…]`, as UnionPay's SDK reads them.
 */
export const answerOf = (text: string): Fields =>
  Record.fromEntries(
    Array.map(
      Array.fromIterable(String.matchAll(/(?:^|&)([^=&]+)=((?:\{[^}]*\}?|\[[^\]]*\]?|[^&{[])*)/g)(text)),
      ([, name = "", value = ""]) => [name, value] as const,
    ),
  );

/** The authority of one environment, read. */
export interface Chain {
  readonly root: Certificates.Certificate;
  readonly middle: Certificates.Certificate;
}

export const chainOf = ({ middle, root }: Authority) =>
  Effect.all({ root: Certificates.read(root), middle: Certificates.read(middle) });

/** CFCA issues certificates to merchants too. Those of UnionPay have its name as the third part of their common name. */
const isUnionPays = ({ subject }: Certificates.Certificate) =>
  Option.contains(Array.get(String.split(subject, "@"), 2), "中国银联股份有限公司");

/**
 * Believes a message of UnionPay: its certificate is UnionPay's, valid now,
 * and issued by the authority of the environment, and its key signed the
 * message.
 */
export const verified = Effect.fnUntraced(function* (fields: Fields, { middle, root }: Chain) {
  const sent = Record.get(fields, "signPubKeyCert");
  if (Option.isNone(sent)) return yield* Failure.refused("The message carries no certificate of UnionPay.");
  const certificate = yield* Certificates.read(sent.value);
  if (!isUnionPays(certificate))
    return yield* Failure.refused("The message is signed with a certificate that is not UnionPay’s.");
  const now = yield* DateTime.now;
  if (!Certificates.isValidAt(certificate, now) || !Certificates.isValidAt(middle, now))
    return yield* Failure.refused("UnionPay’s certificate is not valid now.");
  if (!(yield* Certificates.isIssuedBy(certificate, middle)) || !(yield* Certificates.isIssuedBy(middle, root)))
    return yield* Failure.refused("UnionPay’s certificate is not issued by the authority of this environment.");
  const key = yield* Certificates.keyOf(certificate);
  if (Option.isNone(key) || !(yield* isSignedBy(key.value, fields)))
    return yield* Failure.refused("UnionPay’s signature does not fit the message.");
  return fields;
});
