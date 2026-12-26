/** When the pages for customers are closed: once by plan, or at once, until an end or until somebody opens them. */
import { DateTime, Schema } from "effect";

import { SiteClosingId } from "./Ids.ts";
import { fitting } from "./Problem.ts";
import { Email, WebAddress } from "./Text.ts";
import { FoundText, TranslatedNotes } from "./Translated.ts";

const terms = {
  /** When it ends. Without that the pages stay closed until somebody opens them. */
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How many hours before its beginning the pages announce it, up to 30 days. With 0 they do not. */
  announcedFor: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 720 })),
  /** What visitors read in the meantime. */
  text: TranslatedNotes,
  /** Where everyone is sent in the meantime instead, if anywhere. */
  url: Schema.NullOr(WebAddress),
};

export const SiteClosingInput = Schema.Struct({
  /** When it begins. Without that it begins at once, as it does for a moment that is over. */
  startsAt: Schema.NullOr(Schema.DateTimeUtc),
  ...terms,
}).check(
  fitting(
    "endsAt",
    "end_after_start",
    ({ endsAt, startsAt }) => endsAt === null || startsAt === null || DateTime.isLessThan(startsAt, endsAt),
  ),
);
export type SiteClosingInput = typeof SiteClosingInput.Type;

export const SiteClosingView = Schema.Struct({
  id: SiteClosingId,
  startsAt: Schema.DateTimeUtc,
  ...terms,
  /** The colleague who planned it or changed it last, as long as they are there. */
  by: Schema.NullOr(Schema.String),
});
export type SiteClosingView = typeof SiteClosingView.Type;

/** The pages for customers: what is planned for them, and when they were closed. */
export const SiteClosings = Schema.Struct({
  /** Whether customers find them closed now. */
  isClosed: Schema.Boolean,
  /** The one that has not ended. There is never more than one. */
  next: Schema.NullOr(SiteClosingView),
  /** Those that are over, the latest first, up to 20. */
  past: Schema.Array(SiteClosingView),
});
export type SiteClosings = typeof SiteClosings.Type;

const notice = {
  endsAt: Schema.NullOr(Schema.DateTimeUtc),
  text: Schema.NullOr(FoundText),
};

/** What someone reads who finds the pages closed. */
export const SiteClosedNotice = Schema.Struct({
  ...notice,
  /** Nobody knows before the installation is set up, as its pages were never open. */
  startsAt: Schema.NullOr(Schema.DateTimeUtc),
  /** By which the company can be reached in the meantime. */
  email: Schema.NullOr(Email),
});
export type SiteClosedNotice = typeof SiteClosedNotice.Type;

/** What the pages say before they are closed. */
export const SiteClosingNotice = Schema.Struct({ ...notice, startsAt: Schema.DateTimeUtc });
export type SiteClosingNotice = typeof SiteClosingNotice.Type;
