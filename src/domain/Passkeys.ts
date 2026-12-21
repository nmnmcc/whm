/**
 * Passkeys, with which people sign in without a password or show that it is
 * really them who know it. A device keeps the secret half of a pair of keys,
 * and wsctl only the public one. This is what the two sides tell each other, in
 * the terms of the standard (WebAuthn).
 */
import { Schema } from "effect";

import { PasskeyId } from "./Ids.ts";
import { Password } from "./Password.ts";
import { Line } from "./Text.ts";

/** Bytes that a browser hands over. No device has more to say. */
const Bytes = Schema.String.check(Schema.isMaxLength(5000)).pipe(Schema.decodeTo(Schema.Uint8ArrayFromBase64Url));

/** The kinds of signatures that wsctl can check, by their numbers in the registry of COSE: EdDSA, ES256 and RS256. */
export const PasskeyAlgorithm = Schema.Literals([-8, -7, -257]);
export type PasskeyAlgorithm = typeof PasskeyAlgorithm.Type;

/** What a browser needs to have a device make a passkey. */
export const PasskeyOffer = Schema.Struct({
  challenge: Bytes,
  /** For which site it is good. */
  host: Schema.String,
  company: Schema.String,
  user: Schema.Struct({ handle: Bytes, email: Schema.String, name: Schema.String }),
  /** Those that someone has already, so that no device makes a second one. */
  existing: Schema.Array(Bytes),
});
export type PasskeyOffer = typeof PasskeyOffer.Type;

/** A passkey that was just made. */
export const PasskeyCreated = Schema.Struct({
  credential: Bytes,
  clientData: Bytes,
  authenticatorData: Bytes,
  publicKey: Bytes,
  algorithm: PasskeyAlgorithm,
});
export type PasskeyCreated = typeof PasskeyCreated.Type;

/** What a browser needs to ask for a passkey. */
export const PasskeyRequest = Schema.Struct({
  challenge: Bytes,
  host: Schema.String,
  /** Which ones will do. Without any, the device says whose it is. */
  allowed: Schema.Array(Bytes),
});
export type PasskeyRequest = typeof PasskeyRequest.Type;

/** What a device has signed to show that it has the passkey. */
export const PasskeyProof = Schema.Struct({
  credential: Bytes,
  clientData: Bytes,
  authenticatorData: Bytes,
  signature: Bytes,
});
export type PasskeyProof = typeof PasskeyProof.Type;

/** What someone calls a passkey, to tell it from others. */
export const PasskeyInput = Schema.Struct({ name: Line, password: Password });
export type PasskeyInput = typeof PasskeyInput.Type;

export const NewPasskey = Schema.Struct({ name: Line, created: PasskeyCreated });
export type NewPasskey = typeof NewPasskey.Type;

export const PasskeyRemoval = Schema.Struct({ id: PasskeyId, password: Password });
export type PasskeyRemoval = typeof PasskeyRemoval.Type;

export const PasskeyView = Schema.Struct({
  id: PasskeyId,
  name: Schema.String,
  createdAt: Schema.DateTimeUtc,
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
});
