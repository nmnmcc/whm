/**
 * Keys and signatures as Antom uses them: RSA with SHA-256 over text, in
 * Base64. Keys are pasted as Antom Dashboard shows them, as Base64 alone or
 * in PEM.
 */
import { Failure } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Result, String } from "effect";
import { KeyFormat, Signature } from "effect/crypto";
import { Base64 } from "effect/encoding";

/** The length of the modulus counts only for new keys, so any key that Antom gives is read with it. */
const algorithm = Signature.rsaPkcs1v15Sha256;

export type PrivateKey = Signature.PrivateKey<typeof algorithm>;
export type PublicKey = Signature.PublicKey<typeof algorithm>;

/** The bytes of a key, from Base64 with or without the lines of PEM around it. */
const derOf = (text: string): Option.Option<Uint8Array> =>
  Result.getSuccess(Base64.decode(String.replace(/-----[A-Z ]+-----|\s/g, "")(text)));

const unreadable = (what: string) => () =>
  new Failure.ModuleError({ reason: "Refused", detail: `${what} cannot be read.` });

/** Reads a private key, in PKCS #8 as Antom Dashboard makes it, or in PKCS #1. */
export const privateKey = (text: string, what: string): Effect.Effect<PrivateKey, Failure.ModuleError> =>
  Option.match(derOf(text), {
    onNone: () => Effect.fail(unreadable(what)()),
    onSome: (der) =>
      KeyFormat.decodePrivate(KeyFormat.pkcs8, algorithm, der).pipe(
        Effect.catch(() => KeyFormat.decodePrivate(KeyFormat.pkcs1, algorithm, der)),
        Effect.mapError(unreadable(what)),
      ),
  });

export const publicKey = (text: string, what: string): Effect.Effect<PublicKey, Failure.ModuleError> =>
  Option.match(derOf(text), {
    onNone: () => Effect.fail(unreadable(what)()),
    onSome: (der) => Effect.mapError(KeyFormat.decodePublic(KeyFormat.spki, algorithm, der), unreadable(what)),
  });

/** What Antom signs of a request, an answer or a notification. */
export const content = (path: string, client: string, time: string, body: string) =>
  `POST ${path}\n${client}.${time}.${body}`;

/** The header `Signature`, in which the signature is encoded as a part of an address. */
export const header = (signature: string) => `algorithm=RSA256,keyVersion=1,signature=${encodeURIComponent(signature)}`;

/** The signature in the header `Signature`, in Base64. Antom writes it encoded, in capitals or not. */
export const signatureIn = (signed: string | undefined): Option.Option<string> =>
  Option.flatMap(
    Array.findFirst(String.split(",")(signed ?? ""), (part) => String.startsWith("signature=")(String.trim(part))),
    (part) =>
      Result.getSuccess(
        Result.try({ try: () => decodeURIComponent(String.slice(10)(String.trim(part))), catch: () => "not encoded" }),
      ),
  );

const bytesOf = (text: string) => new TextEncoder().encode(text);

/** Signs and verifies in Base64, with the cryptography that wsctl gives. */
export const signing = Signature.Signature.useSync((signature) => ({
  sign: (key: PrivateKey, text: string): Effect.Effect<string> =>
    Effect.map(Effect.orDie(signature.sign(key, bytesOf(text))), Base64.encode),
  /** Whether a signature is that of the text. One that is not even Base64 is simply wrong. */
  verify: (key: PublicKey, text: string, signed: string): Effect.Effect<boolean> =>
    Result.match(Base64.decode(signed), {
      onFailure: () => Effect.succeed(false),
      onSuccess: (bytes) => Effect.orDie(signature.verify(key, bytes, bytesOf(text))),
    }),
}));
