/**
 * Services and domains that a customer has already, such as from another
 * system, as staff enter them. Only the records are made: no panel and no
 * registrar is told, nothing is taken off the stock, and there is no order.
 */
import { Array, Effect, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { agree } from "#domain/Discount";
import type { NewDomain } from "#domain/Domains";
import { usualDays } from "#domain/Invoices";
import type { Item, NewService } from "#domain/Services";
import { extensionOf } from "#domain/Text";
import { isOpenService } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Invoices from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { Account, accountWording, asked, auditAccount, first, known, Office } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { itemName } from "./Reference.ts";
import { Vault } from "./security/Vault.ts";
import * as Services from "./Services.ts";

/** Invoices the time until something is due, or the one payment for it. */
const bill = Effect.fnUntraced(function* (
  line: Invoices.Line,
  gateway: (typeof tables.services.$inferSelect)["gateway"],
) {
  const { today } = yield* Office;
  yield* Invoices.raise({
    lines: [line],
    due: CalendarDate.addDays(today, usualDays),
    owed: true,
    gateway: gateway ?? undefined,
    announce: true,
  });
});

/** The service that something is entered as an add-on for. */
const parentOf = Effect.fnUntraced(function* (id: NewService["parentId"]) {
  if (Predicate.isNull(id)) return undefined;
  const parent = yield* Services.serviceOf(id);
  return isOpenService(parent.status) ? parent : yield* refuse("service_not_active");
});

/** The product that is entered, with what is chosen for its options. */
const productIn = Effect.fnUntraced(function* (item: Item, { billing, choices }: NewService) {
  const { customer } = yield* Account;
  if (item._tag === "Custom") {
    return Array.isReadonlyArrayEmpty(choices) ? { product: null, choices } : yield* refuse("option_value_not_offered");
  }
  const product = yield* asked(Pricing.findProduct(item.productId, customer.currency));
  const buyer = { ...(yield* Pricing.buyerOf(customer)), seesHidden: true };
  const chosen = yield* Pricing.chosenFor(product, buyer, { choices, cycle: billing.cycle });
  return { product, choices: Array.map(chosen, Struct.get("choice")) };
});

export const enterService = Effect.fn("Entering.enterService")(function* (entered: NewService) {
  const { billing, item, isInvoiced, password, registeredOn, ...values } = entered;
  const writer = yield* Writer;
  const vault = yield* Vault;
  const wording = yield* accountWording;
  const { customer } = yield* Account;
  const parent = yield* parentOf(entered.parentId);
  const { choices, product } = yield* productIn(item, entered);
  const billed = Services.billingColumns(billing);
  const nextDue = isInvoiced && Predicate.isNotNull(billed.nextDue) ? registeredOn : billed.nextDue;
  const { id } = yield* known(
    first(
      writer
        .insert(tables.services)
        .values({
          anchorDay: CalendarDate.dayOfMonth(registeredOn),
          recurringAmount: agree(Amount.zero),
          ...values,
          ...Services.itemColumns(item),
          ...billed,
          nextDue,
          customerId: customer.id,
          domain: parent === undefined ? values.domain : parent.domain,
          password: password === undefined ? null : yield* vault.seal("service", password),
          choices,
          registeredOn,
        })
        .returning({ id: tables.services.id }),
    ),
  );
  yield* Services.reconcile({ id, status: "pending" }, null);
  const service = yield* Services.serviceFrom(id);
  yield* auditAccount({ _tag: "ServiceEntered", ...(yield* Services.reference(service)) });
  if (isInvoiced) {
    const period = billing._tag === "Once" ? undefined : { start: registeredOn, end: billing.nextDue };
    const name = wording.translate(itemName({ custom: service.custom, product }));
    yield* bill(
      {
        kind: "service",
        serviceId: id,
        description: Pricing.during(wording, Pricing.named(wording, name, service), period),
        amount: entered.firstAmount,
        taxable: product?.taxable ?? service.custom?.taxable ?? true,
        period,
      },
      entered.gateway,
    );
  }
  return id;
});

export const enterDomain = Effect.fn("Entering.enterDomain")(function* ({
  agreed,
  isInvoiced,
  nextDue,
  ...values
}: NewDomain) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { format, messages } = yield* accountWording;
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  const { firstAmount, gateway, name, registeredOn, years } = values;
  const extension = extensionOf(name);
  const offered =
    extension._tag === "Some" && (yield* read.query.tlds.findFirst({ where: { tld: extension.value } })) !== undefined;
  if (!offered) return yield* refuse("domain_not_offered");
  const domain = yield* known(
    first(
      writer
        .insert(tables.domains)
        .values({
          ...values,
          customerId: customer.id,
          kind: "register",
          recurringAmount: agreed,
          nextDue: isInvoiced ? registeredOn : nextDue,
          nextInvoice: nextDue,
        })
        .returning({ id: tables.domains.id, name: tables.domains.name }),
    ),
  );
  yield* auditAccount({ _tag: "DomainEntered", ...Domains.reference(domain) });
  if (isInvoiced) {
    yield* bill(
      {
        kind: "domain_renew",
        domainId: domain.id,
        description: messages.invoice.renewal(format.host(name), format.count(years)),
        amount: firstAmount,
        taxable: settings.taxDomains,
        period: { start: registeredOn, end: nextDue },
      },
      gateway,
    );
  }
  return domain.id;
});
