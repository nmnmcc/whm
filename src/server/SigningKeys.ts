/**
 * The keys with which wsctl signs who somebody is, for other programs of the
 * operator. Each is replaced after a while, so that one that has leaked with a
 * backup is of use for a while only. What a key does follows from its age
 * alone: a new one is shown to the programs for a day before anything is signed
 * with it, as they may keep the list for that long, and an old one is shown for
 * as long as somebody can have what it has signed.
 */
import { inArray } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Option, pipe, Redacted, Schema, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { Jwk } from "effect/jose";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { audit, known, first } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const { signingKeys } = tables;

export const algorithm = "RS256";

/** How old the newest key becomes before it gets a successor. */
const life = Duration.days(90);
/** How long programs may keep the list of the keys before they ask again. */
const kept = Duration.days(1);
/** By then a key signs, and nothing is good any more that the one before it has signed. */
const settled = Duration.days(3);

const PrivateText = Schema.fromJsonString(Jwk.PrivateJwk);

const make = Effect.gen(function* () {
  const writer = yield* Writer;
  const kid = Base64Url.encode(yield* SecureRandom.SecureRandom.use((random) => random.randomBytes(16)));
  const { privateKey, publicKey } = yield* Effect.orDie(Jwk.generateKeyPair({ algorithm, kid }));
  const text = yield* Effect.orDie(Schema.encodeEffect(PrivateText)(Redacted.value(privateKey)));
  const sealed = yield* Vault.use((vault) => vault.seal("signing", Redacted.make(text)));
  const createdAt = yield* DateTime.now;
  return yield* known(first(writer.insert(signingKeys).values({ kid, publicKey, sealed, createdAt }).returning()));
});

const all = Database.use(({ read }) => read.query.signingKeys.findMany({ orderBy: { createdAt: "desc" } }));

/**
 * The keys as they have to be now, the newest first: with a successor, if it is time for one, and without those that are
 * done. Whoever does this at the same moment makes one more, which harms nobody.
 */
const upToDate = Effect.gen(function* () {
  const writer = yield* Writer;
  const now = yield* DateTime.now;
  const isFor =
    (age: Duration.Duration) =>
    ({ createdAt }: { readonly createdAt: DateTime.Utc }) =>
      DateTime.isLessThanOrEqualTo(createdAt, DateTime.subtractDuration(now, age));
  const before = yield* all;
  const keys = Array.every(before, isFor(life)) ? [yield* make, ...before] : before;
  const done = pipe(
    Array.findFirstIndex(keys, isFor(settled)),
    Option.match({ onNone: () => [], onSome: (index) => Array.drop(keys, index + 1) }),
  );
  if (Array.isReadonlyArrayNonEmpty(done)) {
    yield* writer.delete(signingKeys).where(inArray(signingKeys.kid, Array.map(done, Struct.get("kid"))));
  }
  const signing = Option.orElse(Array.findFirst(keys, isFor(kept)), () => Array.last(keys));
  return yield* Effect.orDie(Effect.fromOption(signing));
});

/** Sees to it that there is a key which programs can learn of before anything is signed with it. */
export const prepare = Effect.asVoid(upToDate);

/** The key to sign with now. */
export const signing = Effect.gen(function* () {
  const { sealed } = yield* upToDate;
  const text = yield* Vault.use((vault) => vault.open("signing", sealed));
  const jwk = yield* Effect.orDie(Schema.decodeEffect(PrivateText)(Redacted.value(text)));
  return yield* Effect.orDie(Jwk.importPrivate(Redacted.make(jwk), algorithm));
});

/** What programs check the signatures of wsctl with. */
export const published = Effect.map(all, (keys) => ({ keys: Array.map(keys, Struct.get("publicKey")) }));

/** Puts a new key into the place of all others at once, as somebody else may have them. What they have signed is good no more. */
export const replace = Effect.gen(function* () {
  const writer = yield* Writer;
  yield* writer.delete(signingKeys);
  yield* make;
  yield* audit({ _tag: "SigningKeyReplaced" });
}).pipe(Effect.withSpan("SigningKeys.replace"));
