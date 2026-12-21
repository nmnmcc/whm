/** What something costs until it is due for the first time, or once, as the line of an invoice. */
import { Effect, Predicate } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";

import type * as Domains from "./Domains.ts";
import type * as Invoices from "./Invoices.ts";
import { accountWording, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { itemName } from "./Reference.ts";
import * as Services from "./Services.ts";

/** The time between two days, unless one of them is missing or there is none between them. */
const between = (start: CalendarDate | null, end: CalendarDate | null) =>
  Predicate.isNull(start) || Predicate.isNull(end) || start >= end ? undefined : { start, end };

export const forService = Effect.fn("FirstPayments.forService")(function* (service: Services.Service) {
  const wording = yield* accountWording;
  const product = (yield* Services.productOf(service)) ?? null;
  const { custom, firstAmount, id, nextDue, nextInvoice } = service;
  const period = between(nextDue, nextInvoice);
  const name = wording.translate(itemName({ custom, product }));
  return {
    kind: "service",
    serviceId: id,
    description: Pricing.during(wording, Pricing.named(wording, name, service), period),
    amount: firstAmount,
    taxable: product?.taxable ?? custom?.taxable ?? true,
    period,
  } satisfies Invoices.Line;
});

export const forDomain = Effect.fn("FirstPayments.forDomain")(function* (
  domain: Pick<Domains.Domain, "firstAmount" | "id" | "name" | "nextDue" | "nextInvoice" | "years">,
  kind: "domain_register" | "domain_renew" | "domain_transfer",
) {
  const { format, messages } = yield* accountWording;
  const { settings } = yield* Office;
  const { firstAmount, id, name, nextDue, nextInvoice, years } = domain;
  const { registration, renewal, transfer } = messages.invoice;
  const describe = { domain_register: registration, domain_transfer: transfer, domain_renew: renewal }[kind];
  return {
    kind,
    domainId: id,
    description: describe(format.host(name), format.count(years)),
    amount: firstAmount,
    taxable: settings.taxDomains,
    period: between(nextDue, nextInvoice),
  } satisfies Invoices.Line;
});
