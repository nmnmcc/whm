/** Everything outside that wsctl works with, as one list: what it is, whether it works, and how that went lately. */
import { Schema, Struct } from "effect";

import { ApplicationView, SignInsThere } from "./Applications.ts";
import { addDays, CalendarDate, isAfter } from "./CalendarDate.ts";
import { Channel, HookView } from "./Hooks.ts";
import { ProviderView } from "./Identities.ts";
import { ApplicationId, HookId, IdentityProviderId, MailAccountId } from "./Ids.ts";
import { MailAccountView, MailServiceName, SenderRecord } from "./MailAccounts.ts";
import { AccountKind, AccountView, ModuleName, Words } from "./Modules.ts";
import { ProviderKind } from "./Vocabulary.ts";

/** One of them, by what it is. */
export const Connection = Schema.TaggedUnion({
  /** An account at a payment provider, a registrar, a tax authority or an access point. */
  Module: { kind: AccountKind, name: ModuleName },
  Mail: { id: MailAccountId },
  /** A program, a channel or a mailbox that is told of what happens. */
  Hook: { id: HookId },
  /** A service with whose accounts people sign in. */
  SignIn: { id: IdentityProviderId },
  /** A program of the operator in which people sign in with their sign-in here. */
  Application: { id: ApplicationId },
});
export type Connection = typeof Connection.Type;

/** A connection as one word, by which it is told from all others. */
export const keyOf = (connection: Connection): string =>
  connection._tag === "Module" ? `${connection.kind}:${connection.name}` : `${connection._tag}:${connection.id}`;

/** What people know them by, in the order of the list. */
export const ConnectionKind = Schema.Literals([
  "gateway",
  "registrar",
  "mail",
  "hook",
  "signIn",
  "accessPoint",
  "authority",
] satisfies ReadonlyArray<AccountKind | "mail" | "hook" | "signIn">);
export type ConnectionKind = typeof ConnectionKind.Type;

const kinds = { Mail: "mail", Hook: "hook", SignIn: "signIn", Application: "signIn" } as const;

export const kindOf = (connection: Connection): ConnectionKind =>
  connection._tag === "Module" ? connection.kind : kinds[connection._tag];

export const ConnectionState = Schema.Literals([
  "good",
  /** It did not answer the last time, or did not pass the last test, and nothing has gone well since. */
  "failing",
  /** It works, and yet its secret is over within two weeks, or was to be over by now. */
  "ending",
  /** Somebody has to give their consent at the service first. */
  "waits",
  "off",
]);
export type ConnectionState = typeof ConnectionState.Type;

/** For how many days the list says how it went, and the page of one connection. */
export const daysShown = { inList: 14, onPage: 30 } as const;

/**
 * How a day went: how often the other system did its part when it was called, tested or sent something, and how often it
 * did not. A refusal is an answer too, such as that a card is declined.
 */
export const ConnectionDay = Schema.Struct({ day: CalendarDate, worked: Schema.Int, failed: Schema.Int });
export type ConnectionDay = typeof ConnectionDay.Type;

export const ConnectionView = Schema.Struct({
  /** What it is, with what it is called and the service behind it. */
  what: Schema.TaggedUnion({
    Module: { ...Connection.cases.Module.fields, label: Words },
    Mail: {
      ...Connection.cases.Mail.fields,
      address: Schema.String,
      service: MailServiceName,
      /** Whether wsctl sends its mails through it. */
      sends: Schema.Boolean,
      /** Whether wsctl makes tickets of what arrives there. */
      reads: Schema.Boolean,
    },
    Hook: { ...Connection.cases.Hook.fields, name: Schema.String, channel: Channel },
    SignIn: { ...Connection.cases.SignIn.fields, name: Schema.String, kind: ProviderKind },
    Application: { ...Connection.cases.Application.fields, name: Schema.String },
  }),
  state: ConnectionState,
  /** Why it does not work, in the words of the other system, if that is known. */
  trouble: Schema.NullOr(Schema.String),
  /** The last day on which the other system takes every secret of wsctl, as far as staff have said so. */
  secretEndsOn: Schema.NullOr(CalendarDate),
  /** How the last days went, the oldest first. */
  days: Schema.Array(ConnectionDay),
  succeededAt: Schema.NullOr(Schema.DateTimeUtc),
  /** When it was asked the last time, whether or not that went well, and how many milliseconds it took, if that is known. */
  answered: Schema.NullOr(Schema.Struct({ at: Schema.DateTimeUtc, took: Schema.NullOr(Schema.Int) })),
});
export type ConnectionView = typeof ConnectionView.Type;

/** A secret that is stored of an account, without the secret. */
export const AccountSecret = Schema.Struct({
  /** The setting that it is. */
  name: Schema.String,
  /** When it was entered, if that is known. */
  changedAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Who has entered it, unless a program did. */
  changedBy: Schema.NullOr(Schema.String),
  /** The last day on which the other system takes it, if staff have said so. */
  endsOn: Schema.NullOr(CalendarDate),
});
export type AccountSecret = typeof AccountSecret.Type;

/** How a connection does, as its page tells it. */
const Standing = Schema.Struct({
  ...Struct.omit(ConnectionView.fields, ["what", "answered"]),
  /** The last test. */
  test: Schema.NullOr(
    Schema.Struct({
      at: Schema.DateTimeUtc,
      /** What the other system said against it. */
      trouble: Schema.NullOr(Schema.String),
      /** How many milliseconds it took. */
      took: Schema.Int,
    }),
  ),
});

/** How the connection to an account does, and what is known of its secrets. */
export const AccountStanding = Schema.Struct({
  ...Standing.fields,
  /** How often the other system was asked today, and how often it did not answer. */
  today: Schema.Struct({ calls: Schema.Int, unanswered: Schema.Int }),
  /** How many milliseconds an answer took on average in the days that are shown. */
  took: Schema.NullOr(Schema.Int),
  secrets: Schema.Array(AccountSecret),
  /** Until when notices are taken that were signed with a secret that was replaced. */
  formerUntil: Schema.NullOr(Schema.DateTimeUtc),
});
export type AccountStanding = typeof AccountStanding.Type;

/** An account at a module of a plugin: what it is told, and how it does once it is set up. */
export const AccountConnection = Schema.Struct({ account: AccountView, standing: Schema.NullOr(AccountStanding) });
export type AccountConnection = typeof AccountConnection.Type;

/** A program in which people sign in with their sign-in here: what it is told, how it does, and who signs in there. */
export const ApplicationConnection = Schema.Struct({
  application: ApplicationView,
  standing: Standing,
  signIns: SignInsThere,
});
export type ApplicationConnection = typeof ApplicationConnection.Type;

/** An account at a mail server: what it is told, how it does, and what came and went through it. */
export const MailConnection = Schema.Struct({
  account: MailAccountView,
  standing: Standing,
  /** The password or key, by the name `secret`, and the consent of whoever the mailbox belongs to, by `grant`. */
  secrets: Schema.Array(AccountSecret),
  /** When the mailbox is read again, if it is read. */
  dueAt: Schema.NullOr(Schema.DateTimeUtc),
  /** The mails of today: how many arrived, how many of those nobody got to read, and how many left. */
  today: Schema.Struct({ received: Schema.Int, unread: Schema.Int, sent: Schema.Int }),
  /** How many of the mails of the last thirty days came back. */
  returned: Schema.Int,
  /** What its domain has by which mail servers tell its own mails from forged ones, if wsctl sends from it and could find out. */
  records: Schema.NullOr(Schema.Array(SenderRecord)),
});
export type MailConnection = typeof MailConnection.Type;

/** A service with which people sign in here: what it is told, how it does, and who depends on it. */
export const SignInConnection = Schema.Struct({
  provider: ProviderView,
  standing: Standing,
  /** The client secret, by the name `secret`. */
  secrets: Schema.Array(AccountSecret),
  /** How often it said today who somebody is, and how often it did not do its part. */
  today: Schema.Struct(Struct.pick(ConnectionDay.fields, ["worked", "failed"])),
  /** How many have set up nothing else with which they sign in. */
  alone: Schema.Int,
});
export type SignInConnection = typeof SignInConnection.Type;

/** Who is told of what happens: what they are told of, and what of that has not arrived. */
export const HookConnection = Schema.Struct({
  hook: HookView,
  standing: Schema.Struct(Struct.omit(Standing.fields, ["test"])),
  undelivered: Schema.Struct({
    /** How many events are still tried. */
    waiting: Schema.Int,
    /** How many were given up. They can be sent again. */
    failed: Schema.Int,
    /** When one of them is tried the next time. */
    nextAt: Schema.NullOr(Schema.DateTimeUtc),
  }),
});
export type HookConnection = typeof HookConnection.Type;

/** Whether somebody has to do something about it. */
export const needsSomebody = ({ state }: Pick<ConnectionView, "state">): boolean =>
  state === "failing" || state === "ending" || state === "waits";

/** So many days before the end of a secret staff are told of it. */
const toldBefore = 14;

/** Whether a secret is over so soon that somebody has to look for another one, or is over by now. */
export const isEnding = (endsOn: CalendarDate | null, today: CalendarDate): endsOn is CalendarDate =>
  endsOn !== null && !isAfter(endsOn, addDays(today, toldBefore));

/** What a test has shown. */
export const ConnectionTrial = Schema.TaggedUnion({
  Works: {},
  /** Something was sent, and the list of what was sent shows whether it arrives. */
  Sent: {},
  /** There is nothing to ask, such as for payments by bank transfer. */
  Untried: {},
  Fails: { detail: Schema.String },
});
export type ConnectionTrial = typeof ConnectionTrial.Type;
