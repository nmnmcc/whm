/**
 * The language in which staff say which customers they mean, by what is known
 * of them and by what they have. A list that is empty asks for nothing, and
 * one with entries for any of them. Everything that is asked for must be so.
 */
import { Schema } from "effect";

import { CalendarDate, isBefore } from "./CalendarDate.ts";
import { longest, Shape } from "./CustomFields.ts";
import { Cycle } from "./Cycle.ts";
import { CustomerGroupId, FieldId, ProductId, ServerId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { fitting } from "./Problem.ts";
import { CountryCode, Extension } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { CustomerStatus, DomainStatus, ServiceStatus } from "./Vocabulary.ts";

const some = <S extends Schema.Constraint>(one: S) => Schema.Array(one).check(Schema.isMaxLength(500));

/** Which services are meant. */
export const ServiceConditions = Schema.Struct({
  products: some(ProductId),
  servers: some(ServerId),
  /** Products that are running as add-ons of the service. */
  addons: some(ProductId),
  cycles: some(Cycle),
  statuses: some(ServiceStatus),
});
export type ServiceConditions = typeof ServiceConditions.Type;

/** Which domains are meant. */
export const DomainConditions = Schema.Struct({ extensions: some(Extension), statuses: some(DomainStatus) });
export type DomainConditions = typeof DomainConditions.Type;

const Many = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1_000_000 }));

/** How many of something a customer has. Both zero means that they have none. */
const quantity = { atLeast: Many, atMost: Schema.NullOr(Many) };
const isRange = ({ atLeast, atMost }: { readonly atLeast: number; readonly atMost: number | null }) =>
  atMost === null || atMost >= atLeast;

/** How many services of a kind a customer has. */
export const ServicesOwned = Schema.Struct({ ...ServiceConditions.fields, ...quantity }).check(
  fitting("atMost", "maximum_after_minimum", isRange),
);
export type ServicesOwned = typeof ServicesOwned.Type;

/** How many domains of a kind a customer has. */
export const DomainsOwned = Schema.Struct({ ...DomainConditions.fields, ...quantity }).check(
  fitting("atMost", "maximum_after_minimum", isRange),
);
export type DomainsOwned = typeof DomainsOwned.Type;

const few = Schema.isMaxLength(10);

/** What a custom field of customers holds: one of some values, or anything if none are named. A ticked box is filled in. */
export const FieldCondition = Schema.Struct({
  field: FieldId,
  is: some(Schema.String.check(Schema.isMaxLength(longest))),
});
export type FieldCondition = typeof FieldCondition.Type;

export const CustomerConditions = Schema.Struct({
  statuses: some(CustomerStatus),
  groups: some(CustomerGroupId),
  countries: some(CountryCode),
  languages: some(Language),
  /** The first and the last day on which they can have registered. */
  registeredFrom: Schema.NullOr(CalendarDate),
  registeredUntil: Schema.NullOr(CalendarDate),
  services: Schema.Array(ServicesOwned).check(few),
  domains: Schema.Array(DomainsOwned).check(few),
  fields: Schema.Array(FieldCondition).check(few),
}).check(
  fitting(
    "registeredUntil",
    "end_after_start",
    ({ registeredFrom, registeredUntil }) =>
      registeredFrom === null || registeredUntil === null || !isBefore(registeredUntil, registeredFrom),
  ),
);
export type CustomerConditions = typeof CustomerConditions.Type;

export const anyService: ServiceConditions = { products: [], servers: [], addons: [], cycles: [], statuses: [] };

export const anyCustomer: CustomerConditions = {
  statuses: [],
  groups: [],
  countries: [],
  languages: [],
  registeredFrom: null,
  registeredUntil: null,
  services: [],
  domains: [],
  fields: [],
};

/** What conditions can name: what the operator has, and the countries and extensions that occur. */
export const Choices = Schema.Struct({
  groups: Schema.Array(Schema.Struct({ id: CustomerGroupId, name: Schema.String })),
  products: Schema.Array(Schema.Struct({ id: ProductId, name: TranslatedLine })),
  /** The products that can be added to others. */
  addons: Schema.Array(Schema.Struct({ id: ProductId, name: TranslatedLine })),
  /** Only for staff who may see services. */
  servers: Schema.Array(Schema.Struct({ id: ServerId, name: Schema.String })),
  countries: Schema.Array(CountryCode),
  extensions: Schema.Array(Extension),
  /** The custom fields of customers but passwords. */
  fields: Schema.Array(Schema.Struct({ id: FieldId, name: TranslatedLine, shape: Shape })),
});
export type Choices = typeof Choices.Type;
