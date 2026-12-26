/**
 * What wsctl asks of a panel or hypervisor. A driver only talks to its panel.
 * When something is done, whether it is tried again and what it means for
 * the records is decided elsewhere.
 */
import type { DateTime, Effect, Option, Redacted, Schema } from "effect";

import type { PanelAccount } from "#domain/Comparison";
import type { ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { MachineState } from "#domain/Machines";
import type { MachineAction, PanelAccess, Shortcut } from "#domain/Modules";
import type { PanelPackage } from "#domain/Packages";
import type { Fingerprint } from "#domain/Servers";
import type { Usage } from "#domain/Services";
import type { BackupPart, SiteBackup } from "#domain/SiteBackups";
import type { Mailbox, MailboxEdit, NewMailbox, SiteForward, SiteForwardsChange, Unmatched } from "#domain/SiteMail";
import type { SshKey } from "#domain/SshKey";
import type { CountryCode, Email, HostName } from "#domain/Text";

import type { Module } from "../plugins/Module.ts";
import type { ModuleError } from "./ModuleError.ts";

/** Where a panel is and how to sign in to it. */
export interface Server {
  readonly hostname: HostName;
  readonly ip: string;
  /** The port of the panel, if it is not the usual one. */
  readonly port: number | null;
  /** Whether the certificate of the panel must be valid. Fresh panels have one that they signed themselves. */
  readonly verified: boolean;
  /** Where it need not be, the certificate that staff trust. Without one, wsctl does not speak to the panel. */
  readonly fingerprint: Fingerprint | null;
  /** Empty if the secret lets wsctl in by itself. */
  readonly username: string;
  /** A password, an API token, or a secret key. */
  readonly secret: Redacted.Redacted;
  readonly nameservers: ReadonlyArray<HostName>;
}

/** A server as its driver speaks to it, whose port is known also where staff have named none. */
export interface Reached extends Server {
  readonly port: number;
}

/** Whose account it is, for panels that keep it. */
export interface Owner {
  readonly name: string;
  readonly company: string;
  readonly email: Email;
  /** Whether the address is known to be theirs. If not, whoever has it at the panel may be somebody else. */
  readonly isProven: boolean;
  readonly language: Language;
  readonly country: CountryCode | null;
}

/** Which account it is, for a panel that is only asked about it. */
export interface Held {
  readonly id: ServiceId;
  readonly domain: HostName | null;
  /** Chosen by wsctl before the account is created: lower-case letters and digits, a letter first. */
  readonly username: string;
  /** What the driver asked to be kept when it created the account. */
  readonly data: Readonly<Record<string, string>>;
}

/** An account as it is to be, for a panel that makes it so. */
export interface Account extends Held {
  readonly owner: Owner;
  readonly password: Redacted.Redacted;
  /**
   * The public SSH key that gets into a machine from the day on which it is made, beside the password. Nothing if none was
   * named, and at panels that take none.
   */
  readonly sshKey: SshKey | null;
  /** How many of the product it is, for panels where an account can be a multiple of another. */
  readonly quantity: number;
  /**
   * What the customer chose, by the keys that the operator gave the options.
   * They go before the product's settings. What could be chosen and was not is
   * empty.
   */
  readonly options: Readonly<Record<string, string>>;
  /** The same of the other accounts that the customer has or had at the server, the latest first. */
  readonly others: ReadonlyArray<Readonly<Record<string, string>>>;
  /**
   * What was filled into the custom fields of the service, by the keys that the
   * operator gave them. A ticked box is `on`, and passwords are opened.
   */
  readonly fields: Readonly<Record<string, Redacted.Redacted>>;
}

/** What a link in a panel is for, as the panel groups them. */
export type LinkKind = "billing" | "customer_service" | "support" | "upgrade";

/**
 * A link in the panel to a page here. Whoever follows it comes to the page,
 * signed in if the panel shows that it is its own link.
 */
export interface Link {
  /** Which one it is among the links of wsctl in the account. */
  readonly name: string;
  readonly kind: LinkKind;
  readonly label: string;
  readonly page: URL;
  /** Where the panel asks with the token for the address to go to. */
  readonly entrance: URL;
  readonly token: Redacted.Redacted;
}

export interface Created {
  /** The name under which the account can be used, if the panel wanted another one. */
  readonly username: string;
  /** The address that the account got for itself, as far as the panel tells it by then. */
  readonly ip?: string;
  readonly data: Readonly<Record<string, string>>;
}

/** An account as the panel lists it, whoever made it. */
export interface Listed extends PanelAccount {
  /** What the driver needs to find the account again. A service that takes it over keeps it. */
  readonly data: Readonly<Record<string, string>>;
}

/**
 * The mail of accounts that have a domain. What is changed there was listed for the same account before, so a driver
 * need not ask whose it is.
 */
export interface PanelMail {
  /** The mailboxes of the account, of all its domains. */
  readonly mailboxes: (account: Held) => Effect.Effect<ReadonlyArray<Mailbox>, ModuleError>;
  /** What the domain of the account forwards to addresses. What it hands to programs is not among them, and stays. */
  readonly forwards: (account: Held) => Effect.Effect<ReadonlyArray<SiteForward>, ModuleError>;
  /** What becomes of the rest, or nothing if that is none of what customers can choose here. */
  readonly unmatched: (account: Held) => Effect.Effect<Unmatched | null, ModuleError>;
  /** Makes a mailbox for the domain of the account. */
  readonly addMailbox: (account: Held, mailbox: NewMailbox) => Effect.Effect<void, ModuleError>;
  readonly editMailbox: (account: Held, address: string, edit: MailboxEdit) => Effect.Effect<void, ModuleError>;
  /** Deletes a mailbox with all that is in it. */
  readonly removeMailbox: (account: Held, address: string) => Effect.Effect<void, ModuleError>;
  /** Makes the forwards that are added, then deletes those that are removed, so that no mail is lost between. */
  readonly changeForwards: (account: Held, change: SiteForwardsChange) => Effect.Effect<void, ModuleError>;
  readonly setUnmatched: (account: Held, unmatched: Unmatched) => Effect.Effect<void, ModuleError>;
}

/** The backups of accounts, those that the panel makes by itself among them. */
export interface PanelBackups {
  /** What comes back with every restoration, as the panel does not bring back the rest without it. */
  readonly always: ReadonlyArray<BackupPart>;
  /**
   * With what the passwords of that day come back: with the files those of the account, with the databases those of their
   * users, and with the mail those of the mailboxes. The customer is told before, as others may know them.
   */
  readonly passwords: ReadonlyArray<BackupPart>;
  /** Those that something can be brought back from, in any order, and how many the panel keeps, as far as it tells. */
  readonly all: (
    account: Held,
  ) => Effect.Effect<{ readonly backups: ReadonlyArray<SiteBackup>; readonly most: number | null }, ModuleError>;
  /**
   * Has the panel make one. It may be among the others only after a while. If one is being made already, that is the
   * one.
   */
  readonly make?: (account: Held) => Effect.Effect<void, ModuleError>;
  /** Has the panel bring back parts of one. That may take a while as well. */
  readonly restore: (account: Held, id: string, parts: ReadonlyArray<BackupPart>) => Effect.Effect<void, ModuleError>;
  /** What has become of it, if it was asked for at some time. */
  readonly restored: (account: Held, id: string, since: DateTime.Utc) => Effect.Effect<RestoreState, ModuleError>;
}

/** Whether a panel still brings something back, or what has become of that. */
export type RestoreState = "running" | "done" | "failed";

/** A panel, opened for accounts of one product. */
export interface Panel {
  /**
   * Creates an account. An answer may get lost and the call be repeated, so a
   * driver that finds the very account it was to create reports success.
   */
  readonly create: (account: Account) => Effect.Effect<Created, ModuleError>;
  /**
   * What an attempt to create the account has left, even if that broke off, by
   * the same signs by which `create` finds it. An account of the same name
   * that is someone else's is not it. Changes nothing.
   */
  readonly earlier: (account: Account) => Effect.Effect<Option.Option<Created>, ModuleError>;
  readonly suspend: (account: Account, reason: string) => Effect.Effect<void, ModuleError>;
  readonly unsuspend: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Deletes an account that was created, or what is left of it. One that does not exist any more is deleted. */
  readonly terminate: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Makes the limits of the account those of the product and the options. */
  readonly change: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Gives the account the password that it carries. */
  readonly setPassword?: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Has the panel choose a new password, which it tells. */
  readonly newPassword?: (account: Account) => Effect.Effect<Redacted.Redacted, ModuleError>;
  /** The mail of the account. A panel offers all of it or nothing. */
  readonly mail?: PanelMail;
  /** The backups of the account, if it can go back to one here. */
  readonly backups?: PanelBackups;
  /**
   * What the account uses of its server. A product can have a price for it. So
   * traffic is what a counter of the panel shows, which grows until it begins
   * anew, and never what came since the last call.
   */
  readonly usage?: (account: Held) => Effect.Effect<Usage, ModuleError>;
  /** What the machine of the account does now. This is asked every minute for as long as somebody looks at it. */
  readonly machine?: (account: Held) => Effect.Effect<MachineState, ModuleError>;
  /** Has an address of a machine lead back to a name, or without one to that which it had at first. */
  readonly nameAddress?: (account: Held, address: string, name: HostName | null) => Effect.Effect<void, ModuleError>;
  /** A link that signs the customer in, once. */
  readonly login?: (account: Held, to: Shortcut | null) => Effect.Effect<URL, ModuleError>;
  /** What can be done to a machine, as the description of its panel says. */
  readonly act?: Readonly<Partial<Record<MachineAction, (account: Account) => Effect.Effect<void, ModuleError>>>>;
  /** Makes the links of wsctl in the account these, in this order. The links of others stay. */
  readonly links?: (account: Account, links: ReadonlyArray<Link>) => Effect.Effect<void, ModuleError>;
}

/** How the core reaches a panel of any kind. A driver itself is given servers whose port is known. */
export interface PanelDriver<At extends Server = Server> {
  /** Whether it can be reached and lets wsctl in. */
  readonly test: (server: At) => Effect.Effect<void, ModuleError>;
  /** All accounts of the server, those of resellers too, where the panel lists them. */
  readonly accounts?: (server: At) => Effect.Effect<ReadonlyArray<Listed>, ModuleError>;
  /** What the setting that is the plan of an account can name, with what an account may have then. */
  readonly packages?: (server: At) => Effect.Effect<ReadonlyArray<PanelPackage>, ModuleError>;
  /** The name servers that domains of its accounts are led to, unless staff say others. */
  readonly nameservers?: (server: At) => Effect.Effect<ReadonlyArray<HostName>, ModuleError>;
  /**
   * A link that signs staff in to the panel itself as the user of wsctl, once.
   * A panel may bind it to the address of whoever asked for it.
   */
  readonly signIn?: (server: At, address: string) => Effect.Effect<URL, ModuleError>;
  readonly open: (server: At, settings: Schema.Json) => Effect.Effect<Panel, ModuleError>;
}

/** What a panel is, apart from its servers. */
export interface Nature {
  /** The port on which it answers unless staff name another. */
  readonly port: number;
  /** The longest name of an account. */
  readonly usernameLength: number;
  /** Beginnings of names that the panel keeps to itself. */
  readonly reservedPrefixes: ReadonlyArray<string>;
  /**
   * Whether a customer is one user there, who gets into all that is theirs. Otherwise each account has a user of its
   * own, who goes with it.
   */
  readonly oneUser: boolean;
  /** Whether an account of a product with these settings gets an address of its own, and not that of its server. */
  readonly hasOwnAddress: (settings: Schema.Json) => boolean;
  /** Whether a machine of a product with these settings can be made with an SSH key. */
  readonly takesKey: (settings: Schema.Json) => boolean;
  /** The setting that names the plan of an account, at panels where the operator sets up plans. */
  readonly plan: string | null;
  /** The languages that an account can have there. The driver is told one of them, or another that it leaves out. */
  readonly languages: ReadonlyArray<Language>;
  /** What options of a product may set: settings, which they override, limits, and add-on plans. */
  readonly options: ReadonlyArray<string>;
  /** The settings that say which operating system a machine gets. */
  readonly systems: ReadonlyArray<string>;
  /** What staff, and customers where the operator allows it, can do to a machine. */
  readonly actions: ReadonlyArray<MachineAction>;
  /** The parts of the panel that a customer can be signed in to directly. */
  readonly shortcuts: ReadonlyArray<Shortcut>;
}

/** A panel or hypervisor of a plugin. */
export interface PanelModule extends Module<Nature & { readonly access: PanelAccess }> {
  readonly driver: PanelDriver;
}
