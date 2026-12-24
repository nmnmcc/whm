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
import { canHave } from "#domain/Modules";
import type { Item, NewService } from "#domain/Services";
import { extensionOf, isInternational } from "#domain/Text";
import { isOpenService } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as FirstPayments from "./FirstPayments.ts";
import * as Invoices from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, auditAccount, first, known, Office } from "./Operation.ts";
import { verifyRegistrant } from "./Places.ts";
import { abilitiesOf } from "./plugins/Registry.ts";
import * as Pricing from "./Pricing.ts";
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

/** What is chosen for the options of the product that is entered. */
const choicesIn = Effect.fnUntraced(function* (item: Item, { billing, choices }: NewService) {
  const { customer } = yield* Account;
  if (item._tag === "Custom") {
    return Array.isReadonlyArrayEmpty(choices) ? choices : yield* refuse("option_value_not_offered");
  }
  const product = yield* asked(Pricing.findProduct(item.productId, customer.currency));
  const buyer = { ...(yield* Pricing.buyerOf(customer)), seesHidden: true };
  const chosen = yield* Pricing.chosenFor(product, buyer, { choices, cycle: billing.cycle });
  return Array.map(chosen, Struct.get("choice"));
});

export const enterService = Effect.fn("Entering.enterService")(function* (entered: NewService) {
  const { billing, item, isInvoiced, password, registeredOn, ...values } = entered;
  const writer = yield* Writer;
  const vault = yield* Vault;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const parent = yield* parentOf(entered.parentId);
  const choices = yield* choicesIn(item, entered);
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
          suspendedOn: values.status === "suspended" ? today : null,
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
  if (isInvoiced) yield* bill(yield* FirstPayments.forService(service), entered.gateway);
  return id;
});

export const enterDomain = Effect.fn("Entering.enterDomain")(function* (input: NewDomain) {
  // A name that the registry asks more for is entered as any other, and its price is agreed.
  const { agreed, agreedExtras, isInvoiced, nextDue, premiumRenewal: _, ...values } = input;
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { gateway, language, name, registrar, registeredOn } = values;
  const extension = extensionOf(name);
  const offered =
    extension._tag === "Some" && (yield* read.query.tlds.findFirst({ where: { tld: extension.value } })) !== undefined;
  if (!offered) return yield* refuse("domain_not_offered");
  const registrant = yield* verifyRegistrant(values.registrant);
  if (Predicate.isNotNull(language) && !isInternational(name)) return yield* refuse("domain_language");
  const abilities = yield* abilitiesOf(registrar);
  if (!Array.every(agreedExtras, ({ extra }) => canHave(abilities, extra)))
    return yield* refuse("domain_extra_not_offered");
  const { id } = yield* known(
    first(
      writer
        .insert(tables.domains)
        .values({
          ...values,
          registrant,
          customerId: customer.id,
          kind: "register",
          recurringAmount: agreed,
          nextDue: isInvoiced ? registeredOn : nextDue,
          nextInvoice: nextDue,
        })
        .returning(),
    ),
  );
  yield* Effect.forEach(
    agreedExtras,
    ({ agreed: recurringAmount, extra }) => Domains.addExtra(id, { extra, recurringAmount }, "active"),
    { discard: true },
  );
  const domain = yield* Domains.domainFrom(id);
  yield* auditAccount({ _tag: "DomainEntered", ...Domains.reference(domain) });
  if (isInvoiced) yield* bill(yield* FirstPayments.forDomain(domain, "domain_renew"), gateway);
  return domain.id;
});
