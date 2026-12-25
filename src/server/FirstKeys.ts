/** With what somebody new signs in from then on: a password, or a passkey that their device has made. */
import { Effect, Option } from "effect";

import type { FirstKey } from "#domain/Credentials";
import type { Language } from "#domain/Language";
import type { Person } from "#domain/Person";

import { Actor, asThemselves, columns } from "./Actor.ts";
import * as NewPasswords from "./NewPasswords.ts";
import * as SecondSteps from "./SecondSteps.ts";

/** What is kept of a password, and nothing for whoever has a passkey. */
export const hashOf = (key: FirstKey) =>
  "password" in key ? NewPasswords.hash(key.password, Option.none()) : Effect.succeed(null);

/** Keeps the passkey of somebody who has just been written down. Answers recovery codes for the day on which it is lost. */
export const keep = Effect.fn("FirstKeys.keep")(function* (person: Person, key: FirstKey, language: Language) {
  if ("password" in key) return [];
  const { ip } = columns(yield* Actor);
  return yield* SecondSteps.keepFirstPasskey(person, language, key.passkey).pipe(asThemselves(person, ip));
});
