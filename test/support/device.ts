/** A device that keeps passkeys, as a browser talks to one. */
// oxlint-disable-next-line effecttsgo/node-builtin-import -- What checks a device must not share its mistakes.
import { createHash, generateKeyPairSync, sign } from "node:crypto";

import { Array, Match, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import type { PasskeyAlgorithm, PasskeyCreated, PasskeyOffer, PasskeyProof, PasskeyRequest } from "#domain/Passkeys";

const bytesOf = (text: string) => new TextEncoder().encode(text);
const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
const joined = (...parts: ReadonlyArray<Iterable<number>>) =>
  Uint8Array.from(Array.flatMap(parts, (part) => Array.fromIterable(part)));

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const keysOf = Match.type<PasskeyAlgorithm>().pipe(
  Match.when(-8, () => generateKeyPairSync("ed25519")),
  Match.when(-7, () => generateKeyPairSync("ec", { namedCurve: "P-256" })),
  Match.when(-257, () => generateKeyPairSync("rsa", { modulusLength: 2048 })),
  Match.exhaustive,
);

export interface Options {
  readonly algorithm?: PasskeyAlgorithm;
  /** Whether it makes sure who holds it. */
  readonly verifies?: boolean;
  /** Whether it counts how often it has signed. */
  readonly counts?: boolean;
}

/** One passkey on a device. What it says can be changed into what it would say to another site. */
export const make = (name: string, { algorithm = -7, counts = false, verifies = true }: Options = {}) => {
  const { privateKey, publicKey } = keysOf(algorithm);
  const credential = bytesOf(name);
  const present = verifies ? 0x05 : 0x01;
  let signed = 0;

  const said = (type: string, challenge: Uint8Array, changes: object) =>
    bytesOf(
      written({
        type,
        challenge: Base64Url.encode(challenge),
        origin: "https://my.example",
        crossOrigin: false,
        ...changes,
      }),
    );

  const data = (host: string, flags: number, rest: Iterable<number> = []) => {
    if (counts) signed += 1;
    return joined(digestOf(bytesOf(host)), [flags, 0, 0, 0, signed], rest);
  };

  return {
    create: ({ challenge, host }: PasskeyOffer, changes: object = {}): PasskeyCreated => ({
      credential,
      algorithm,
      clientData: said("webauthn.create", challenge, changes),
      authenticatorData: data(host, present + 0x40, joined(new Uint8Array(16), [0, credential.length], credential)),
      publicKey: new Uint8Array(publicKey.export({ type: "spki", format: "der" })),
    }),
    show: ({ challenge, host }: PasskeyRequest, changes: object = {}): PasskeyProof => {
      const clientData = said("webauthn.get", challenge, changes);
      const authenticatorData = data(host, present);
      const all = joined(authenticatorData, digestOf(clientData));
      return {
        credential,
        clientData,
        authenticatorData,
        signature: new Uint8Array(sign(algorithm === -8 ? null : "sha256", all, privateKey)),
      };
    },
    /** Has it count as if it had signed this often. */
    recount: (times: number) => {
      signed = times;
    },
  };
};
export type Device = ReturnType<typeof make>;
