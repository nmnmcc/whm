/**
 * Checks what devices say about passkeys (WebAuthn, level 3). No device has to
 * prove of which make it is, as everyone may use the one they like. So its
 * maker is not asked for, and the key is taken as the browser hands it over:
 * whoever lies about their own key only keeps themselves out.
 */
import { Array, Effect, Equivalence, Option, Predicate, Schema } from "effect";
import { Digest, KeyFormat, Signature } from "effect/crypto";

import type { PasskeyAlgorithm, PasskeyCreated, PasskeyProof } from "#domain/Passkeys";

/** What a browser says about where and for what a device was asked. The device signs it. */
const ClientData = Schema.fromJsonString(
  Schema.Struct({
    type: Schema.Literals(["webauthn.create", "webauthn.get"]),
    challenge: Schema.Uint8ArrayFromBase64Url,
    origin: Schema.String,
    crossOrigin: Schema.optionalKey(Schema.Boolean),
  }),
);
const decodeClientData = Schema.decodeOption(ClientData);

/** What a device says about itself. */
interface DeviceData {
  /** The digest of the host for which it has the passkey. */
  readonly host: Uint8Array;
  /** Whether somebody was there, and whether the device knows that it was its owner. */
  readonly isPresent: boolean;
  readonly isVerified: boolean;
  /** How often it has signed, or always zero. */
  readonly counter: number;
  /** The name of the passkey, when it was just made. */
  readonly credential: Uint8Array | null;
}

const flags = { present: 0x01, verified: 0x04, credential: 0x40 };

/**
 * Where the parts are: 32 bytes of the host, one of the flags, four of the
 * counter, 16 of the make, two of a length.
 */
const deviceDataOf = (bytes: Uint8Array): Option.Option<DeviceData> => {
  if (bytes.length < 37) return Option.none();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flag = view.getUint8(32);
  const hasCredential = (flag & flags.credential) !== 0;
  if (hasCredential && bytes.length < 55) return Option.none();
  const end = hasCredential ? 55 + view.getUint16(53) : 37;
  if (bytes.length < end) return Option.none();
  return Option.some({
    host: bytes.slice(0, 32),
    isPresent: (flag & flags.present) !== 0,
    isVerified: (flag & flags.verified) !== 0,
    counter: view.getUint32(33),
    credential: hasCredential ? bytes.slice(55, end) : null,
  });
};

const sameBytes = (one: Uint8Array, other: Uint8Array): boolean =>
  Array.makeEquivalence(Equivalence.strictEqual<number>())(Array.fromIterable(one), Array.fromIterable(other));

const keys = {
  [-8]: Signature.ed25519,
  [-7]: Signature.ecdsaP256,
  [-257]: Signature.rsaPkcs1v15Sha256,
} satisfies Record<PasskeyAlgorithm, Signature.Algorithm>;

const readKey = (algorithm: PasskeyAlgorithm, publicKey: Uint8Array) =>
  Effect.option(KeyFormat.decodePublic(KeyFormat.spki, keys[algorithm], publicKey));

/** A number of a signature as 32 bytes. In DER it can have one byte more, and has fewer if it begins with zeros. */
const padded = (number: Uint8Array): Uint8Array => {
  const digits = number.slice(-32);
  const all = new Uint8Array(32);
  all.set(digits, 32 - digits.length);
  return all;
};

/** Devices write the two numbers of an ECDSA signature in DER, and the library takes them one after the other. */
const plainSignature = (signature: Uint8Array): Uint8Array => {
  const first = signature.slice(4, 4 + (signature[3] ?? 0));
  const second = signature.slice(6 + first.length, 6 + first.length + (signature[5 + first.length] ?? 0));
  return Uint8Array.from([...padded(first), ...padded(second)]);
};

/** The site for which a passkey is made. */
export interface Place {
  readonly url: URL;
}

/** Reads what a browser and a device said, unless they said it to another site or for another purpose. */
const heard = Effect.fnUntraced(function* (
  { url }: Place,
  type: (typeof ClientData.Type)["type"],
  { authenticatorData, clientDataJSON }: Pick<PasskeyProof["response"], "authenticatorData" | "clientDataJSON">,
) {
  const digest = yield* Digest.Digest;
  const host = yield* Effect.orDie(digest.digest(Digest.sha256, new TextEncoder().encode(url.hostname)));
  return Option.gen(function* () {
    const client = yield* decodeClientData(new TextDecoder().decode(clientDataJSON));
    const device = yield* deviceDataOf(authenticatorData);
    const isOurs =
      client.type === type &&
      client.origin === url.origin &&
      client.crossOrigin !== true &&
      device.isPresent &&
      sameBytes(device.host, host);
    return isOurs ? { challenge: client.challenge, device } : yield* Option.none();
  });
});

/** What is kept of a passkey that was just made, and the challenge that it answers. */
export const created = Effect.fn("WebAuthn.created")(function* (place: Place, { id, response }: PasskeyCreated) {
  const said = yield* heard(place, "webauthn.create", response);
  const key = yield* readKey(response.publicKeyAlgorithm, response.publicKey);
  return Option.gen(function* () {
    const { challenge, device } = yield* said;
    yield* key;
    const isNamed = Predicate.isNotNull(device.credential) && sameBytes(device.credential, id);
    return isNamed ? { challenge, counter: device.counter, isVerified: device.isVerified } : yield* Option.none();
  });
});

/** A passkey as it is kept. */
export interface Known {
  readonly algorithm: PasskeyAlgorithm;
  readonly publicKey: Uint8Array;
  readonly counter: number;
}

/**
 * What a device has shown, and the challenge that it answers. A counter that
 * does not go up tells that somebody has a copy of the passkey.
 */
export const shown = Effect.fn("WebAuthn.shown")(function* (
  place: Place,
  { algorithm, counter, publicKey }: Known,
  { response }: PasskeyProof,
) {
  const { authenticatorData, clientDataJSON, signature } = response;
  const said = yield* heard(place, "webauthn.get", response);
  const key = yield* readKey(algorithm, publicKey);
  if (Option.isNone(said) || Option.isNone(key)) return Option.none();
  const { challenge, device } = said.value;
  const digest = yield* Digest.Digest;
  const signatures = yield* Signature.Signature;
  const signed = Uint8Array.from([
    ...authenticatorData,
    ...(yield* Effect.orDie(digest.digest(Digest.sha256, clientDataJSON))),
  ]);
  const isSigned = yield* Effect.orDie(
    signatures.verify(key.value, algorithm === -7 ? plainSignature(signature) : signature, signed),
  );
  const isCopy = (device.counter > 0 || counter > 0) && device.counter <= counter;
  return isSigned && !isCopy
    ? Option.some({ challenge, counter: device.counter, isVerified: device.isVerified })
    : Option.none();
});
