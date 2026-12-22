/**
 * Keys and signatures as Alipay uses them: RSA with SHA-256 over text, in
 * Base64. Keys are pasted as Alipay's key tool shows them, as Base64 alone or
 * in PEM, and a private key in PKCS #8 or in PKCS #1.
 */
import { Failure } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Order, Record, Result, String } from "effect";
import { KeyFormat, Signature } from "effect/crypto";
import { Base64 } from "effect/encoding";

/** The length of the modulus counts only for new keys, so any key that Alipay gives is read with it. */
const algorithm = Signature.rsaPkcs1v15Sha256;

export type PrivateKey = Signature.PrivateKey<typeof algorithm>;
export type PublicKey = Signature.PublicKey<typeof algorithm>;

/** The bytes of a key, from Base64 with or without the lines of PEM around it. */
const derOf = (text: string): Option.Option<Uint8Array> =>
  Result.getSuccess(Base64.decode(String.replace(/-----[A-Z ]+-----|\s/g, "")(text)));

const unreadable = (what: string) => () =>
  new Failure.ModuleError({ reason: "Refused", detail: `${what} cannot be read.` });

/** Reads a private key, which Alipay's key tool writes in PKCS #8 for Java and in PKCS #1 for other languages. */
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

/** What is signed of some parameters: each as `name=value`, sorted by name, joined with `&`, without any encoding. */
export const content = (parameters: Record.ReadonlyRecord<string, string>): string =>
  Array.join(
    Array.map(Array.sort(Record.keys(parameters), Order.String), (name) => `${name}=${parameters[name] ?? ""}`),
    "&",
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
