/** The administrators, what they may do, and the keys of the programs that act for them. */
import { DateTime, Duration, Schema } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { AdminId, ApiKeyId, DepartmentId, PortraitId, RoleId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Network } from "./Network.ts";
import { Permission } from "./Permission.ts";
import { Email, Line, Notes, ZoneName } from "./Text.ts";
import { AfterAnswer, DigestHour, NoticeWays, QueueKind } from "./Vocabulary.ts";

export const RoleInput = Schema.Struct({
  name: Line,
  permissions: Schema.Array(Permission),
  /** What does not wait for them on their workbench, although they may see it, as others do that work. */
  leavesOut: Schema.Array(QueueKind).check(Schema.isUnique()),
});
export type RoleInput = typeof RoleInput.Type;

export const RoleView = Schema.Struct({
  ...RoleInput.fields,
  id: RoleId,
  /** Who has it. */
  admins: Schema.Array(Schema.Struct({ id: AdminId, name: Schema.String })),
  /** How many API keys they have. */
  keys: Schema.Int,
});
export type RoleView = typeof RoleView.Type;

/** What administrators say about themselves. */
export const StaffProfile = Schema.Struct({
  name: Line,
  language: Language,
  timeZone: Schema.NullOr(ZoneName),
  /** What they want mails about: `now` for each at once, `digest` for one mail a day, and nothing about what is not named. */
  notices: NoticeWays,
});
export type StaffProfile = typeof StaffProfile.Type;

/** The same with how they work on tickets. */
export const OwnProfile = Schema.Struct({
  ...StaffProfile.fields,
  /** At which hour of their day the mail comes that gathers those of the day. */
  digestHour: DigestHour,
  /** What stands below each of their answers. */
  signature: Notes,
  afterAnswer: AfterAnswer,
});
export type OwnProfile = typeof OwnProfile.Type;

/** An administrator who was there a moment ago. */
export const Present = Schema.Struct({ id: AdminId, name: Schema.String, seenAt: Schema.DateTimeUtc });
export type Present = typeof Present.Type;

const duties = { roleId: RoleId, departments: Schema.Array(DepartmentId) };

/** Accounts for some colleagues. Each of them gets a link, and says with it what they are called and how they sign in. */
export const Invitations = Schema.Struct({
  emails: Schema.Array(Email).check(Schema.isMinLength(1), Schema.isMaxLength(20), Schema.isUnique()),
  ...duties,
  language: Language,
  /** For how many days the links are good. */
  days: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 30 })),
});
export type Invitations = typeof Invitations.Type;

export const AdminInput = Schema.Struct({ ...StaffProfile.fields, email: Email, ...duties });
export type AdminInput = typeof AdminInput.Type;

/** What colleagues work on, as far as others go on with it once they are gone. */
export const WorkKind = Schema.Literals(["tickets", "todos", "projects", "waiting"]);
export type WorkKind = typeof WorkKind.Type;

/**
 * Who goes on with the work of a colleague: open tickets with the rules that give them some, to-dos, open projects with
 * the tasks in them, and what else waits for the staff. With null it waits for whoever takes it.
 */
export const Heirs = Schema.Struct({
  tickets: Schema.NullOr(AdminId),
  todos: Schema.NullOr(AdminId),
  projects: Schema.NullOr(AdminId),
  waiting: Schema.NullOr(AdminId),
});
export type Heirs = typeof Heirs.Type;

/** What becomes of what a colleague had. */
export const Departure = Schema.Struct({
  heirs: Heirs,
  /** Whether their API keys are deleted. If not, the keys rest, and work again once the colleague is back. */
  removesKeys: Schema.Boolean,
});
export type Departure = typeof Departure.Type;

export const Leaving = Schema.Struct({
  /** When the colleague leaves. With null or a moment that is over they do so now. */
  at: Schema.NullOr(Schema.DateTimeUtc),
  ...Departure.fields,
});
export type Leaving = typeof Leaving.Type;

export const AdminView = Schema.Struct({
  ...AdminInput.fields,
  id: AdminId,
  role: Schema.String,
  /** Whether nobody gets in with the account. What they have written keeps their name. */
  disabled: Schema.Boolean,
  /** When that is to be so, if it is planned. */
  leavesAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Until when the link is good with which they join, if there is one. */
  invitedUntil: Schema.NullOr(Schema.DateTimeUtc),
  /** Whether they have something to sign in with, or were only invited. */
  hasJoined: Schema.Boolean,
  /** Whether they show more than the password to sign in. */
  isTwoStep: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
  picture: Schema.NullOr(PortraitId),
});
export type AdminView = typeof AdminView.Type;

/** The same with how much hangs on them. */
export const AdminDetail = Schema.Struct({
  ...AdminView.fields,
  /** On how much they work. */
  work: Schema.Record(WorkKind, Schema.Int),
  /** How many API keys act for them. */
  keys: Schema.Int,
  /** What becomes of it when they leave, if that is planned. */
  departure: Schema.NullOr(Departure),
});
export type AdminDetail = typeof AdminDetail.Type;

/** As which role somebody wants to look at everything. */
export const RoleLook = Schema.Struct({ roleId: RoleId });

/** For how many days a key can be made. */
export const KeyDays = Schema.Literals([30, 90, 365]);

const about = {
  description: Line,
  /** What it may do at most, where `all` is everything that its owner may. It never may what its owner may not. */
  permissions: Schema.Array(Permission).check(Schema.isMinLength(1)),
  /** Where the key may be used from; without any from everywhere. */
  networks: Schema.Array(Network).check(Schema.isMaxLength(50)),
};

export const ApiKeyInput = Schema.Struct({
  ...about,
  /** For how many days it works. With null it does until somebody removes it. */
  days: Schema.NullOr(KeyDays),
});
export type ApiKeyInput = typeof ApiKeyInput.Type;

/**
 * What a key looks like, so that whoever looks for leaked secrets finds it: a beginning that nothing else has, 32 random
 * bytes in Base64 for addresses, and the CRC-32 of those 43 characters in base 62.
 */
export const keyShape = /^wsctl_[A-Za-z0-9_-]{43}[A-Za-z0-9]{6}$/;

/** A new key, which is told only once. */
export const ApiKeySecret = Schema.Struct({
  id: ApiKeyId,
  key: Schema.Redacted(Schema.String.check(Schema.isPattern(keyShape))),
});
export type ApiKeySecret = typeof ApiKeySecret.Type;

/** A call of a program: when, from where, and with which status it was answered. */
export const KeyUse = Schema.Struct({ at: Schema.DateTimeUtc, from: Schema.String, status: Schema.Int });
export type KeyUse = typeof KeyUse.Type;

/** What a program did with its key on a day. */
export const KeyDay = Schema.Struct({
  day: CalendarDate,
  calls: Schema.Int,
  /** How many of them were not answered as asked, with a status of 400 or more. */
  refused: Schema.Int,
  /** How long all of them took together, in milliseconds. */
  took: Schema.Int,
});
export type KeyDay = typeof KeyDay.Type;

/** So many days are told of, today among them. */
export const toldDays = 14;

export const ApiKeyView = Schema.Struct({
  ...about,
  id: ApiKeyId,
  admin: Schema.Struct({ id: AdminId, name: Schema.String }),
  /** Its last four characters, by which whoever has it finds it here. */
  ending: Schema.String,
  createdAt: Schema.DateTimeUtc,
  /** From when on it does nothing any more, if it has an end. */
  expiresAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Whether another key was made to take its place. */
  isReplaced: Schema.Boolean,
  /** The last call that was made with it. It is known some seconds later. */
  lastUse: Schema.NullOr(KeyUse),
  /** The last 14 days, of which today is the last. */
  days: Schema.NonEmptyArray(KeyDay),
});
export type ApiKeyView = typeof ApiKeyView.Type;

/** The keys that one looks for: those that end within 30 days, or that nobody has used for as long. */
export const KeyFilter = Schema.Literals(["ending", "unused"]);
export type KeyFilter = typeof KeyFilter.Type;

/** What takes the place of a key: another one with the same rights, while the one before works on for some days. */
export const KeyReplacement = Schema.Struct({
  /** For how many days the key works on that is replaced, unless it ends sooner. With 0 it ends at once. */
  days: Schema.Literals([0, 1, 7, 30]),
});
export type KeyReplacement = typeof KeyReplacement.Type;

/** For so long before its end a key is said to end soon, which is time to put another one in its place. */
export const soon = Duration.days(7);

/** How it stands with a key that works until then. */
export const keyStateAt = (now: DateTime.Utc, expiresAt: DateTime.Utc | null): "valid" | "expiring" | "expired" =>
  expiresAt === null || DateTime.isGreaterThan(expiresAt, DateTime.addDuration(now, soon))
    ? "valid"
    : DateTime.isGreaterThan(expiresAt, now)
      ? "expiring"
      : "expired";
