/**
 * With what somebody comes to sign in. A browser keeps a sealed note of who has
 * signed in with it before, so that people can be told when they, or somebody
 * in their place, sign in with another one. The note lets nobody in: without
 * it there is a mail, and no more than that.
 */
import { Array, Context, DateTime, Effect, Option, Predicate, Redacted, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import type { Person } from "#domain/Person";
import { type Device, deviceOf } from "#domain/Sessions";

import type { Login } from "./Logins.ts";
import { Vault } from "./security/Vault.ts";

/** Who has signed in with a browser, by their ID, and when they did so last. */
const Visit = Schema.Struct({ id: Schema.String, at: Schema.DateTimeUtcFromString });

interface Arriving {
  readonly device: Device;
  /** Who has signed in with the same browser before. */
  readonly before: ReadonlyArray<typeof Visit.Type>;
}

/** What comes from no browser says nothing of itself. */
export const Arrival = Context.Reference<Arriving>("wsctl/server/Arrival", {
  defaultValue: () => ({ device: deviceOf(""), before: [] }),
});

/** Whether somebody has signed in with the browser before. */
export const hasSeen = ({ before }: Arriving, { id }: Person) => Array.some(before, (visit) => visit.id === id);

/**
 * Whether a browser is one of those with which somebody signs in. The address may have been that of somebody else before
 * it was shown to be theirs, who has used it as well. So only what came after that counts.
 */
export const isOf = ({ before }: Arriving, { person, verifiedAt }: Pick<Login, "person" | "verifiedAt">) =>
  Array.some(
    before,
    ({ at, id }) =>
      id === person.id &&
      (person._tag === "Admin" || (Predicate.isNotNull(verifiedAt) && DateTime.isGreaterThanOrEqualTo(at, verifiedAt))),
  );

/** So many people share a browser at most. After that, those are forgotten who signed in first. */
const most = 20;

const Note = Schema.fromJsonString(Schema.Array(Visit));

/** Reads what a browser sends along: what it says of itself, and its note, if it has one. */
export const read = Effect.fnUntraced(function* (userAgent: string, note: Redacted.Redacted) {
  const sealed = Option.filter(Result.getSuccess(Base64Url.decode(Redacted.value(note))), (bytes) => bytes.length > 0);
  const opened = Option.isNone(sealed)
    ? Option.none()
    : yield* Vault.use((vault) => vault.tryOpen("known", sealed.value));
  const before = Option.flatMap(opened, (text) => Schema.decodeOption(Note)(Redacted.value(text)));
  return { device: deviceOf(userAgent), before: Option.getOrElse(before, () => []) };
});

/** The note of a browser with which somebody has signed in now. */
export const noted = Effect.fnUntraced(function* ({ before }: Arriving, { id }: Person) {
  const at = yield* DateTime.now;
  const others = Array.filter(before, (visit) => visit.id !== id);
  const text = yield* Effect.orDie(Schema.encodeEffect(Note)(Array.takeRight([...others, { id, at }], most)));
  return Redacted.make(Base64Url.encode(yield* Vault.use((vault) => vault.seal("known", Redacted.make(text)))));
});
