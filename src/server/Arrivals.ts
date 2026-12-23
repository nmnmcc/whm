/**
 * With what somebody comes to sign in. A browser keeps a sealed note of who has
 * signed in with it before, so that people can be told when they, or somebody
 * in their place, sign in with another one. The note lets nobody in: without
 * it there is a mail, and no more than that.
 */
import { Array, Context, Effect, Option, Redacted, Result, Schema } from "effect";
import { Base64Url } from "effect/encoding";

import type { Person } from "#domain/Person";
import { type Device, deviceOf } from "#domain/Sessions";

import { Vault } from "./security/Vault.ts";

interface Arriving {
  readonly device: Device;
  /** Who has signed in with the same browser before, by their IDs. */
  readonly before: ReadonlyArray<string>;
}

/** What comes from no browser says nothing of itself. */
export const Arrival = Context.Reference<Arriving>("wsctl/server/Arrival", {
  defaultValue: () => ({ device: deviceOf(""), before: [] }),
});

/** So many people share a browser at most. After that, those are forgotten who signed in first. */
const most = 20;

const Note = Schema.fromJsonString(Schema.Array(Schema.String));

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
  const text = yield* Effect.orDie(Schema.encodeEffect(Note)(Array.takeRight(Array.dedupe([...before, id]), most)));
  return Redacted.make(Base64Url.encode(yield* Vault.use((vault) => vault.seal("known", Redacted.make(text)))));
});
