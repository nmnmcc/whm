/**
 * Hashes passwords with Argon2id, a few at a time because each takes 64 MiB.
 * Those that another system has hashed go on until somebody signs in, and are
 * hashed anew then.
 */
import { compare } from "bcryptjs";
import { Context, Effect, Layer, Number, Option, Redacted, Semaphore } from "effect";
import { Kdf, Password } from "effect/crypto";

/** What PHP and many other systems make of a password. Every step of the cost doubles the work. */
const bcrypt = /^\$2[aby]\$(\d\d)\$[./A-Za-z0-9]{53}$/;

/** The steps of the cost that a hash from elsewhere may have. The highest takes about a second. */
const isBcrypt = (hash: string): boolean => {
  const [, cost = ""] = bcrypt.exec(hash) ?? [];
  return cost >= "04" && cost <= "14";
};

const isBetween = (value: number, minimum: number, maximum: number): boolean =>
  Number.between(value, { minimum, maximum });

/** Whoever signs in waits for the work that a hash asks for, and the machine does it for every guess. */
const isBearable = ({ algorithm, hash, salt }: Password.PasswordHash): boolean =>
  salt.length >= 8 &&
  isBetween(hash.length, 16, 64) &&
  (algorithm._tag === "Argon2id"
    ? isBetween(algorithm.parallelism, 1, 16) &&
      isBetween(algorithm.passes, 1, 10) &&
      isBetween(algorithm.memory, 8 * algorithm.parallelism, 262_144)
    : isBetween(algorithm.iterations, 1, 2_000_000));

/** Whether a hash from another system is one by which its owner can sign in here. */
export const isUsable = (hash: string): Effect.Effect<boolean> =>
  isBcrypt(hash)
    ? Effect.succeed(true)
    : Password.decode(hash).pipe(
        Effect.map(isBearable),
        Effect.orElseSucceed(() => false),
      );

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
    /** Whether a hash was made in another way or with other costs than new ones are. */
    readonly isOutdated: (hash: string) => Effect.Effect<boolean>;
  }
>()("wsctl/server/security/Passwords") {
  static readonly layerOf = (algorithm: Parameters<typeof Password.layer>[0]["algorithm"]) =>
    Layer.effect(
      this,
      Effect.gen(function* () {
        const password = yield* Password.Password;
        const slots = yield* Semaphore.make(Math.max(2, navigator.hardwareConcurrency));
        const decoy = yield* password.hash("nobody has this password");
        const matches = (text: Redacted.Redacted, hash: string) =>
          isBcrypt(hash)
            ? // Such a hash is found out sooner than others. With the decoy beside it, the time does not tell that it is one.
              Effect.map(
                Effect.all([Effect.promise(() => compare(Redacted.value(text), hash)), password.verify(text, decoy)], {
                  concurrency: 2,
                }),
                ([isRight]) => isRight,
              )
            : password.verify(text, hash);
        return Passwords.of({
          hash: (text) =>
            password.hash(text).pipe(Semaphore.withPermit(slots), Effect.orDie, Effect.withSpan("Passwords.hash")),
          verify: (text, hash) =>
            matches(
              text,
              Option.getOrElse(hash, () => decoy),
            ).pipe(
              Semaphore.withPermit(slots),
              Effect.map((isRight) => isRight && Option.isSome(hash)),
              Effect.orDie,
              Effect.withSpan("Passwords.verify"),
            ),
          isOutdated: (hash) => (isBcrypt(hash) ? Effect.succeed(true) : Effect.orDie(password.needsRehash(hash))),
        });
      }),
    ).pipe(Layer.provide(Password.layer({ algorithm })));

  static readonly layer = this.layerOf(Kdf.argon2id({ memory: 65_536, passes: 3, parallelism: 2 }));
}
