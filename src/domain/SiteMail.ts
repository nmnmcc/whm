/** The mail of a service at its panel: its mailboxes, what is forwarded, and what becomes of mail to any other address. */
import { Array, Schema, String, Struct } from "effect";

import { awaiting } from "./ForwardConsents.ts";
import { NewPassword } from "./Password.ts";
import { expects } from "./Problem.ts";
import { Email, HostName } from "./Text.ts";

/** What stands before the @. */
const MailboxName = Schema.String.check(
  Schema.isPattern(/^[a-z0-9!#$%&'+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'+/=?^_`{|}~-]+)*$/, expects("mailbox_name")),
  Schema.isMaxLength(64),
);

const Quota = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000_000 }));

/** A mailbox that a customer makes for the domain of a service, at its panel. */
export const NewMailbox = Schema.Struct({
  /** What stands before the @. */
  name: MailboxName,
  password: NewPassword,
  /** In megabytes. Without a number, the panel gives what it usually does. */
  quotaMegabytes: Schema.NullOr(Quota),
  /** Where to send what programs for mail have to be told, such as to whoever gets the mailbox. The password is not in it. */
  tells: Schema.NullOr(Email),
});
export type NewMailbox = typeof NewMailbox.Type;

/** What is changed of a mailbox. */
export const MailboxEdit = Schema.Struct({
  /** Without one, the password stays. */
  password: Schema.NullOr(NewPassword),
  /** In megabytes. Without a number there is no limit. */
  quotaMegabytes: Schema.NullOr(Quota),
});
export type MailboxEdit = typeof MailboxEdit.Type;

const Megabytes = Schema.Finite;

/** A mailbox in the account of a service, as its panel tells. */
export const Mailbox = Schema.Struct({
  address: Schema.String,
  usedMegabytes: Megabytes,
  /** Nothing if there is no limit. */
  quotaMegabytes: Schema.NullOr(Megabytes),
  /** Whether it can neither be signed in to nor receive mail. */
  suspended: Schema.Boolean,
});
export type Mailbox = typeof Mailbox.Type;

/** A mailbox of a service, and the server where programs for mail find it. */
export const OwnMailbox = Schema.Struct({ mailbox: Schema.String, hostname: HostName });
export type OwnMailbox = typeof OwnMailbox.Type;

/** Sends the mail for an address of the domain of a service to another. */
export const SiteForward = Schema.Struct({
  /** What stands before the @. */
  mailbox: MailboxName,
  target: Email,
});
export type SiteForward = typeof SiteForward.Type;

const SiteForwards = Schema.Array(SiteForward).check(
  Schema.isMaxLength(20),
  Schema.makeFilter(
    (all) => Array.dedupeWith(all, (a, b) => a.mailbox === b.mailbox && a.target === b.target).length === all.length,
    expects("unique"),
  ),
);

/** Forwards that come in the place of others. What is not named stays. */
export const SiteForwardsChange = Schema.Struct({ removed: SiteForwards, added: SiteForwards });
export type SiteForwardsChange = typeof SiteForwardsChange.Type;

/** What becomes of mail to an address of the domain that is neither a mailbox nor forwarded. */
export const Unmatched = Schema.TaggedUnion({
  /** Whoever wrote it is told that nobody has the address. */
  Refused: {},
  /** It is gone, and nobody is told. */
  Discarded: {},
  /** A mailbox gets it. */
  Kept: { mailbox: Schema.String.check(Schema.isMaxLength(320)) },
});
export type Unmatched = typeof Unmatched.Type;

/** All of that together. */
export const SiteMail = Schema.Struct({
  mailboxes: Schema.Array(Mailbox),
  forwards: Schema.Array(SiteForward),
  /** Nothing if the panel does something else with it, such as handing it to a program. */
  unmatched: Schema.NullOr(Unmatched),
});
export type SiteMail = typeof SiteMail.Type;

/** The same with what waits for whoever would read it. */
export const SiteMailView = Schema.Struct({ ...SiteMail.fields, ...awaiting });
export type SiteMailView = typeof SiteMailView.Type;

/** What stands before the @ of every address at the domain of a service that has a mailbox there or is forwarded. */
export const namesAt = (domain: HostName, { forwards, mailboxes }: Pick<SiteMail, "forwards" | "mailboxes">) =>
  Array.dedupe([
    ...Array.flatMap(mailboxes, ({ address }) => {
      const [name, host] = String.split(address, "@");
      return host === domain ? [name] : [];
    }),
    ...Array.map(forwards, Struct.get("mailbox")),
  ]);
