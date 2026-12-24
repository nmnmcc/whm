/**
 * Letting somebody in who has shown the first thing of their sign-in and has
 * lost the second. Their browser shows a number. Whoever may let them in sees
 * three and picks that one, so that nobody lets in a stranger by pressing what
 * happens to appear.
 */
import { Schema } from "effect";

import { LetInId } from "./Ids.ts";
import { Device } from "./Sessions.ts";
import { Email, Line } from "./Text.ts";
import { HeardPin } from "./Users.ts";

/** One of two digits, which is told on the phone without a mistake. */
export const LetInNumber = Schema.Int.check(Schema.isBetween({ minimum: 10, maximum: 99 }));

/** What somebody can do who has lost the second step, once they have shown the first. */
export const Recovery = Schema.Struct({
  email: Email,
  /** What the browser shows while it waits to be let in. */
  waiting: Schema.NullOr(
    Schema.Struct({ number: LetInNumber, expiresAt: Schema.DateTimeUtc, isLetIn: Schema.Boolean }),
  ),
  /** Where they are signed in and can let this browser in by themselves. Staff cannot. */
  devices: Schema.Array(Schema.Struct({ device: Device, seenAt: Schema.DateTimeUtc })),
  /** The colleagues who are there and may let them in. Customers have none. */
  colleagues: Schema.Array(Schema.Struct({ name: Line, seenAt: Schema.DateTimeUtc })),
  /** When the password alone will be enough, if staff have seen to that. */
  secondStepsEndAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type Recovery = typeof Recovery.Type;

/** A browser that waits to be let in. */
export const LetIn = Schema.Struct({
  id: LetInId,
  device: Device,
  /** The address from which it asks. */
  ip: Schema.String,
  createdAt: Schema.DateTimeUtc,
  expiresAt: Schema.DateTimeUtc,
  /** One of them is the number that the browser shows. */
  numbers: Schema.Array(LetInNumber),
});
export type LetIn = typeof LetIn.Type;

/** The same of a colleague, with what tells whether it is them, and what they lose by it. */
export const ColleagueLetIn = Schema.Struct({
  ...LetIn.fields,
  /** Where they have signed in the last time before. */
  before: Schema.NullOr(Schema.Struct({ device: Device, ip: Schema.String, createdAt: Schema.DateTimeUtc })),
  /** How many second steps are taken away: the passkeys, and the authenticator. */
  secondSteps: Schema.Int,
  /** In how many places they are signed out. */
  sessions: Schema.Int,
});
export type ColleagueLetIn = typeof ColleagueLetIn.Type;

/** The number that the browser shows, or `null` to refuse it. */
export const LetInAnswer = Schema.Struct({ number: Schema.NullOr(LetInNumber) });

/** Whether the browser was let in. A wrong number refuses it, and it has to begin anew. */
export const LetInVerdict = Schema.Struct({ isLetIn: Schema.Boolean });

/** Whose second steps end, and when. */
export const SecondStepsEnd = Schema.Struct({ email: Email, endsAt: Schema.DateTimeUtc });

/** Why staff take the second steps of somebody away, and how sure they are who has asked for that. */
export const SecondStepsRemoval = Schema.Struct({
  /** What was said on the phone. Without a PIN, they end a day later. */
  pin: Schema.NullOr(HeardPin.fields.pin),
  reason: Line,
});
export type SecondStepsRemoval = typeof SecondStepsRemoval.Type;
