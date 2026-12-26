/** What wsctl asks of a company that registers domains. */
import type { Effect, Redacted } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import type { Cost } from "#domain/Costs";
import type { Information, Verification } from "#domain/Domains";
import type { Ability } from "#domain/Modules";
import type { RecordedContacts, Role } from "#domain/Registrant";
import type { RegistryField, RegistryValues } from "#domain/RegistryFields";
import type { SigningKey } from "#domain/Signing";
import type { Extension, HostName, NameLanguage } from "#domain/Text";
import type { Forward, Forwarding, Host, RecordKind, Zone, ZoneRecord } from "#domain/Zone";

import type { PlacedRegistrant } from "../Places.ts";
import type { AccountModule } from "../plugins/Module.ts";
import type { ModuleError } from "./ModuleError.ts";

/** Whoever a domain is for in each role, with addresses in areas of their countries. */
export type Contacts = Readonly<Record<Role, PlacedRegistrant>>;

export interface Registration {
  readonly name: HostName;
  readonly years: number;
  /** Where the domain leads. Without any the registrar uses its own. */
  readonly nameservers: ReadonlyArray<HostName>;
  readonly contacts: Contacts;
  /** Whether the registrar hides who the registrant is. */
  readonly idProtection: boolean;
  /** What the operator accepts to pay for a name that the registry wants more for. Nothing for any other name. */
  readonly premium: Cost | null;
  /** The language of a name in other letters than a to z, which some registries ask for. */
  readonly language: NameLanguage | null;
  /** What the registry asks beside the contacts, by the keys of the fields that the registrar has for the extension. */
  readonly fields: RegistryValues;
}

export interface Transfer extends Omit<Registration, "language" | "premium"> {
  /** Allows the transfer. Some registries do without. */
  readonly authCode: Redacted.Redacted | null;
}

export interface Renewal {
  readonly name: HostName;
  readonly years: number;
  /** The day to which the years are added. It tells a repeated call from a new one. */
  readonly expiresOn: CalendarDate;
  /** What the operator accepts to pay, as at the registration. */
  readonly premium: Cost | null;
}

/** What a name costs that the registry wants more for than for others. Nothing where the registrar does not say. */
export interface Premium {
  readonly register: Cost | null;
  readonly renew: Cost | null;
}

export interface Availability {
  readonly name: HostName;
  readonly isAvailable: boolean;
  /** Nothing for a name that costs what all others cost. */
  readonly premium: Premium | null;
}

/** What a year of any domain below an extension costs. Nothing for what the registrar does not offer. */
export interface ExtensionCosts {
  readonly extension: Extension;
  readonly register: Cost | null;
  readonly transfer: Cost | null;
  readonly renew: Cost | null;
  /** To get a domain back in redemption. */
  readonly restore: Cost | null;
}

/** A domain of the operator, as a list of all of them tells of it. */
export interface Holding {
  readonly name: HostName;
  /** Nothing if the list does not say. */
  readonly expiresOn: CalendarDate | null;
  /** Whether it cannot go to another registrar. Nothing if the list does not say. */
  readonly isLocked: boolean | null;
}

/** What every registrar can do. */
export interface Basics {
  /** Whether it is the sandbox of the registrar, in which nothing is registered in truth. */
  readonly isTest?: boolean;
  readonly check: (names: ReadonlyArray<HostName>) => Effect.Effect<ReadonlyArray<Availability>, ModuleError>;
  /**
   * Registers a domain. An answer may get lost and the call be repeated, so a
   * driver that finds the domain in the operator's account reports success. It
   * is called only if the domain was not there before the first call.
   * Some registries take days, which the registrar tells at once or with `find`.
   */
  readonly register: (
    registration: Registration,
  ) => Effect.Effect<Extract<Information["status"], "active" | "pending_registration">, ModuleError>;
  /** Asks for a domain that is at another registrar, and is repeated in the same way. */
  readonly transfer: (transfer: Transfer) => Effect.Effect<void, ModuleError>;
  readonly renew: (renewal: Renewal) => Effect.Effect<void, ModuleError>;
  readonly find: (name: HostName) => Effect.Effect<Information, ModuleError>;
  /** Leads a domain elsewhere, or back to the name servers of the registrar if there are none. */
  readonly setNameservers: (name: HostName, nameservers: ReadonlyArray<HostName>) => Effect.Effect<void, ModuleError>;
  readonly setLock: (name: HostName, isLocked: boolean) => Effect.Effect<void, ModuleError>;
}

/** What only some can do, each under the name of its ability. */
export interface Extras {
  /** The code that allows the transfer to another registrar. Nothing if the registrar mails it to the registrant. */
  readonly authCode: (name: HostName) => Effect.Effect<Redacted.Redacted | null, ModuleError>;
  readonly contacts: {
    readonly get: (name: HostName) => Effect.Effect<RecordedContacts, ModuleError>;
    /**
     * Gives a domain these contacts, and tells what the registry asks beside
     * them as far as that can change. What is not given stays as it is there.
     */
    readonly set: (name: HostName, contacts: Contacts, fields: RegistryValues) => Effect.Effect<void, ModuleError>;
  };
  readonly verification: {
    readonly get: (name: HostName) => Effect.Effect<Verification, ModuleError>;
    /** Asks the registrant once more. */
    readonly resend: (name: HostName) => Effect.Effect<void, ModuleError>;
  };
  readonly records: {
    readonly get: (name: HostName) => Effect.Effect<Zone, ModuleError>;
    /** Makes these the records of the domain. Those of kinds that `Zone` has among `others` stay as they are. */
    readonly set: (name: HostName, records: ReadonlyArray<ZoneRecord>) => Effect.Effect<void, ModuleError>;
  };
  readonly forwards: {
    readonly get: (name: HostName) => Effect.Effect<Forwarding, ModuleError>;
    /** Makes these the forwards of the domain. */
    readonly set: (name: HostName, forwards: ReadonlyArray<Forward>) => Effect.Effect<void, ModuleError>;
  };
  /** Hides who the registrant is, or shows it. */
  readonly idProtection: (name: HostName, isOn: boolean) => Effect.Effect<void, ModuleError>;
  readonly hosts: {
    /** Nothing if the registrar has no list of them. */
    readonly list: (name: HostName) => Effect.Effect<ReadonlyArray<Host> | null, ModuleError>;
    /** Registers a name server below the domain, or gives it these addresses instead of those that it has. */
    readonly put: (name: HostName, host: Host) => Effect.Effect<void, ModuleError>;
    readonly remove: (name: HostName, host: HostName) => Effect.Effect<void, ModuleError>;
  };
  readonly signing: {
    /** The keys that the registry has of the domain. */
    readonly list: (name: HostName) => Effect.Effect<ReadonlyArray<SigningKey>, ModuleError>;
    readonly add: (name: HostName, key: SigningKey) => Effect.Effect<void, ModuleError>;
    readonly remove: (name: HostName, key: SigningKey) => Effect.Effect<void, ModuleError>;
  };
  /** Gives the domain to the registrar with this tag at the registry of the United Kingdom. */
  readonly release: (name: HostName, tag: string) => Effect.Effect<void, ModuleError>;
  /** Has the registry delete the domain. */
  readonly removal: (name: HostName) => Effect.Effect<void, ModuleError>;
  /**
   * Gets a domain back from redemption. A repeated call finds the domain
   * active and reports success. Whether a year is added is for `find` to say.
   */
  readonly restore: (name: HostName, premium: Cost | null) => Effect.Effect<void, ModuleError>;
  /** Every domain that is there now, also those that wsctl knows nothing of. */
  readonly inventory: Effect.Effect<ReadonlyArray<Holding>, ModuleError>;
  /** What the operator pays for each extension. */
  readonly prices: Effect.Effect<ReadonlyArray<ExtensionCosts>, ModuleError>;
  /** Names that are free and come near to some words, at most so many, and only below the extensions. */
  readonly suggestions: (
    words: string,
    extensions: ReadonlyArray<Extension>,
    most: number,
  ) => Effect.Effect<ReadonlyArray<HostName>, ModuleError>;
}

/** A registrar, opened with the account of the operator. */
export interface Registrar extends Basics, Partial<Extras> {}

/** What the registries of some extensions ask beside the contacts, by the extension, such as `.co.uk`. */
export type Asked = Readonly<Record<string, ReadonlyArray<RegistryField>>>;

/** What a registrar is, apart from its account. It is known without opening it, as people are asked long before a registrar is. */
export interface Nature {
  /** What it can do that others cannot, as far as wsctl makes use of it. Pages show no more. */
  readonly abilities: ReadonlyArray<Ability>;
  /** The kinds of records that it keeps. It cannot hold others, and whoever edits a zone is not offered them. */
  readonly recordKinds: ReadonlyArray<RecordKind>;
  readonly fields: Asked;
}

/** A company that registers domains, of a plugin. */
export type RegistrarModule = AccountModule<Nature, Registrar>;
