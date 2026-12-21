/** What a view says of another record: what it is called, and the ID that leads to it. */
import { Schema } from "effect";

import { CustomerId, DomainId, InvoiceId, OrderId, ProductId, ServiceId, UserId } from "./Ids.ts";
import { HostName } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";
import { Hue, InvoiceStatus } from "./Vocabulary.ts";

/** The group that a customer belongs to, with the colour by which staff recognise it. */
export const GroupName = Schema.Struct({ name: Schema.String, hue: Schema.NullOr(Hue) });

export const CustomerName = Schema.Struct({
  id: CustomerId,
  name: Schema.String,
  group: Schema.NullOr(GroupName),
});
/** Someone who signs in to accounts. */
export const UserName = Schema.Struct({ id: UserId, name: Schema.String });

export const DomainName = Schema.Struct({ id: DomainId, name: HostName });
export const OrderName = Schema.Struct({ id: OrderId, number: Schema.String });
export const ProductName = Schema.Struct({ id: ProductId, name: TranslatedLine });

/** A service is known by its product and, if it has one, by its domain. */
export const ServiceName = Schema.Struct({ id: ServiceId, product: TranslatedLine, domain: Schema.NullOr(HostName) });

/** An invoice has no number as long as it is a draft. */
export const InvoiceName = Schema.Struct({
  id: InvoiceId,
  number: Schema.NullOr(Schema.String),
  status: InvoiceStatus,
});
