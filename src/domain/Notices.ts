/** What an administrator is told wherever they are: where colleagues have named them, what they watch, and wsctl itself. */
import { Schema, Struct } from "effect";

import { DailyRun } from "./DailyWork.ts";
import { ActivityId, AdminId, LetInId, MentionId } from "./Ids.ts";
import { ActivityEntry } from "./Logs.ts";
import { MentionPlace } from "./Mentions.ts";
import { NewRelease } from "./Releases.ts";
import { Hit } from "./Search.ts";
import { Line } from "./Text.ts";

const told = {
  createdAt: Schema.DateTimeUtc,
  /** Whether it came after they have last read what they are told. */
  isUnread: Schema.Boolean,
};

export const Notice = Schema.TaggedUnion({
  /** Somebody has named them with an `@` in what the staff write to each other. */
  Mention: {
    id: MentionId,
    place: MentionPlace,
    /** Who wrote it. Missing if a rule did, or somebody who is not there any more. */
    author: Schema.NullOr(Schema.String),
    /** How it begins, without the marks of Markdown. */
    text: Schema.String,
    ...told,
  },
  /** Something was done to a record that they watch, by somebody else. */
  Watched: {
    id: ActivityId,
    record: Hit,
    ...Struct.pick(ActivityEntry.fields, ["activity", "actor", "name", "program"]),
    ...told,
  },
  /** A colleague has lost the second step and waits to be let in. It is told as long as they wait. */
  LettingIn: { id: LetInId, admin: Schema.Struct({ id: AdminId, name: Schema.String }), ...told },
  /** All of the daily work was done. */
  DailyWork: { run: DailyRun, took: Schema.DurationFromMillis, ...told },
  /** A newer release of wsctl is out. */
  Release: { release: NewRelease, ...told },
});
export type Notice = typeof Notice.Type;

/** Up to where somebody has read. A release has no place among the rest, as it is found later than it came out. */
export const Reading = Schema.Struct({
  until: Schema.DateTimeUtc,
  /** The version of the release that they were told of. */
  release: Schema.NullOr(Line),
});
export type Reading = typeof Reading.Type;
