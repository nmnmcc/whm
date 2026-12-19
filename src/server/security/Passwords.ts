/** Hashes passwords with Argon2id, a few at a time because each takes 64 MiB. */
import { availableParallelism } from "node:os";

import { Context, Effect, Layer, Option, type Redacted, Semaphore } from "effect";
import { Kdf, Password } from "effect/crypto";

export class Passwords extends Context.Service<
  Passwords,
  {
    readonly hash: (password: Redacted.Redacted) => Effect.Effect<string>;
    /**
     * Whether a password is the one that was hashed. Without a hash it never
     * is, which takes as long to say, so that nobody learns from the time
     * which accounts exist.
     */
    readonly verify: (password: Redacted.Redacted, hash: Option.Option<string>) => Effect.Effect<boolean>;
    /** Whether a hash was made with other costs than new ones are. */
    readonly isOutdated: (hash: string) => Effect.Effect<boolean>;
  }
>()("whm/server/security/Passwords") {
  static readonly layerOf = (costs: Omit<Kdf.Argon2id, "_tag" | "name">) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const password = yield* Password.Password;
        const slots = yield* Semaphore.make(Math.max(2, availableParallelism()));
        const decoy = yield* password.hash("nobody has this password");
        return Passwords.of({
          hash: (text) =>
            password.hash(text).pipe(Semaphore.withPermit(slots), Effect.orDie, Effect.withSpan("Passwords.hash")),
          verify: (text, hash) =>
            password
              .verify(
                text,
                Option.getOrElse(hash, () => decoy),
              )
              .pipe(
                Semaphore.withPermit(slots),
                Effect.map((matches) => matches && Option.isSome(hash)),
                Effect.orDie,
                Effect.withSpan("Passwords.verify"),
              ),
          isOutdated: (hash) => Effect.orDie(password.needsRehash(hash)),
        });
      }),
    ).pipe(Layer.provide(Password.layer({ algorithm: Kdf.argon2id(costs) })));

  static readonly layer = this.layerOf({ memory: 65_536, passes: 3, parallelism: 2 });
}
