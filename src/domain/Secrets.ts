/** Secrets by which a program and wsctl know each other, and how one takes the place of another. */
import { Schema } from "effect";

import { SecretId } from "./Ids.ts";

/** What takes the place of a secret: a new one, while the one before works on for some days. */
export const Replacement = Schema.Struct({
  /** For how many days the former secret works on, unless it ends sooner. With 0 it ends at once. */
  days: Schema.Literals([0, 1, 7, 30]),
});
export type Replacement = typeof Replacement.Type;

/** A secret that works, without the secret itself. */
export const SecretView = Schema.Struct({
  id: SecretId,
  createdAt: Schema.DateTimeUtc,
  /** The administrator who had it made. Missing if a program did, or if they are gone. */
  createdBy: Schema.NullOr(Schema.String),
  /** When the program showed it the last time. Of a secret with which wsctl signs nobody knows. */
  lastUsedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When it ends, once another one has taken its place. */
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type SecretView = typeof SecretView.Type;
