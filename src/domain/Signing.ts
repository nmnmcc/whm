/**
 * How a domain is signed (DNSSEC, RFC 4034). Its name servers sign what they
 * answer, and the registry says with which keys, so that nobody between them
 * and whoever asks can make up an answer.
 */
import { Schema } from "effect";

import { expects } from "./Problem.ts";

const Whole = (most: number) => Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: most }));

/** What the registry says of a key: what others call a record of the type DS. */
export const SigningKey = Schema.Struct({
  /** Tells the key from others at first sight. */
  keyTag: Whole(65_535),
  /** The number of the algorithm with which it signs, such as 13 for ECDSA P-256. */
  algorithm: Whole(255),
  /** The number of the way in which the digest was made, such as 2 for SHA-256. */
  digestType: Whole(255),
  /** The digest of the key, in digits from 0 to 9 and A to F. */
  digest: Schema.String.check(Schema.isPattern(/^(?:[0-9A-F]{2}){20,64}$/, expects("key_digest"))),
});
export type SigningKey = typeof SigningKey.Type;

/** The keys of a domain at both sides, which have to agree. */
export const Signing = Schema.Struct({
  /** Those that the registry has. Without any, nobody checks the answers for the domain. */
  registered: Schema.Array(SigningKey),
  /** Those with which the name servers of the domain sign at this moment. Nothing if none of them answers. */
  published: Schema.NullOr(Schema.Array(SigningKey)),
});
export type Signing = typeof Signing.Type;

export const SigningInput = Schema.Struct({
  /** Keys with which the name servers of the domain sign, as `published` has them. */
  keys: Schema.Array(SigningKey).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
});
export type SigningInput = typeof SigningInput.Type;

/** What the numbers stand for, as registrars and name servers write it. */
export const algorithmNames: Readonly<Record<number, string>> = {
  5: "RSA/SHA-1",
  7: "RSA/SHA-1",
  8: "RSA/SHA-256",
  10: "RSA/SHA-512",
  13: "ECDSA P-256",
  14: "ECDSA P-384",
  15: "Ed25519",
  16: "Ed448",
};
export const digestNames: Readonly<Record<number, string>> = { 1: "SHA-1", 2: "SHA-256", 4: "SHA-384" };
