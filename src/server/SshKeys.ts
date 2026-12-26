/** SSH keys as people tell them apart. */
import { Effect, String } from "effect";
import { Digest } from "effect/crypto";
import { Base64 } from "effect/encoding";

import { type NamedKey, readIn, type SshKey } from "#domain/SshKey";

/** A key with its fingerprint as `ssh-keygen -l` writes it, which leaves out the end that fills up Base64. */
export const named = Effect.fnUntraced(function* (key: SshKey) {
  const { bytes, ...read } = readIn(key);
  const digest = yield* Digest.Digest;
  const hash = yield* Effect.orDie(digest.digest(Digest.sha256, bytes));
  return { key, ...read, fingerprint: `SHA256:${String.replace(/=+$/u, "")(Base64.encode(hash))}` } satisfies NamedKey;
});
