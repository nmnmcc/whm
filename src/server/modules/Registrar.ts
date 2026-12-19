/** What whm asks of a company that registers domains. */
import { Context, Effect, type Redacted, Schema } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import { type RegistrarName, registrars, type RegistrarSettings } from "#domain/Modules";
import type { Registrant } from "#domain/Registrant";
import type { HostName } from "#domain/Text";

import type { ModuleError } from "./ModuleError.ts";
import { refused } from "./ModuleError.ts";

export interface Registration {
  readonly name: HostName;
  readonly years: number;
  /** Where the domain leads. Without any the registrar uses its own. */
  readonly nameservers: ReadonlyArray<HostName>;
  readonly registrant: Registrant;
  /** Whether the registrar hides who the registrant is. */
  readonly idProtection: boolean;
}

export interface Transfer extends Registration {
  /** Allows the transfer. Some registries do without. */
  readonly authCode: Redacted.Redacted | null;
}

export interface Availability {
  readonly name: HostName;
  readonly isAvailable: boolean;
  /** Whether the registry wants more for this name than for others. */
  readonly isPremium: boolean;
}

/** What the registrar knows of a domain. */
export interface Information {
  readonly status: "active" | "cancelled" | "expired" | "pending_transfer" | "transferred_away";
  readonly expiresOn: CalendarDate | null;
  readonly nameservers: ReadonlyArray<HostName>;
  readonly isLocked: boolean | null;
}

/** A registrar, opened with the account of the operator. */
export interface Registrar {
  readonly check: (names: ReadonlyArray<HostName>) => Effect.Effect<ReadonlyArray<Availability>, ModuleError>;
  /**
   * Registers a domain. An answer may get lost and the call be repeated, so a
   * driver that finds the domain in the operator's account reports success.
   */
  readonly register: (registration: Registration) => Effect.Effect<void, ModuleError>;
  readonly transfer: (transfer: Transfer) => Effect.Effect<void, ModuleError>;
  /** Adds years to the day on which the domain expires, which tells a repeated call from a new one. */
  readonly renew: (name: HostName, years: number, expiresOn: CalendarDate) => Effect.Effect<void, ModuleError>;
  readonly find: (name: HostName) => Effect.Effect<Information, ModuleError>;
  readonly setNameservers: (name: HostName, nameservers: ReadonlyArray<HostName>) => Effect.Effect<void, ModuleError>;
  readonly setLock: (name: HostName, isLocked: boolean) => Effect.Effect<void, ModuleError>;
  /** The code that allows the transfer to another registrar. Nothing if the registrar mails it to the registrant. */
  readonly authCode: (name: HostName) => Effect.Effect<Redacted.Redacted | null, ModuleError>;
}

/** How the core reaches a registrar of any kind. */
export interface RegistrarDriver {
  readonly open: (settings: Schema.Json) => Effect.Effect<Registrar, ModuleError>;
}

/** Makes a driver whose settings are checked before it sees them. */
export const define = <Name extends RegistrarName>(
  name: Name,
  open: (settings: RegistrarSettings<Name>) => Registrar,
): RegistrarDriver => ({
  open: (settings) =>
    Schema.decodeEffect(Schema.toCodecJson(registrars[name].settings))(settings).pipe(
      Effect.catchTag("SchemaError", (error) => refused(`The settings are incomplete: ${error.message}`)),
      Effect.map(open),
    ),
});

export class Registrars extends Context.Service<Registrars, Readonly<Record<RegistrarName, RegistrarDriver>>>()(
  "whm/server/modules/Registrars",
) {}
