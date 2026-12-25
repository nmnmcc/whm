/**
 * The people who sign in on the side of customers. An account belongs to one
 * of them, and its owner can let others in. So someone can get into several
 * accounts, or for the time being into none, with one address and password.
 */
import { Schema } from "effect";

import { Rights } from "./ContactRights.ts";
import { LinkToken } from "./Credentials.ts";
import { CustomerId, UserId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Money } from "./Money.ts";
import { NewPassword } from "./Password.ts";
import { Device } from "./Sessions.ts";
import { Email, Line, OptionalLine } from "./Text.ts";
import { AccountMailKind } from "./Vocabulary.ts";

/** What people say about themselves, apart from any account. */
export const UserProfile = Schema.Struct({
  name: Line,
  /** In which they read the pages, and the mails that are for them alone. */
  language: Language,
});
export type UserProfile = typeof UserProfile.Type;

/** An account that someone gets into. */
export const Membership = Schema.Struct({
  id: CustomerId,
  name: Schema.String,
  company: Schema.String,
  isOwner: Schema.Boolean,
  /** Whether the account lets them in only with a second step, which they have not set up. */
  needsSecondStep: Schema.Boolean,
});
export type Membership = typeof Membership.Type;

/** The same for whoever gets into it, with what waits there. Of what they may not see there nothing is said. */
export const OwnMembership = Schema.Struct({
  ...Membership.fields,
  /** The name of whoever owns it. */
  owner: Schema.NullOr(Schema.String),
  /** What they may do there, if it is not their own. */
  rights: Schema.NullOr(Rights),
  /** How many services there are that have not ended. */
  services: Schema.NullOr(Schema.Int),
  unpaid: Schema.NullOr(Schema.Struct({ count: Schema.Int, overdue: Schema.Int, amount: Money })),
  /** How many quotes wait for an answer. */
  quotes: Schema.NullOr(Schema.Int),
  /** When they came into it last. */
  enteredAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type OwnMembership = typeof OwnMembership.Type;

/** What becomes of the mails that somebody gets when they leave an account. */
export const Leaving = Schema.Struct({
  /** The kinds that nobody else gets. They go to the address of the account from then on. */
  kinds: Schema.Array(AccountMailKind),
  /** The address of the account. It is null, and no kind is named, as long as the second step is missing that is needed there. */
  email: Schema.NullOr(Email),
});
export type Leaving = typeof Leaving.Type;

/** What whoever has the link of an invitation learns of it. */
export const InvitationView = Schema.Struct({
  /** The name of the account, and of its company if it has one. */
  account: Schema.String,
  company: Schema.String,
  /** The name of whoever is invited, if it is known. */
  name: Schema.NullOr(Schema.String),
  email: Email,
  language: Language,
});

/** What someone fills in who follows an invitation and has not signed in here before. They sign in with the address that was invited. */
export const InvitationAnswer = Schema.Struct({
  ...UserProfile.fields,
  token: LinkToken,
  password: NewPassword,
});
export type InvitationAnswer = typeof InvitationAnswer.Type;

/** What staff change. */
export const UserEdit = Schema.Struct({ ...UserProfile.fields, email: Email });
export type UserEdit = typeof UserEdit.Type;

/** A line in the list of people. */
export const UserEntry = Schema.Struct({
  ...UserEdit.fields,
  id: UserId,
  isVerified: Schema.Boolean,
  hasPassword: Schema.Boolean,
  /** Whether they show more than the password to sign in. */
  isTwoStep: Schema.Boolean,
  createdAt: Schema.DateTimeUtc,
  lastLoginAt: Schema.NullOr(Schema.DateTimeUtc),
  /** From where they signed in then. */
  lastLoginIp: Schema.String,
});
export type UserEntry = typeof UserEntry.Type;

export const UserView = Schema.Struct({
  ...UserEntry.fields,
  accounts: Schema.Array(Membership),
  /** The services with which they sign in. */
  signInWith: Schema.Array(Schema.String),
  /** When the password alone will be enough, if staff have seen to that. */
  secondStepsEndAt: Schema.NullOr(Schema.DateTimeUtc),
});
export type UserView = typeof UserView.Type;

export const UserFilter = Schema.Struct({
  /** Part of a name or an address. */
  search: Schema.optionalKey(OptionalLine),
  before: Schema.optionalKey(UserId),
});
export type UserFilter = typeof UserFilter.Type;

/** What a program of the operator asks for to let someone in whom it knows already. */
export const EntryRequest = Schema.Struct({
  /** The page where they arrive, such as `/invoices`. It is the first one if none is named. */
  to: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(2000))),
  /** Who comes in. It is the owner of the account if nobody is named. */
  userId: Schema.optionalKey(UserId),
});
export type EntryRequest = typeof EntryRequest.Type;

/** A link that signs someone in. It works once, and only for some minutes. */
export const EntryLink = Schema.Struct({
  url: Schema.Redacted(Schema.String),
  expiresAt: Schema.DateTimeUtc,
});

/** Why a link that signs someone in does not do so any more. */
export const EntryLinkEnd = Schema.Struct({
  /** When it was used, or else when its time was over. */
  at: Schema.DateTimeUtc,
  /** With what it was used, if it was. */
  usedWith: Schema.NullOr(Device),
});
export type EntryLinkEnd = typeof EntryLinkEnd.Type;

/** What someone says on the phone to show who they are. */
export const PhonePin = Schema.Struct({ pin: Schema.Redacted(Schema.String) });

/** What somebody has said on the phone, as staff have heard it. */
export const HeardPin = Schema.Struct({ pin: Schema.Redacted(Schema.String.check(Schema.isMaxLength(20))) });

export const PinVerdict = Schema.Struct({ isRight: Schema.Boolean });
