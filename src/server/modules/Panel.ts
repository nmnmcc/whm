/**
 * What wsctl asks of a panel or hypervisor. A driver only talks to its panel.
 * When something is done, whether it is tried again and what it means for
 * the records is decided elsewhere.
 */
import { Context, Effect, type Option, type Redacted, type Schema } from "effect";

import type { PanelAccount } from "#domain/Comparison";
import type { ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { type MachineAction, type PanelName, panels, type PanelSettings, type Shortcut } from "#domain/Modules";
import type { Fingerprint } from "#domain/Servers";
import type { Mailbox, NewMailbox, Usage } from "#domain/Services";
import type { CountryCode, Email, HostName } from "#domain/Text";

import { discreet, settingsIn } from "./Discretion.ts";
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
  readonly data: Readonly<Record<string, string>>;
}

/** An account as the panel lists it, whoever made it. */
export interface Listed extends PanelAccount {
  /** What the driver needs to find the account again. A service that takes it over keeps it. */
  readonly data: Readonly<Record<string, string>>;
}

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
  /** Makes a mailbox for the domain of the account. */
  readonly addMailbox?: (account: Held, mailbox: NewMailbox) => Effect.Effect<void, ModuleError>;
  /** The mailboxes of the account, of all its domains. */
  readonly mailboxes?: (account: Held) => Effect.Effect<ReadonlyArray<Mailbox>, ModuleError>;
  readonly usage?: (account: Held) => Effect.Effect<Usage, ModuleError>;
  /** A link that signs the customer in, once. */
  readonly login?: (account: Held, to: Shortcut | null) => Effect.Effect<URL, ModuleError>;
  /** What can be done to a machine, as the description of its panel says. */
  readonly act?: Readonly<Partial<Record<MachineAction, (account: Account) => Effect.Effect<void, ModuleError>>>>;
  /** Makes the links of wsctl in the account these, in this order. The links of others stay. */
  readonly links?: (account: Account, links: ReadonlyArray<Link>) => Effect.Effect<void, ModuleError>;
}

/** How the core reaches a panel of any kind. */
export interface PanelDriver {
  /** The longest name of an account. */
  readonly usernameLength: number;
  /** Beginnings of names that the panel keeps to itself. */
  readonly reservedPrefixes: ReadonlyArray<string>;
  /** Whether it can be reached and lets wsctl in. */
  readonly test: (server: Server) => Effect.Effect<void, ModuleError>;
  /** All accounts of the server, those of resellers too. */
  readonly accounts?: (server: Server) => Effect.Effect<ReadonlyArray<Listed>, ModuleError>;
  /**
   * A link that signs staff in to the panel itself as the user of wsctl, once.
   * A panel may bind it to the address of whoever asked for it.
   */
  readonly signIn?: (server: Server, address: string) => Effect.Effect<URL, ModuleError>;
  readonly open: (server: Server, settings: Schema.Json) => Effect.Effect<Panel, ModuleError>;
}

/** A panel that is said to list its accounts has to. */
type Listing<Name extends PanelName> = (typeof panels)[Name]["lists"] extends true
  ? Required<Pick<PanelDriver, "accounts">>
  : { readonly accounts?: never };

/** A panel that is said to sign staff in has to. */
type Signing<Name extends PanelName> = (typeof panels)[Name] extends { readonly signsIn: true }
  ? Required<Pick<PanelDriver, "signIn">>
  : { readonly signIn?: never };

/** A panel does what its description says can be done to its machines. */
type Acting<Name extends PanelName> = (typeof panels)[Name]["actions"] extends readonly []
  ? unknown
  : {
      readonly act: {
        readonly [Action in (typeof panels)[Name]["actions"][number]]: (
          account: Account,
        ) => Effect.Effect<void, ModuleError>;
      };
    };

/** A panel that is said to choose passwords itself has to, and takes none from outside. Others choose none. */
type Renewing<Name extends PanelName> = (typeof panels)[Name] extends { readonly choosesPasswords: true }
  ? Required<Pick<Panel, "newPassword">>
  : Pick<Panel, "setPassword">;

export type PanelDefinition<Name extends PanelName> = Pick<PanelDriver, "test" | "usernameLength"> &
  Listing<Name> &
  Signing<Name> & {
    readonly reservedPrefixes?: ReadonlyArray<string>;
    readonly open: (
      server: Server,
      settings: PanelSettings<Name>,
    ) => Omit<Panel, "act" | "setPassword" | "newPassword"> & Acting<Name> & Renewing<Name>;
  };

/** Makes a driver whose settings are checked before it sees them. */
export const define = <Name extends PanelName>(name: Name, definition: PanelDefinition<Name>): PanelDriver =>
  discreet<PanelDriver>({
    reservedPrefixes: [],
    ...definition,
    open: (server, settings) =>
      Effect.map(settingsIn(panels[name].settings, settings), (own) =>
        discreet<Panel>(definition.open(server, own), [server, own]),
      ),
  });

export class Panels extends Context.Service<Panels, Readonly<Record<PanelName, PanelDriver>>>()(
  "wsctl/server/modules/Panels",
) {}
