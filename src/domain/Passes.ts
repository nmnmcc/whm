/**
 * Passes with which somebody else gets into the control panel of a website for a while, such as whoever works on it. They
 * need no account for that, and learn no password.
 */
import { Schema } from "effect";

import { PassId } from "./Ids.ts";
import { Shortcut } from "./Modules.ts";
import { ServiceName } from "./Reference.ts";
import { Email } from "./Text.ts";

/** For how many hours a pass can be good. */
export const PassHours = Schema.Literals([1, 8, 24, 72, 168]);
export type PassHours = typeof PassHours.Type;

export const PassInput = Schema.Struct({
  /** Who gets the link to sign in with, in a mail. */
  email: Email,
  hours: PassHours,
});
export type PassInput = typeof PassInput.Type;

/** A pass as whoever has the website sees it. */
export const Pass = Schema.Struct({
  id: PassId,
  email: Email,
  from: Schema.DateTimeUtc,
  /** When it ends, or ended if it was taken back. */
  until: Schema.DateTimeUtc,
  /** How often somebody has signed in with it. */
  uses: Schema.Int,
  /** Whether it still lets somebody in. */
  isOpen: Schema.Boolean,
});
export type Pass = typeof Pass.Type;

/** What whoever has the link of a pass gets into. */
export const PassView = Schema.Struct({
  service: ServiceName,
  /** The name of the account from which they have it. */
  customer: Schema.String,
  until: Schema.DateTimeUtc,
  /** The parts of the panel that they can open directly. */
  shortcuts: Schema.Array(Shortcut),
});
export type PassView = typeof PassView.Type;
