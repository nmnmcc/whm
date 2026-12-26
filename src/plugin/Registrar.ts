/**
 * Companies that register domains. A registrar is made with `make`: its
 * settings, what it can do beyond what all of them do, the kinds of records
 * that it keeps, what the registries of its extensions ask beside the
 * contacts, and how it is opened.
 *
 * What a registry asks is data: fields by extension, which wsctl shows in its
 * forms and keeps with the domain. Those that wsctl knows are `Fields`, in
 * every language. Whoever uses them can take over a domain from a registrar
 * that uses them too, with all that was answered. Others are written as a
 * `RegistryField`, with words of the plugin.
 *
 * @since 0.1.0
 */
import type { Effect } from "effect";

import type { Ability } from "#domain/Modules";
import type { RecordKind } from "#domain/Zone";
import type { ModuleError } from "#server/modules/ModuleError";
import type { Asked, Basics, Extras } from "#server/modules/Registrar";

import { opening, type RegistrarKind, type Services, type Settings } from "./Kinds.ts";

export type { Cost } from "#domain/Costs";
export { FieldKey } from "#domain/CustomFields";
export type { Information, Verification } from "#domain/Domains";
export type { Ability } from "#domain/Modules";
export type { RecordedContacts, Registrant, Role } from "#domain/Registrant";
export type { RegistryField, RegistryValues } from "#domain/RegistryFields";
export { SigningKey } from "#domain/Signing";
export { Extension, extensionOf, HostName, type NameLanguage } from "#domain/Text";
export { Forward, type Forwarding, type Host, Ipv4, Ipv6, type RecordKind, type Zone, ZoneRecord } from "#domain/Zone";
export type {
  Asked,
  Availability,
  Contacts,
  ExtensionCosts,
  Holding,
  Premium,
  Registrar,
  Registration,
  Renewal,
  Transfer,
} from "#server/modules/Registrar";
export * as Attributes from "#server/modules/registrars/Attributes";
export * from "#server/modules/registrars/Common";
export * as Fields from "#server/modules/registrars/Fields";

type Offered<Can extends Ability> = Extract<Can, keyof Extras>;

/**
 * A registrar that does what it was made with, and nothing that wsctl would
 * not know of. What is only said of it, such as that it sells premium names,
 * is no function of its own.
 *
 * @since 0.1.0
 */
export type Able<Can extends Ability> = Basics &
  Pick<Extras, Offered<Can>> &
  Readonly<Partial<Record<Exclude<keyof Extras, Offered<Can>>, never>>>;

/**
 * Makes a registrar.
 *
 * @since 0.1.0
 */
export const make = <
  S extends Settings,
  const Can extends Exclude<Ability, "records"> = never,
  const Kinds extends ReadonlyArray<RecordKind> = readonly [],
>({
  abilities,
  fields = {},
  open,
  recordKinds,
  settings,
}: {
  readonly settings: S;
  /** What it can do that others cannot. That it has `records` is said by their kinds. */
  readonly abilities: ReadonlyArray<Can>;
  /** The kinds of records that it answers with for the names below a domain. Without any, it has no records. */
  readonly recordKinds?: Kinds;
  /** What the registries of some extensions ask beside the contacts, by the extension, such as `.co.uk`. */
  readonly fields?: Asked;
  readonly open: (
    settings: S["Type"],
  ) => Effect.Effect<
    Able<NoInfer<Can> | (NoInfer<Kinds> extends readonly [] ? never : "records")>,
    ModuleError,
    Services
  >;
}): RegistrarKind<S> => {
  const kept: ReadonlyArray<RecordKind> = recordKinds ?? [];
  return {
    settings,
    abilities: kept.length > 0 ? [...abilities, "records"] : abilities,
    recordKinds: kept,
    fields,
    open: opening(settings, open),
  };
};
