/**
 * Passkeys, with which people sign in without a password or show that it is
 * really them who know it. A device keeps the secret half of a pair of keys,
 * and wsctl only the public one. This is what the two sides tell each other, as
 * the standard (WebAuthn) writes it in JSON, so that browsers read it by
 * themselves. Of what a browser has to say, only what wsctl needs is here.
 */
import { Schema } from "effect";

import { PasskeyId } from "./Ids.ts";
import { Line } from "./Text.ts";

/** Bytes that a browser hands over. No device has more to say. */
const Bytes = Schema.String.check(Schema.isMaxLength(5000)).pipe(Schema.decodeTo(Schema.Uint8ArrayFromBase64Url));

/** The kinds of signatures that wsctl can check, by their numbers in the registry of COSE: EdDSA, ES256 and RS256. */
export const PasskeyAlgorithm = Schema.Literals([-8, -7, -257]);
export type PasskeyAlgorithm = typeof PasskeyAlgorithm.Type;

const type = Schema.Literal("public-key");

/** Passkeys by the names that their devices know them by, in Base64 for addresses. */
const Named = Schema.mutable(Schema.Array(Schema.Struct({ type, id: Schema.String })));

/** What a browser needs to have a device make a passkey. */
export const PasskeyOffer = Schema.Struct({
  /** Bytes in Base64 for addresses, which the device signs. */
  challenge: Schema.String,
  /** For which site it is good. */
  rp: Schema.Struct({ id: Schema.String, name: Schema.String }),
  user: Schema.Struct({ id: Schema.String, name: Schema.String, displayName: Schema.String }),
  pubKeyCredParams: Schema.mutable(Schema.Array(Schema.Struct({ type, alg: PasskeyAlgorithm }))),
  /** Those that someone has already, so that no device makes a second one. */
  excludeCredentials: Named,
  /** Best is one that signs in alone, but a simple key is a good second step too. */
  authenticatorSelection: Schema.Struct({
    residentKey: Schema.Literal("preferred"),
    userVerification: Schema.Literal("preferred"),
  }),
  /** Everyone may use the make that they like. */
  attestation: Schema.Literal("none"),
});
export type PasskeyOffer = typeof PasskeyOffer.Type;

/** A passkey that was just made. */
export const PasskeyCreated = Schema.Struct({
  id: Bytes,
  response: Schema.Struct({
    clientDataJSON: Bytes,
    authenticatorData: Bytes,
    publicKey: Bytes,
    publicKeyAlgorithm: PasskeyAlgorithm,
  }),
});
export type PasskeyCreated = typeof PasskeyCreated.Type;

/** What a browser needs to ask for a passkey. */
export const PasskeyRequest = Schema.Struct({
  challenge: Schema.String,
  rpId: Schema.String,
  /** Which ones will do. Without any, the device says whose it is. */
  allowCredentials: Named,
  /** Without a password, the device has to make sure by itself who holds it. */
  userVerification: Schema.Literals(["preferred", "required"]),
});
export type PasskeyRequest = typeof PasskeyRequest.Type;

/** What a device has signed to show that it has the passkey. */
export const PasskeyProof = Schema.Struct({
  id: Bytes,
  response: Schema.Struct({ clientDataJSON: Bytes, authenticatorData: Bytes, signature: Bytes }),
});
export type PasskeyProof = typeof PasskeyProof.Type;

/** What someone calls a passkey, to tell it from others. */
export const PasskeyInput = Schema.Struct({ name: Line });
export type PasskeyInput = typeof PasskeyInput.Type;

export const NewPasskey = Schema.Struct({ name: Line, created: PasskeyCreated });
export type NewPasskey = typeof NewPasskey.Type;

export const PasskeyView = Schema.Struct({
  id: PasskeyId,
  name: Schema.String,
  createdAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
});
