/** What servers and registrars have and no record here knows, and what staff enter of it. */
import { Schema } from "effect";

import { Price } from "./Amount.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { StrayAccount } from "./Comparison.ts";
import { Cycle } from "./Cycle.ts";
import { CustomerId, ProductId, ServerId } from "./Ids.ts";
import { PanelName, RegistrarName } from "./Modules.ts";
import { Currency } from "./Money.ts";
import { ProductName } from "./Reference.ts";
import { ServerTrouble } from "./Servers.ts";
import { few, Refusal, some } from "./Several.ts";
import { HostName } from "./Text.ts";

/** What tells one of them apart from all others. */
export const Thing = Schema.TaggedUnion({
  /** An account of a server, by its ID there. */
  Account: { serverId: ServerId, account: Schema.String },
  Domain: { registrar: RegistrarName, name: HostName },
});
export type Thing = typeof Thing.Type;

export const Unentered = Schema.TaggedUnion({
  Account: {
    server: Schema.Struct({ id: ServerId, name: Schema.String, module: PanelName }),
    ...StrayAccount.fields,
    /** The product that is set up with its plan, if there is one. */
    productId: Schema.NullOr(ProductId),
  },
  Domain: {
    registrar: RegistrarName,
    name: HostName,
    /** Nothing where the registrar does not say it of all its domains at once. */
    expiresOn: Schema.NullOr(CalendarDate),
    isLocked: Schema.NullOr(Schema.Boolean),
  },
});
export type Unentered = typeof Unentered.Type;

/** Who was asked. */
export const Source = Schema.TaggedUnion({
  Server: { id: ServerId, name: Schema.String },
  Registrar: { name: RegistrarName },
});
export type Source = typeof Source.Type;

export const UnenteredView = Schema.Struct({
  /** When all of them were asked. */
  at: Schema.DateTimeUtc,
  found: Schema.Array(Unentered),
  /** Those that did not answer, of whose things nothing is known. */
  silent: Schema.Array(Schema.Struct({ source: Source, trouble: ServerTrouble })),
  /** What staff have hidden, as none of it is a customer's. */
  hidden: Schema.Array(Unentered),
  /** What accounts can become. Those of a panel can only become the products that it sets up. */
  products: Schema.Array(
    Schema.Struct({ ...ProductName.fields, module: Schema.NullOr(PanelName), cycles: Schema.Array(Cycle) }),
  ),
  /** That of the operator, for prices as long as no customer is chosen. */
  currency: Currency,
});
export type UnenteredView = typeof UnenteredView.Type;

const common = {
  customerId: CustomerId,
  /** The first day that is not paid for. Without one it is found: in the cycle since the account was made, or the end of the domain. */
  nextDue: Schema.NullOr(CalendarDate),
  /** What each period costs, before the discount of the customer's group. Without one it is as in the price list. */
  price: Schema.NullOr(Price),
};

export const Entry = Schema.TaggedUnion({
  Account: { ...Thing.cases.Account.fields, ...common, productId: ProductId, cycle: Cycle },
  Domain: { ...Thing.cases.Domain.fields, ...common },
  /** Something that no server and no registrar tells of. */
  Other: { ...common, productId: ProductId, cycle: Cycle, domain: Schema.NullOr(HostName) },
});
export type Entry = typeof Entry.Type;
export type AccountEntry = Extract<Entry, { readonly _tag: "Account" }>;

/** What is entered at once. One that is refused does not keep the others from it. */
export const Entries = Schema.Struct({
  entries: some(Entry),
  /** Whether the panels give the accounts the plans of their products again. */
  isAligned: Schema.Boolean,
  /** Whether customers get the mail with which a service begins. */
  isMailed: Schema.Boolean,
  /** What is hidden from now on, as it is nobody's. */
  hidden: few(Thing),
});
export type Entries = typeof Entries.Type;

export const EntriesResult = Schema.Struct({
  entered: Schema.Int,
  /** Those that stay as they are, by their place among the entries and by what they are called, and why. */
  left: Schema.Array(Schema.Struct({ entry: Schema.Int, name: Schema.String, ...Refusal.fields })),
});
export type EntriesResult = typeof EntriesResult.Type;

export const Hiding = Schema.Struct({
  things: some(Thing),
  isHidden: Schema.Boolean,
});
export type Hiding = typeof Hiding.Type;
