/**
 * What wsctl asks of a panel or hypervisor. A driver only talks to its panel.
 * When something is done, whether it is tried again and what it means for
 * the records is decided elsewhere.
 */
import { Context, Effect, type Redacted, Schema } from "effect";

import type { ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { type PanelName, panels, type PanelSettings } from "#domain/Modules";
import type { Usage } from "#domain/Services";
import type { CountryCode, Email, HostName } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";
import { refused } from "./ModuleError.ts";

/** Where a panel is and how to sign in to it. */
export interface Server {
  readonly hostname: HostName;
  readonly ip: string;
  /** The port of the panel, if it is not the usual one. */
  readonly port: number | null;
  /** Whether the certificate of the panel must be valid. Fresh panels have one that they signed themselves. */
  readonly verified: boolean;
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
  readonly language: Language;
  readonly country: CountryCode | null;
}

export interface Account {
  readonly id: ServiceId;
  readonly owner: Owner;
  readonly domain: HostName | null;
  /** Chosen by wsctl before the account is created: lower-case letters and digits, a letter first. */
  readonly username: string;
  readonly password: Redacted.Redacted;
  /** How many of the product it is, for panels where an account can be a multiple of another. */
  readonly quantity: number;
  /**
   * What the customer chose, by the keys that the operator gave the options.
   * They go before the product's settings. What could be chosen and was not is
   * empty.
   */
  readonly options: Readonly<Record<string, string>>;
  /** What the driver asked to be kept when it created the account. */
  readonly data: Readonly<Record<string, string>>;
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

/** A panel, opened for accounts of one product. */
export interface Panel {
  /**
   * Creates an account. An answer may get lost and the call be repeated, so a
   * driver that finds the very account it was to create reports success.
   */
  readonly create: (account: Account) => Effect.Effect<Created, ModuleError>;
  readonly suspend: (account: Account, reason: string) => Effect.Effect<void, ModuleError>;
  readonly unsuspend: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Deletes an account. One that does not exist any more is deleted. */
  readonly terminate: (account: Account) => Effect.Effect<void, ModuleError>;
  /** Makes the limits of the account those of the product and the options. */
  readonly change: (account: Account) => Effect.Effect<void, ModuleError>;
  readonly setPassword: (account: Account) => Effect.Effect<void, ModuleError>;
  readonly usage?: (account: Account) => Effect.Effect<Usage, ModuleError>;
  /** A link that signs the customer in, once. */
  readonly login?: (account: Account) => Effect.Effect<URL, ModuleError>;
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
  readonly open: (server: Server, settings: Schema.Json) => Effect.Effect<Panel, ModuleError>;
}

export interface PanelDefinition<Name extends PanelName> {
  readonly usernameLength: number;
  readonly reservedPrefixes?: ReadonlyArray<string>;
  readonly test: (server: Server) => Effect.Effect<void, ModuleError>;
  readonly open: (server: Server, settings: PanelSettings<Name>) => Panel;
}

/** Makes a driver whose settings are checked before it sees them. */
export const define = <Name extends PanelName>(name: Name, definition: PanelDefinition<Name>): PanelDriver => ({
  usernameLength: definition.usernameLength,
  reservedPrefixes: definition.reservedPrefixes ?? [],
  test: definition.test,
  open: (server, settings) =>
    Schema.decodeEffect(Schema.toCodecJson(panels[name].settings))(settings).pipe(
      Effect.catchTag("SchemaError", (error) =>
        refused(`The settings of the product are incomplete: ${error.message}`),
      ),
      Effect.map((decoded) => definition.open(server, decoded)),
    ),
});

export class Panels extends Context.Service<Panels, Readonly<Record<PanelName, PanelDriver>>>()(
  "wsctl/server/modules/Panels",
) {}
