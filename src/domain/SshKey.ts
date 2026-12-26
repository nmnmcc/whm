/** The public part of an SSH key, as it stands in the file that `ssh-keygen` makes. Whoever has the other part gets in with it. */
import { Array, Number, Option, pipe, Result, Schema, String } from "effect";
import { Base64 } from "effect/encoding";

import { expects } from "./Problem.ts";
import { Code } from "./Text.ts";

/** The parts of a key, each of which comes after its length in four bytes. Nothing if they do not come out even. */
const partsOf = (bytes: Uint8Array): ReadonlyArray<Uint8Array> => {
  const parts = Array.unfold(0, (start) => {
    if (start + 4 > bytes.length) return Option.none();
    const end = start + 4 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(start);
    return end > bytes.length ? Option.none() : Option.some([bytes.subarray(start + 4, end), end] as const);
  });
  const length = Number.sumAll(Array.map(parts, (part) => part.length + 4));
  return length === bytes.length ? parts : [];
};

/** An RSA key of fewer bits can be broken. */
const leastModulus = 2048 / 8;

/** What the numbers of a key have to be, by the name of what it is made with. */
const isRight: Readonly<Record<string, (numbers: ReadonlyArray<Uint8Array>) => boolean>> = {
  "ssh-ed25519": ([point, ...others]) => point?.length === 32 && Array.isReadonlyArrayEmpty(others),
  "ssh-rsa": ([, modulus, ...others]) =>
    modulus !== undefined && modulus.length >= leastModulus && Array.isReadonlyArrayEmpty(others),
};

/** What stands before the key is said once more within it. Nothing may come before that, as it could be a command. */
const isKey = (text: string): boolean => {
  const [kind, body = ""] = String.split(text, " ");
  const check = isRight[kind];
  return (
    check !== undefined &&
    pipe(
      Result.getSuccess(Base64.decode(body)),
      Option.map(partsOf),
      Option.exists(
        ([name, ...numbers]) => name !== undefined && new TextDecoder().decode(name) === kind && check(numbers),
      ),
    )
  );
};

export const SshKey = Code.check(
  Schema.isMaxLength(5000),
  Schema.isPattern(/^ssh-[a-z\d]+ [A-Za-z\d+/]+={0,2}( [^\p{C}\p{Zl}\p{Zp}]*)?$/u, expects("ssh_key")),
  Schema.makeFilter(isKey, expects("ssh_key")),
).pipe(Schema.brand("SshKey"));
export type SshKey = typeof SshKey.Type;

/** A key with all by which people tell keys apart. */
export const NamedKey = Schema.Struct({
  key: SshKey,
  /** What it was called where it was made, often a person and a computer. It may be empty. */
  name: Schema.String,
  /** What it is made with, such as `ED25519`. */
  type: Schema.String,
  /** What `ssh-keygen -l` shows of it, such as `SHA256:47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU`. */
  fingerprint: Schema.String,
});
export type NamedKey = typeof NamedKey.Type;

/** What is written in a key: what it is made with, what it is, and its name. */
export const readIn = (key: SshKey) => {
  const [kind, body = "", ...name] = String.split(key, " ");
  return {
    type: String.toUpperCase(String.replace("ssh-", "")(kind)),
    bytes: Option.getOrElse(Result.getSuccess(Base64.decode(body)), () => new Uint8Array()),
    name: Array.join(name, " "),
  };
};
