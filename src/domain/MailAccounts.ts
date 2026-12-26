/** Accounts at mail servers: the mailboxes that wsctl reads for the departments, and the one from which it sends. */
import { Predicate, Schema, Struct } from "effect";

import { CalendarDate } from "./CalendarDate.ts";
import { DepartmentId, MailAccountId } from "./Ids.ts";
import { Secret } from "./Modules.ts";
import { expects, fitting } from "./Problem.ts";
import { Email, HostName, Line, OptionalLine, WebAddress } from "./Text.ts";

/**
 * How nobody else reads along. A connection is secret from the beginning, or
 * becomes so before anything is said. `none` is for a server of the own network.
 */
export const Encryption = Schema.Literals(["implicit", "starttls", "none"]);
export type Encryption = typeof Encryption.Type;

/** Where servers listen, unless they say otherwise. */
export const usualPorts = {
  imap: { implicit: 993, starttls: 143, none: 143 },
  smtp: { implicit: 465, starttls: 587, none: 25 },
} as const satisfies Record<string, Record<Encryption, number>>;

export const MailServer = Schema.Struct({
  hostname: HostName,
  /** The usual one for the encryption, if it is null. */
  port: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 65_535 }))),
  encryption: Encryption,
});
export type MailServer = typeof MailServer.Type;

/** Secrets go there, so nobody may read along. */
const EncryptedAddress = WebAddress.check(
  Schema.makeFilter(({ protocol }) => protocol === "https:", expects("web_address")),
);

/** Where the data of customers is kept, which the law may have a say in. */
const Region = Schema.Literals(["us", "eu"]);

const own = {
  /** Empty if it is the address. */
  username: OptionalLine,
  /** From where mails are read. */
  imap: Schema.NullOr(MailServer),
  /** Through which they are sent. */
  smtp: Schema.NullOr(MailServer),
};

/**
 * Who keeps an account. Google and Microsoft let programs in only with the
 * consent of whoever it belongs to (OAuth 2), and so do some others. The last
 * three only send.
 */
export const MailService = Schema.TaggedUnion({
  Password: own,
  Google: { clientId: Line },
  /** A tenant is an organization, by its ID or one of its domains. */
  Microsoft: { tenant: Line, clientId: Line },
  Consent: { ...own, authorizeUrl: EncryptedAddress, tokenUrl: EncryptedAddress, scope: Line, clientId: Line },
  Mailgun: { username: Line, region: Region },
  SendGrid: {},
  SparkPost: { region: Region },
});
export type MailService = typeof MailService.Type;
export const MailServiceName = Schema.Literals(Struct.keys(MailService.cases));
export type MailServiceName = typeof MailServiceName.Type;

interface Servers {
  readonly imap: MailServer | null;
  readonly smtp: MailServer | null;
}

const at = (hostname: string, encryption: Encryption): MailServer => ({
  hostname: HostName.make(hostname),
  port: null,
  encryption,
});

/** The servers of an account, as the services name them in their manuals. */
export const serversOf: (service: MailService) => Servers = MailService.match({
  Password: Struct.pick(["imap", "smtp"]),
  Google: () => ({ imap: at("imap.gmail.com", "implicit"), smtp: at("smtp.gmail.com", "implicit") }),
  Microsoft: () => ({ imap: at("outlook.office365.com", "implicit"), smtp: at("smtp.office365.com", "starttls") }),
  Consent: Struct.pick(["imap", "smtp"]),
  Mailgun: ({ region }) => ({
    imap: null,
    smtp: at(region === "eu" ? "smtp.eu.mailgun.org" : "smtp.mailgun.org", "implicit"),
  }),
  SendGrid: () => ({ imap: null, smtp: at("smtp.sendgrid.net", "implicit") }),
  SparkPost: ({ region }) => ({
    imap: null,
    smtp: at(region === "eu" ? "smtp.eu.sparkpostmail.com" : "smtp.sparkpostmail.com", "starttls"),
  }),
});

export type ByConsent = Extract<MailService, { readonly clientId: string }>;

/** Whether wsctl is let in by consent, and not with a password. */
export const isByConsent = (service: MailService): service is ByConsent => "clientId" in service;

const account = {
  address: Email,
  service: MailService,
  /** The department that gets what arrives in the mailbox. Without one it is not read. */
  departmentId: Schema.NullOr(DepartmentId),
  /** Whether wsctl sends its mails from here. Only one account does so. */
  sends: Schema.Boolean,
  /** The last day on which the service takes the secret, if it ends some day. wsctl says so two weeks before. */
  secretEndsOn: Schema.NullOr(CalendarDate),
};

type Used = Pick<Schema.Struct.Type<typeof account>, "departmentId" | "sends" | "service">;

const hasServers = [
  fitting<Used>(
    "departmentId",
    "mail_read",
    ({ departmentId, service }) => Predicate.isNull(departmentId) || Predicate.isNotNull(serversOf(service).imap),
  ),
  fitting<Used>("sends", "mail_sent", ({ sends, service }) => !sends || Predicate.isNotNull(serversOf(service).smtp)),
] as const;

export const MailAccountInput = Schema.Struct({
  ...account,
  /** The password, the key, or with a consent the secret by which the service knows wsctl. */
  secret: Secret,
}).check(...hasServers);
export type MailAccountInput = typeof MailAccountInput.Type;

export const MailAccountEdit = Schema.Struct({
  ...account,
  /** Left out if it shall stay. */
  secret: Schema.optionalKey(Secret),
}).check(...hasServers);
export type MailAccountEdit = typeof MailAccountEdit.Type;

export const MailAccountView = Schema.Struct({
  ...account,
  id: MailAccountId,
  /** Whether wsctl can sign in, as far as it knows. It cannot as long as somebody has to consent. */
  isOpen: Schema.Boolean,
  /** When the mailbox was read for the last time. */
  readAt: Schema.NullOr(Schema.DateTimeUtc),
  /** Why it could not be read, or used at all, in the words of the other system. */
  trouble: Schema.NullOr(Schema.String),
});
export type MailAccountView = typeof MailAccountView.Type;

/** Who keeps the mailbox of an address, as far as the DNS tells it: Google, Microsoft, or somebody with servers of their own. */
export const MailKeeper = Schema.Struct({
  service: Schema.Literals(["Google", "Microsoft", "Password"]),
  /** The servers of the mailbox, if they are not known by the service and the DNS names them. */
  imap: Schema.NullOr(MailServer),
  smtp: Schema.NullOr(MailServer),
});
export type MailKeeper = typeof MailKeeper.Type;

/** What a domain has in its DNS by which mail servers tell its own mails from forged ones. */
export const SenderProof = Schema.Literals(["SPF", "DMARC"]);
export type SenderProof = typeof SenderProof.Type;

/** One of them, with the name in the DNS and its text, or without one if there is none. */
export const SenderRecord = Schema.Struct({
  proof: SenderProof,
  name: Schema.String,
  text: Schema.NullOr(Schema.String),
});
export type SenderRecord = typeof SenderRecord.Type;

/** What the services say in their manuals that the domain has to name for them. */
const senders: Partial<Readonly<Record<MailServiceName, string>>> = {
  Google: "_spf.google.com",
  Microsoft: "spf.protection.outlook.com",
  Mailgun: "mailgun.org",
};

/**
 * The text with which an account would do where its domain has none. From where an own server sends only its keeper
 * knows, so there is nothing to propose.
 */
export const recordFor = (
  proof: SenderProof,
  { address, service }: Pick<MailAccountView, "address" | "service">,
): string | null => {
  if (proof === "DMARC") return `v=DMARC1; p=none; rua=mailto:${address}`;
  const sender = senders[service._tag];
  return sender === undefined ? null : `v=spf1 include:${sender} ~all`;
};

/** The way that the mails of wsctl take. A mail account goes before the mail server that the environment names. */
export const MailWay = Schema.TaggedUnion({
  /** A mail account. As long as somebody has to consent, no mail gets away. */
  Account: { ...Struct.pick(MailAccountView.fields, ["id", "address", "isOpen"]), service: MailServiceName },
  /** The mail server that the environment names, with its port, and the address from which the mails come. */
  Server: { address: Schema.String, from: Email },
  /** There is no mail server at all. Mails are only written into the log of the program. */
  Nowhere: {},
});
export type MailWay = typeof MailWay.Type;

/** Whether mails get away, and how. */
export const MailSending = Schema.Struct({
  way: MailWay,
  /** Whether they may. Otherwise they are only written down, and are not sent later. */
  on: Schema.Boolean,
  /** When the last one was sent. */
  sentAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How many of the last seven days did not get away. */
  failed: Schema.Int,
});
export type MailSending = typeof MailSending.Type;

/** Where whoever has consented comes back to. Services want to know it in advance. */
export const consentPath = "/api/mail-accounts/consent";
