/**
 * What each message is about, as it is at the moment when the message goes
 * out. What is gone, or is not so any more, is not found: nobody is reminded
 * of an invoice that is paid by now.
 */
import { Array, type DateTime, Effect, Option, Predicate, Record, Redacted, Struct } from "effect";

import { Activity } from "#domain/Activity";
import * as Amount from "#domain/Amount";
import { addDays, CalendarDate, daysUntil, startOfMonth } from "#domain/CalendarDate";
import type { DailyCount } from "#domain/DailyWork";
import type { Taxable } from "#domain/Discount";
import { NotFound } from "#domain/Errors";
import { daysOf } from "#domain/Extensions";
import type {
  CancelRequestId,
  CorrectionId,
  CustomerId,
  DisputeId,
  DomainId,
  InvoiceId,
  JointPaymentId,
  OrderId,
  PayableId,
  ProjectId,
  ProjectMessageId,
  QuoteId,
  QuoteMessageId,
  ServiceId,
  TemplateId,
  TicketFeeId,
  TicketId,
  TicketReplyId,
  TransactionId,
} from "#domain/Ids";
import { IssuedStatus } from "#domain/Invoices";
import { Language } from "#domain/Language";
import {
  About as Matter,
  type GivenService,
  Message,
  needsOfMail,
  type Purpose,
  type Returned,
  type WordedName,
} from "#domain/Message";
import { Quantity } from "#domain/Metering";
import type { Currency } from "#domain/Money";
import { WithdrawnStatus } from "#domain/Orders";
import type { QuoteView } from "#domain/Quotes";
import * as Rate from "#domain/Rate";
import { needsOfHit } from "#domain/Search";
import { Suspension } from "#domain/Suspension";
import * as Tax from "#domain/Tax";
import { confirmed, read as readTaxId } from "#domain/TaxId";
import { type VariableOf, usualDelivery } from "#domain/Templates";
import type { InEach, Translated } from "#domain/Translated";
import {
  type DomainStatus,
  type InvoiceStatus,
  LiveDomainStatus,
  LiveServiceStatus,
  type ReplyAuthor,
  RunningServiceStatus,
  ServiceStatus,
} from "#domain/Vocabulary";
import { permissionsIn } from "#localization/Allowed";
import { cellText, differencesOf, moduleName, paidWith, paymentName } from "#localization/Cells";
import { counted } from "#localization/Counted";
import { haltText, troubleText } from "#localization/Refusals";
import { projectStatusName } from "#localization/Statuses";
import { shown } from "#localization/Sums";

import * as Affiliates from "../Affiliates.ts";
import * as Ahead from "../Ahead.ts";
import type { StoredFile } from "../Attachments.ts";
import * as Books from "../Books.ts";
import { policyOf } from "../Corrections.ts";
import * as CustomFields from "../CustomFields.ts";
import * as DailyHistory from "../DailyHistory.ts";
import { Database } from "../database/Database.ts";
import type * as tables from "../database/schema/index.ts";
import * as Dispatches from "../Dispatches.ts";
import * as Domains from "../Domains.ts";
import * as Fees from "../Fees.ts";
import * as ForwardConsents from "../ForwardConsents.ts";
import * as GuestKeys from "../GuestKeys.ts";
import { tellingOf } from "../hooks/Telling.ts";
import * as Invoices from "../Invoices.ts";
import { balanceOf, type Invoice, nameOf } from "../Ledger.ts";
import * as Logs from "../Logs.ts";
import * as Metering from "../Metering.ts";
import * as Modules from "../Modules.ts";
import { asked, Office, ofAccount } from "../Operation.ts";
import * as OwnInvoices from "../OwnInvoices.ts";
import { wayIn } from "../PanelChoices.ts";
import * as Payables from "../Payables.ts";
import * as Payments from "../Payments.ts";
import { agreedFor, withPlanned } from "../PlannedPrices.ts";
import * as PriceChanges from "../PriceChanges.ts";
import * as Pricing from "../Pricing.ts";
import * as Quotes from "../Quotes.ts";
import { itemName, itemTaxable, ofName, ofPayer, ofProduct, ofService, payerFrom } from "../Reference.ts";
import { Vault } from "../security/Vault.ts";
import * as Services from "../Services.ts";
import * as Site from "../Site.ts";
import { shared } from "../Support.ts";
import * as Taxes from "../Taxes.ts";
import type { Wording } from "../Wording.ts";
import type { Enclosure } from "./Enclosures.ts";
import { type Fact, type Facts, type FactsFor, hidden, itemsOf, valuesOf } from "./Facts.ts";
import { drawn, type Passage, passageOf } from "./Passage.ts";
import type { Reader } from "./Readers.ts";

export interface Ticket {
  readonly id: typeof tables.tickets.$inferSelect.id;
  readonly number: string;
  /** The message of it that the mail repeats, if it does. */
  readonly replyId: TicketReplyId | null;
  readonly department: Pick<typeof tables.departments.$inferSelect, "email" | "id">;
  readonly assigneeId: typeof tables.tickets.$inferSelect.assigneeId;
  /** Whoever opened it without an account. */
  readonly guest: { readonly name: string; readonly email: string } | null;
}

/** What a mail is made of: its words, who sends it to whom besides, and what goes along. */
export type Template = Pick<typeof tables.mailTemplates.$inferSelect, "delivery" | "drafts"> & {
  readonly id?: TemplateId;
  readonly files: ReadonlyArray<StoredFile>;
};

interface About<Told extends Facts> {
  readonly facts: (wording: Wording, reader: Reader) => Told;
  /** What is used for this occasion in place of the template of the message. */
  readonly template?: Template | undefined;
  readonly ticket?: Ticket;
  /** What those read whom wsctl does not know, if not the language of the operator. */
  readonly language?: Language;
  /** Files that say what the mail says, and are made with it. */
  readonly enclosures?: ReadonlyArray<Enclosure>;
}
export type Subject = About<Facts>;

const money = (amount: Amount.Amount, { code, decimals }: Currency) => ({
  amount,
  currency: { code, decimals },
});

interface Line {
  readonly description: string;
  readonly amount: Amount.Amount;
}

/** What something costs, line by line. Taxes are only among them if they come on top. */
const costOf = (
  lines: ReadonlyArray<Line>,
  taxes: ReadonlyArray<Tax.Charged>,
  isInclusive: boolean,
  currency: Currency,
  { format, messages }: Wording,
) => {
  const named = isInclusive ? [] : Array.map(taxes, ({ amount, name }) => ({ description: name, amount }));
  const written = Array.map([...lines, ...named], ({ amount, description }) => ({
    description,
    amount: format.money(money(amount, currency)),
  }));
  return { lines: written, items: itemsOf(written, messages) };
};

/** How many differences at registrars a mail tells. The page has all of them. */
const mostFindings = 50;

const costOfInvoice = (invoice: Omit<Invoice, "corrections">, currency: Currency, wording: Wording) => {
  const policy = policyOf(invoice);
  const taxes = Tax.charges(policy, invoice.items, wording.translate, invoice);
  return costOf(shown(invoice, invoice.items, wording), taxes, policy.inclusive, currency, wording);
};

/** On which day an unpaid invoice is charged by itself, and with what. Nothing if that does not happen. */
const chargeOf = Effect.fnUntraced(function* (
  invoice: Pick<
    Invoice,
    "chargesTried" | "credit" | "customerId" | "dueOn" | "gateway" | "hold" | "id" | "owed" | "paid" | "payable"
  >,
) {
  const day = Invoices.nextCharge(invoice, yield* Office);
  const chargedFor = yield* ofAccount(invoice.customerId)(Payments.charged);
  const [method] = chargedFor(invoice.gateway, balanceOf(invoice), invoice.id);
  return ({ format }: Wording) =>
    day === null || method === undefined
      ? { chargeOn: "", payMethod: "" }
      : { chargeOn: format.day(day), payMethod: method.label };
});

/** When an invoice was paid, and with what. */
const paymentOf = Effect.fnUntraced(function* ({
  customerId,
  id,
  paidOn,
}: Pick<Invoice, "customerId" | "id" | "paidOn">) {
  const payments = yield* ofAccount(customerId)(OwnInvoices.paymentsOf(id));
  const modules = yield* Modules.namedOpenly;
  return (wording: Wording) => ({
    paidOn: paidOn === null ? "" : wording.format.day(paidOn),
    payMethod: paidWith(wording, { modules, translate: wording.translate }, payments),
  });
});

/** What debit notes added is on them. */
const withItems = { items: { where: { correctionId: { isNull: true } }, orderBy: { id: "asc" } } } as const;
const withMoney = { customer: { with: { money: true } } } as const;

/** A mail about an account and another one. */
const aboutOther = Effect.fnUntraced(function* ({
  customerId: id,
  email,
  other,
}: {
  readonly customerId: CustomerId;
  readonly email: string;
  readonly other: string;
}) {
  const { read } = yield* Database;
  const { name } = yield* asked(read.query.customers.findFirst({ where: { id } }));
  return { facts: () => ({ customer: name, other, email }) };
});

const aboutInvoice = (...statuses: ReadonlyArray<InvoiceStatus>) =>
  Effect.fnUntraced(function* ({ invoiceId: id }: { readonly invoiceId: InvoiceId }) {
    const { read } = yield* Database;
    const invoice = yield* asked(
      read.query.invoices.findFirst({
        where: { id, status: { in: [...statuses] } },
        with: { ...withItems, ...withMoney },
      }),
    );
    const currency = invoice.customer.money;
    const link = yield* Site.invoicePage(id);
    return {
      invoice,
      facts: (wording: Wording) => ({
        invoice: invoice.number ?? "",
        ...costOfInvoice(invoice, currency, wording),
        total: wording.format.money(money(invoice.status === "paid" ? invoice.payable : invoice.total, currency)),
        balance: wording.format.money(money(balanceOf(invoice), currency)),
        issuedOn: wording.format.day(invoice.issuedOn),
        dueOn: wording.format.day(invoice.dueOn),
        link: link.href,
      }),
    };
  });

/** An invoice that is to be paid, with what is charged for it by itself. */
const aboutUnpaid = Effect.fnUntraced(function* (message: { readonly invoiceId: InvoiceId }) {
  const { facts, invoice } = yield* aboutInvoice("unpaid")(message);
  const charge = yield* chargeOf(invoice);
  return { facts: (wording: Wording) => ({ ...facts(wording), ...charge(wording) }) };
});

/** A quote that its reader can accept. */
const aboutOpenQuote = Effect.fnUntraced(function* ({ quoteId: id }: { readonly quoteId: QuoteId }) {
  const { own: quote } = yield* Quotes.find(id);
  if (quote.stage !== "delivered") return yield* new NotFound();
  const { href } = yield* Site.quotePage(id);
  return {
    quote,
    facts: (wording: Wording, { customerId }: Reader) => ({
      ...termsOf(quote, wording),
      validUntil: wording.format.day(quote.validUntil),
      // Only who has an account can open the page.
      link: customerId === null ? "" : href,
    }),
  };
});

const aboutQuoteMessage = Effect.fnUntraced(function* (id: QuoteMessageId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.quoteMessages.findFirst({
      where: { id },
      with: {
        admin: { columns: { name: true } },
        quote: {
          columns: { id: true, number: true, subject: true },
          with: { customer: { columns: { name: true } } },
        },
      },
    }),
  );
});

const aboutProjectMessage = Effect.fnUntraced(function* (id: ProjectMessageId) {
  const { read } = yield* Database;
  return yield* asked(
    read.query.projectMessages.findFirst({
      where: { id },
      with: { project: { columns: { id: true, title: true } }, admin: { columns: { name: true } } },
    }),
  );
});

/** What was handed over, as one reads it: the services as they are called, and the domains. */
const handedOver = Effect.fnUntraced(function* (
  services: ReadonlyArray<typeof GivenService.Type>,
  ids: ReadonlyArray<DomainId>,
) {
  const { read } = yield* Database;
  const domains = yield* read.query.domains.findMany({
    where: { id: { in: [...ids] } },
    columns: { name: true },
    orderBy: { id: "asc" },
  });
  if (services.length + domains.length === 0) return yield* new NotFound();
  return ({ format, messages, translate }: Wording) =>
    format.list([
      ...Array.map(services, ({ domain, product }) => {
        const name = translate(product);
        return domain === null ? name : messages.invoice.named(name, format.host(domain));
      }),
      ...Array.map(domains, ({ name }) => format.host(name)),
    ]);
});

/** What somebody has taken over, as it is now. */
const namesOf = Effect.fnUntraced(function* (holdings: {
  readonly services: ReadonlyArray<ServiceId>;
  readonly domains: ReadonlyArray<DomainId>;
}) {
  const { read } = yield* Database;
  const services = yield* read.query.services.findMany({
    ...ofService,
    where: { id: { in: [...holdings.services] } },
    orderBy: { id: "asc" },
  });
  return yield* handedOver(
    Array.map(services, (service) => ({ product: itemName(service), domain: service.domain })),
    holdings.domains,
  );
});

const idsOf = <Id>(ids: ReadonlyArray<Id | null>) => Array.dedupe(Array.filter(ids, Predicate.isNotNull));

/** What an invoice is for, as far as it has a name of its own. */
const holdingsOn = Effect.fnUntraced(function* (
  items: ReadonlyArray<{ readonly domainId: DomainId | null; readonly serviceId: ServiceId | null }>,
) {
  return yield* namesOf({
    services: idsOf(Array.map(items, Struct.get("serviceId"))),
    domains: idsOf(Array.map(items, Struct.get("domainId"))),
  }).pipe(Effect.catchTag("NotFound", () => Effect.succeed(() => "")));
});

/** Money that staff have entered, and what became of it. What was struck out again is no news. */
const aboutMoney = Effect.fnUntraced(function* ({ transactionId: id }: { readonly transactionId: TransactionId }) {
  const { read } = yield* Database;
  const found = yield* asked(
    read.query.transactions.findFirst({
      where: { id, isStruck: false },
      with: {
        customer: { columns: { credit: true }, with: { money: true } },
        credit: { columns: { id: true } },
        allocations: { with: { invoice: { columns: { id: true, number: true } } }, orderBy: { invoiceId: "asc" } },
      },
    }),
  );
  const { allocations, amount, credit: changes, customer, paidOn, reference } = found;
  const { href: link } = yield* Site.statementPage({ from: startOfMonth(paidOn), until: paidOn });
  return {
    facts: ({ format }: Wording) => ({
      amount: format.money(money(amount < 0 ? Amount.negate(amount) : amount, customer.money)),
      day: format.day(paidOn),
      reference,
      invoice: format.list(Array.map(allocations, ({ invoice }) => nameOf(invoice))),
      credit: Array.isReadonlyArrayEmpty(changes) ? "" : format.money(money(customer.credit, customer.money)),
      link,
    }),
  };
});

const aboutPayable = Effect.fnUntraced(function* ({ payableId: id }: { readonly payableId: PayableId }) {
  const invoices = Array.filter(
    yield* Payables.invoicesOf(id, yield* Payables.ownerOf(id)),
    ({ status }) => status === "unpaid",
  );
  if (!Array.isReadonlyArrayNonEmpty(invoices)) return yield* new NotFound();
  const { read } = yield* Database;
  const { customerId, dueOn } = invoices[0];
  const { money: currency } = yield* asked(
    read.query.customers.findFirst({ where: { id: customerId }, with: { money: true } }),
  );
  const { href: link } = yield* Payables.pageOf({ id });
  return {
    invoices,
    facts: ({ format }: Wording) => ({
      invoice: format.list(Array.map(invoices, nameOf)),
      balance: format.money(money(Payables.balanceOf(invoices), currency)),
      dueOn: format.day(dueOn),
      link,
    }),
  };
});

const aboutLink = Effect.fnUntraced(function* (jointPaymentId: JointPaymentId) {
  const { read } = yield* Database;
  const { jointPayment, ...link } = yield* asked(
    read.query.paymentLinks.findFirst({
      where: { jointPaymentId },
      with: { jointPayment: { with: { customer: { with: { money: true } } } } },
    }),
  );
  return { ...link, customer: jointPayment.customer };
});

const aboutReturn = Effect.fnUntraced(function* ({ amount, invoiceId: id }: Returned) {
  const { read } = yield* Database;
  const invoice = yield* asked(read.query.invoices.findFirst({ where: { id } }));
  const { href: link } = yield* Site.invoicePage(id);
  return {
    facts: ({ format }: Wording) => ({ invoice: invoice.number ?? "", amount: format.money(amount), link }),
  };
});

const aboutCorrection = Effect.fnUntraced(function* ({ correctionId: id }: { readonly correctionId: CorrectionId }) {
  const { read } = yield* Database;
  const { invoice, number, reason, total } = yield* asked(
    read.query.corrections.findFirst({ where: { id }, with: { invoice: { with: withMoney } } }),
  );
  const currency = invoice.customer.money;
  const { href: link } = yield* Site.invoicePage(invoice.id);
  return {
    facts: ({ format }: Wording) => ({
      note: number,
      invoice: invoice.number ?? "",
      reason,
      total: format.money(money(total, currency)),
      balance: format.money(money(balanceOf(invoice), currency)),
      dueOn: format.day(invoice.dueOn),
      link,
    }),
  };
});

const findOrder = Effect.fnUntraced(function* (id: OrderId) {
  const { read } = yield* Database;
  const order = yield* asked(
    read.query.orders.findFirst({ where: { id }, with: { invoice: { with: withItems }, ...withMoney } }),
  );
  const { customer, invoice } = order;
  const factsOf = (wording: Wording) => ({
    order: order.number,
    customer: customer.name,
    ...(Predicate.isNull(invoice) ? { items: "", lines: [] } : costOfInvoice(invoice, customer.money, wording)),
    total: wording.format.money(money(order.total, customer.money)),
  });
  return { invoice, factsOf };
});

const aboutService = (...statuses: ReadonlyArray<ServiceStatus>) =>
  Effect.fnUntraced(function* (id: ServiceId) {
    const { read } = yield* Database;
    const service = yield* asked(
      read.query.services.findFirst({
        where: { id, status: { in: [...statuses] } },
        with: {
          customer: ofPayer,
          product: { with: { farewell: { with: { files: true } }, welcome: { with: { files: true } } } },
          server: true,
        },
      }),
    );
    const link = yield* Site.servicePage(id);
    const factsOf = ({ format, translate }: Wording) => ({
      product: translate(itemName(service)),
      domain: service.domain === null ? "" : format.host(service.domain),
      link: link.href,
    });
    return { service, factsOf };
  });

/** What a service costs from now on, and with the taxes that its customer pays. Nothing if it costs nothing. */
const priceOf = Effect.fnUntraced(function* ({
  customer,
  ...service
}: Effect.Success<ReturnType<ReturnType<typeof aboutService>>>["service"]) {
  const price = payerFrom(customer, yield* Taxes.now).due(service.recurringAmount, itemTaxable(service));
  return ({ format }: Wording) => (price.amount > 0 ? format.money(price) : "");
});

/** The end of a service that was asked for, also one that has come before the mail about it is written. */
const aboutEnding = Effect.fnUntraced(function* (id: CancelRequestId) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const { endsOn, reason, serviceId } = yield* asked(
    read.query.cancelRequests.findFirst({ where: { id, withdrawnOn: { isNull: true } } }),
  );
  const { factsOf } = yield* aboutService(...ServiceStatus.literals)(serviceId);
  const isAhead = endsOn > today;
  return {
    isAhead,
    facts: (wording: Wording) => ({
      ...factsOf(wording),
      endsOn: isAhead ? wording.format.day(endsOn) : "",
      reason,
    }),
  };
});

/** Everything with which someone gets to a service. */
const aboutAccess = (...statuses: ReadonlyArray<ServiceStatus>) =>
  Effect.fnUntraced(function* (id: ServiceId) {
    const vault = yield* Vault;
    const { service, factsOf } = yield* aboutService(...statuses)(id);
    const password = service.password === null ? "" : yield* vault.open("service", service.password);
    const serviceFields = yield* CustomFields.textsOf(
      { _tag: "Service", serviceId: id, productId: service.productId },
      "customer",
    );
    const server = yield* wayIn(service);
    const price = yield* priceOf(service);
    const renewsOn = Services.nextPayment(service);
    const facts = (wording: Wording, { getsIn }: Reader) => ({
      ...factsOf(wording),
      renewsOn: renewsOn === null ? "" : wording.format.day(renewsOn),
      price: renewsOn === null ? "" : price(wording),
      server: server?.hostname ?? "",
      ip: service.ip === "" ? (server?.ip ?? "") : service.ip,
      nameservers: Array.join(server?.nameservers ?? [], "\n"),
      username: service.username,
      password: getsIn ? password : hidden(password),
      serviceFields,
    });
    return { service, facts };
  });

const aboutDomain = Effect.fnUntraced(function* ({ domainId: id }: { readonly domainId: DomainId }) {
  const { read } = yield* Database;
  const { name, expiresOn } = yield* asked(read.query.domains.findFirst({ where: { id } }));
  const link = yield* Site.domainPage(name);
  return {
    facts: ({ format }: Wording) => ({
      domain: format.host(name),
      expiresOn: expiresOn === null ? "" : format.day(expiresOn),
      link: link.href,
    }),
  };
});

/** What becomes of a domain that expires, unless someone does something. */
const prospectOf = (
  domain: Pick<typeof tables.domains.$inferSelect, "autoRenew" | "expiresOn" | "nextDue" | "status">,
  price: string,
  { renewal }: Wording["messages"]["mail"],
): string => (Domains.awaitsRenewal(domain) ? renewal.paid : domain.autoRenew ? renewal.automatic(price) : renewal.off);

/** The expiry of a domain. Whoever it is registered for may not have the account that its page belongs to. */
const aboutExpiry = (...statuses: ReadonlyArray<DomainStatus>) =>
  Effect.fnUntraced(function* ({ domainId: id }: { readonly domainId: DomainId }) {
    const { read } = yield* Database;
    const { settings } = yield* Office;
    const { customer: payer, ...domain } = yield* asked(
      read.query.domains.findFirst({
        where: { id, status: { in: [...statuses] }, expiresOn: { isNotNull: true } },
        with: { customer: { ...ofPayer, columns: { ...ofPayer.columns, groupId: true } }, ...withPlanned },
      }),
    );
    const prices = { currency: payer.money.code, groupId: payer.groupId };
    const late = yield* Domains.lateTerms(domain, yield* Pricing.findExtension(prices, domain.extension));
    const { href } = yield* Site.domainPage(domain.name);
    const { due } = payerFrom(payer, yield* Taxes.now);
    const agreed = agreedFor(domain.recurringAmount, domain.planned, domain.nextDue);
    const renewal = due(agreed, { taxable: settings.taxDomains });
    // One that is to be paid says itself what it costs.
    const invoice = yield* read.query.invoices.findFirst({
      where: { customerId: domain.customerId, status: "unpaid", items: { domainId: id } },
      orderBy: { dueOn: "asc", id: "asc" },
      with: withMoney,
    });
    return {
      facts: (wording: Wording, { customerId }: Reader) => {
        const { format, messages } = wording;
        const day = (one: CalendarDate | null) => (Predicate.isNull(one) ? "" : format.day(one));
        const isTheirs = customerId === domain.customerId;
        const unpaid =
          invoice === undefined || !isTheirs
            ? { invoice: "", balance: "", dueOn: "" }
            : {
                invoice: nameOf(invoice),
                balance: format.money(money(balanceOf(invoice), invoice.customer.money)),
                dueOn: format.day(invoice.dueOn),
              };
        return {
          ...unpaid,
          domain: format.host(domain.name),
          expiresOn: day(domain.expiresOn),
          renewableUntil: day(domain.expiresOn && addDays(domain.expiresOn, daysOf(late))),
          renewal: prospectOf(domain, format.money(renewal), messages.mail),
          link: isTheirs ? href : "",
        };
      },
    };
  });

type Conversation = typeof tables.tickets.$inferSelect & Pick<Ticket, "department">;

/** What a mail has to know of the ticket that it is about, and of the message that it repeats, if it does. */
const subjectFrom = (ticket: Conversation, replyId: TicketReplyId | null): Ticket => {
  const { guestEmail, guestName } = ticket;
  const guest = guestEmail === null || guestName === null ? null : { name: guestName, email: guestEmail };
  return { ...ticket, guest, replyId };
};

/** A message in a ticket. Some are only for staff. */
const findReply = Effect.fnUntraced(function* (id: TicketReplyId, side: "for staff" | "for the requester") {
  const { read } = yield* Database;
  const { ticket, ...reply } = yield* asked(
    read.query.ticketReplies.findFirst({
      where: { id, ...(side === "for staff" ? {} : shared) },
      with: { admin: true, contact: true, ticket: { with: { customer: true, department: true } } },
    }),
  );
  return { reply, ticket, subject: subjectFrom(ticket, id) };
});

/** Who has written a message in a ticket. */
const authorOf = Effect.fnUntraced(function* ({ reply, ticket }: Effect.Success<ReturnType<typeof findReply>>) {
  const { settings } = yield* Office;
  if (reply.author === "staff") return reply.admin?.name ?? settings.companyName;
  return reply.sender ?? reply.contact?.name ?? reply.contact?.email ?? ticket.customer?.name ?? ticket.guestName ?? "";
});

/** Where each of those who get a mail about a ticket finds it. Only those who can open its page are sent there. */
const linksTo = Effect.fnUntraced(function* ({ accessKey, customerId, guestEmail, number }: Conversation) {
  const page = yield* Effect.provideService(Site.ticketPage(number, null), Site.Within, customerId);
  const key = accessKey === null ? null : Redacted.value(yield* GuestKeys.open(accessKey));
  const guestPage = yield* Site.ticketPage(number, key);
  return (reader: Reader): Fact => {
    if (reader.customerId !== null && reader.customerId === customerId) return page.href;
    return reader.address === guestEmail ? Redacted.make(guestPage.href) : "";
  };
});

/** A ticket of a guest to whom it leads, for as long as it does. */
const aboutTicketLink = Effect.fnUntraced(function* ({ ticketId: id }: { readonly ticketId: TicketId }) {
  const { read } = yield* Database;
  const ticket = yield* asked(
    read.query.tickets.findFirst({
      where: { id, accessEndsAt: { isNotNull: true } },
      with: { department: true, state: true },
    }),
  );
  const linkFor = yield* linksTo(ticket);
  return {
    ticket: subjectFrom(ticket, null),
    language: ticket.language,
    facts: ({ format }: Wording, reader: Reader) => ({
      ticket: ticket.number,
      subject: ticket.subject,
      link: linkFor(reader),
      validUntil: ticket.accessEndsAt === null ? "" : format.instant(ticket.accessEndsAt),
    }),
  };
});

/** Paid work in a ticket, for as long as the customer can accept it. */
const aboutFee = Effect.fnUntraced(function* ({ feeId: id }: { readonly feeId: TicketFeeId }) {
  const { read } = yield* Database;
  const { ticket, ...fee } = yield* asked(
    read.query.ticketFees.findFirst({
      where: { id, state: "offered" },
      with: { ticket: { with: { department: true, state: true } } },
    }),
  );
  const { total } = yield* asked(
    Effect.map(Fees.entries(ticket.id), (entries) =>
      Option.getOrUndefined(Array.findFirst(entries, (entry) => entry.id === id)),
    ),
  );
  const linkFor = yield* linksTo(ticket);
  return {
    ticket: subjectFrom(ticket, null),
    language: ticket.language,
    facts: ({ format }: Wording, reader: Reader) => ({
      ticket: ticket.number,
      subject: ticket.subject,
      description: fee.description,
      total: format.money(total),
      validUntil: format.day(fee.validUntil),
      link: linkFor(reader),
    }),
  };
});

/** A ticket that is done. Whoever has written in the meantime is not told that it is. */
const aboutClosed = Effect.fnUntraced(function* (id: TicketId) {
  const { read } = yield* Database;
  const { state, ...ticket } = yield* asked(
    read.query.tickets.findFirst({ where: { id }, with: { department: true, state: true } }),
  );
  if (state.meaning !== "done") return yield* new NotFound();
  const linkFor = yield* linksTo(ticket);
  return {
    ticket: subjectFrom(ticket, null),
    factsOf: (reader: Reader) => ({ ticket: ticket.number, subject: ticket.subject, link: linkFor(reader) }),
  };
});

/** A ticket for whoever opened it, and for those who get copies. */
const aboutTicket = Effect.fnUntraced(function* ({ replyId }: { readonly replyId: TicketReplyId }) {
  const found = yield* findReply(replyId, "for the requester");
  const { reply, ticket, subject } = found;
  const message = yield* passageOf(reply);
  const actor = yield* authorOf(found);
  const linkFor = yield* linksTo(ticket);
  return {
    ticket: subject,
    language: ticket.language,
    facts: ({ format }: Wording, reader: Reader) => ({
      ticket: ticket.number,
      subject: ticket.subject,
      actor,
      at: format.instant(reply.createdAt),
      message,
      link: linkFor(reader),
    }),
  };
});

/** The last message of the side that asked, or what staff have asked it if it has not written yet. */
const lastReplyOf = Effect.fnUntraced(function* (ticketId: TicketId) {
  const { read } = yield* Database;
  const last = (author: ReplyAuthor | { readonly ne: ReplyAuthor }) =>
    read.query.ticketReplies.findFirst({
      where: { ticketId, author, ...shared },
      orderBy: { id: "desc" },
      columns: { id: true },
    });
  // Where nobody has said anything yet, there is what staff noted as they opened the ticket.
  const noted = read.query.ticketReplies.findFirst({
    where: { ticketId },
    orderBy: { id: "asc" },
    columns: { id: true },
  });
  const { id } = (yield* last({ ne: "staff" })) ?? (yield* last("staff")) ?? (yield* asked(noted));
  return id;
});

/** What staff are told about a message in a ticket. */
const aboutTicketForStaff = Effect.fnUntraced(function* (id: TicketReplyId) {
  const found = yield* findReply(id, "for staff");
  const { reply, ticket, subject } = found;
  const message = yield* passageOf(reply);
  const author = yield* authorOf(found);
  const { href: link } = yield* Site.staffTicketPage(ticket.id);
  return {
    ticket: subject,
    facts: () => ({
      ticket: ticket.number,
      customer: author,
      subject: ticket.subject,
      message,
      link,
    }),
  };
});

/** What a customer has, and what they have to pay. */
const aboutCustomer = Effect.fnUntraced(function* (id: CustomerId) {
  const { read } = yield* Database;
  const { money: currency } = yield* asked(read.query.customers.findFirst({ where: { id }, with: { money: true } }));
  const having = { customerId: id } as const;
  const invoices = yield* Effect.forEach(
    yield* read.query.invoices.findMany({
      where: { ...having, status: "unpaid" },
      orderBy: { dueOn: "asc", id: "asc" },
    }),
    (invoice) => Effect.map(Site.invoicePage(invoice.id), ({ href }) => ({ ...invoice, link: href })),
  );
  const services = yield* Effect.forEach(
    yield* read.query.services.findMany({
      // Add-ons belong to the service that they are for.
      where: { ...having, parentId: { isNull: true }, status: { in: [...LiveServiceStatus.literals] } },
      orderBy: { id: "asc" },
      with: { product: { columns: { name: true } } },
    }),
    (service) => Effect.map(Site.servicePage(service.id), ({ href }) => ({ ...service, link: href })),
  );
  const domains = yield* Effect.forEach(
    yield* read.query.domains.findMany({
      where: { ...having, status: { in: [...LiveDomainStatus.literals] } },
      orderBy: { name: "asc" },
    }),
    (domain) => Effect.map(Site.domainPage(domain.name), ({ href }) => ({ ...domain, link: href })),
  );
  const { href: link } = yield* Site.signInPage;
  return {
    facts: ({ format, translate }: Wording, { address }: Reader) => ({
      email: address,
      unpaid: format.money(money(Amount.sumAll(Array.map(invoices, balanceOf)), currency)),
      invoices: Array.map(invoices, (invoice) => ({
        invoice: invoice.number ?? "",
        balance: format.money(money(balanceOf(invoice), currency)),
        dueOn: format.day(invoice.dueOn),
        link: invoice.link,
      })),
      services: Array.map(services, ({ domain, link: page, ...service }) => ({
        product: translate(itemName(service)),
        domain: domain === null ? "" : format.host(domain),
        link: page,
      })),
      domains: Array.map(domains, ({ expiresOn, link: page, name }) => ({
        domain: format.host(name),
        expiresOn: expiresOn === null ? "" : format.day(expiresOn),
        link: page,
      })),
      link,
    }),
  };
});

const momentIn = ({ format }: Wording, at: DateTime.Utc | null) =>
  Predicate.isNull(at) ? "" : format.instantWithZone(at);

/** An issue of the network, with a text about it in every language in which staff have written it. */
const aboutIssue = Effect.fnUntraced(function* (
  { id, title }: Pick<typeof tables.networkIssues.$inferSelect, "id" | "title">,
  body: Translated,
) {
  const { href: link } = yield* Site.networkIssuePage(id);
  const written = Array.flatMap(Language.literals, (language) =>
    Array.map(Array.fromNullishOr(body[language]), (text) => ({ language, text })),
  );
  const passages = yield* Effect.forEach(written, ({ language, text }) =>
    Effect.map(drawn(text, { isOwn: true }), (passage) => [language, passage] as const),
  );
  const message: InEach<Passage> = Record.fromEntries(passages);
  return {
    facts: ({ find, translate }: Wording) => ({
      subject: translate(title),
      message: find(message)?.text ?? "",
      link,
    }),
  };
});

/** What a quote says that its reader accepts or has accepted. */
const termsOf = (quote: Omit<QuoteView, "order">, wording: Wording) => {
  const lines = Array.map(quote.lines, ({ amount, description, quantity }) => ({
    description: counted(wording, description, quantity),
    amount,
  }));
  return {
    quote: quote.number,
    subject: quote.subject,
    ...costOf(lines, quote.taxes, quote.taxInclusive, quote.currency, wording),
    total: wording.format.money(money(quote.total, quote.currency)),
  };
};

type Uses<Name extends Purpose> = Effect.Effect<About<FactsFor<VariableOf<Name>>>, unknown, unknown>;

const nameOfAccount = Effect.fnUntraced(function* (id: CustomerId) {
  const { read } = yield* Database;
  const { name } = yield* asked(read.query.customers.findFirst({ where: { id }, columns: { name: true } }));
  return name;
});

/** When an account closes or has closed, with its name. */
const closingOf = Effect.fnUntraced(function* (id: CustomerId) {
  const { read } = yield* Database;
  const { closing, name: customer } = yield* asked(
    read.query.customers.findFirst({ where: { id }, columns: { name: true, closing: true } }),
  );
  return { customer, ...(yield* asked(Effect.succeed(closing ?? undefined))) };
});

/** A code with which somebody goes on in the browser that has asked for it. */
const aboutCode = ({
  code,
  device,
  ip,
  until,
}: Pick<typeof Message.cases.SignInCode.Type, "code" | "device" | "ip" | "until">) =>
  Effect.succeed({
    facts: ({ format, messages }: Wording, { address }: Reader) => ({
      code,
      email: address,
      until: format.instantWithZone(until),
      device: messages.device(device),
      origin: ip,
    }),
  });

const abouts = {
  Welcome: () =>
    Effect.map(Site.signInPage, ({ href: link }) => ({
      facts: (_: Wording, { address }: Reader) => ({ email: address, link }),
    })),
  VerifyEmail: ({ link, until }) =>
    Effect.succeed({
      facts: ({ format }, { address }) => ({ email: address, until: format.instantWithZone(until), link }),
    }),
  ResetPassword: ({ from, link, until }) =>
    Effect.succeed({
      facts: ({ format, messages }, { address }) => ({
        email: address,
        until: format.instantWithZone(until),
        device: from === null ? "" : messages.device(from.device),
        origin: from === null ? "" : from.ip,
        link,
      }),
    }),
  SignInCode: aboutCode,
  AccountCode: aboutCode,
  PhoneCode: ({ code, until }) =>
    Effect.succeed({ facts: ({ format }) => ({ code, until: format.instantWithZone(until) }) }),
  MailCodesOff: ({ device, ip }) =>
    Effect.succeed({ facts: ({ messages }) => ({ device: messages.device(device), origin: ip }) }),
  SignInServiceOff: ({ service }) =>
    Effect.map(Site.signInPage, ({ href: link }) => ({
      facts: (_: Wording, { address }: Reader) => ({ signInService: service, email: address, link }),
    })),
  PasswordLocked: ({ device, ip, until }) =>
    Effect.succeed({
      facts: ({ format, messages }) => ({
        until: format.instantWithZone(until),
        device: messages.device(device),
        origin: ip,
      }),
    }),
  SecondStepLocked: Effect.fnUntraced(function* ({ device, ip, realm, until }) {
    const { href: link } = yield* Site.securityPage(realm);
    return {
      facts: ({ format, messages }) => ({
        until: format.instantWithZone(until),
        device: messages.device(device),
        origin: ip,
        link,
      }),
    };
  }),
  SecondStepsEnding: ({ link, until }) =>
    Effect.succeed({ facts: ({ format }) => ({ until: format.instantWithZone(until), link }) }),
  Invitation: ({ link, until }) =>
    Effect.succeed({
      facts: ({ format }, { address }) => ({ email: address, until: format.instantWithZone(until), link }),
    }),
  AccountInvitation: Effect.fnUntraced(function* ({ contactId: id, link, until }) {
    const { read } = yield* Database;
    const { customer } = yield* asked(read.query.contacts.findFirst({ where: { id }, with: { customer: true } }));
    return {
      facts: ({ format }) => ({ customer: customer.name, until: format.instantWithZone(until), link }),
    };
  }),
  InvitationDeclined: Effect.fnUntraced(function* ({ customerId, name: invited }) {
    const customer = yield* nameOfAccount(customerId);
    return { facts: () => ({ customer, invited }) };
  }),
  InvitationWanted: Effect.fnUntraced(function* ({ customerId, name: invited }) {
    const customer = yield* nameOfAccount(customerId);
    const { href: link } = yield* Effect.provideService(Site.membersPage, Site.Within, customerId);
    return { facts: () => ({ customer, invited, link }) };
  }),
  PermissionsRequested: Effect.fnUntraced(function* ({ contactId, customerId, name: member, note, permissions, time }) {
    const customer = yield* nameOfAccount(customerId);
    const { href: link } = yield* Effect.provideService(Site.memberPage(contactId), Site.Within, customerId);
    return {
      facts: (words) => ({
        customer,
        member,
        permissions: permissionsIn(words, permissions),
        time: words.messages.vocabulary.permissionTime[time],
        reason: note,
        link,
      }),
    };
  }),
  PermissionsGranted: Effect.fnUntraced(function* ({ customerId, permissions, until }) {
    const customer = yield* nameOfAccount(customerId);
    const { href: link } = yield* Effect.provideService(Site.homePage, Site.Within, customerId);
    return {
      facts: (words) => ({
        customer,
        permissions: permissionsIn(words, permissions),
        until: until === null ? "" : words.format.instantWithZone(until),
        link,
      }),
    };
  }),
  PermissionsDeclined: Effect.fnUntraced(function* ({ customerId, permissions }) {
    const customer = yield* nameOfAccount(customerId);
    return { facts: (words) => ({ customer, permissions: permissionsIn(words, permissions) }) };
  }),
  EmailChanged: ({ email }) => Effect.succeed({ facts: () => ({ email }) }),
  EmailReplaced: ({ email, link, until }) =>
    Effect.succeed({ facts: ({ format }) => ({ email, until: format.instantWithZone(until), link }) }),
  SignInChanged: ({ change }) =>
    Effect.succeed({ facts: ({ messages }) => ({ change: messages.mail.signInChange[change] }) }),
  NewSignIn: Effect.fnUntraced(function* ({ at, device, ip, realm }) {
    const { href: link } = yield* Site.securityPage(realm);
    return {
      facts: ({ format, messages }) => ({
        at: format.instantWithZone(at),
        device: messages.device(device),
        origin: ip,
        link,
      }),
    };
  }),
  AddressChanged: ({ email }) => Effect.succeed({ facts: () => ({ email }) }),
  OwnerChanged: Effect.fnUntraced(function* ({ customerId: id }) {
    const { read } = yield* Database;
    const { name, owner } = yield* asked(read.query.customers.findFirst({ where: { id }, with: { owner: true } }));
    const { name: ownerName } = yield* asked(Effect.succeed(owner ?? undefined));
    return { facts: () => ({ customer: name, owner: ownerName }) };
  }),
  AccountsMerged: aboutOther,
  AccountsSplit: aboutOther,
  AccountOffered: Effect.fnUntraced(function* ({ customerId: id, until }) {
    const { read } = yield* Database;
    // It may have ended before the mail is written.
    yield* asked(read.query.handovers.findFirst({ where: { customerId: id, until } }));
    const { name, owner } = yield* asked(read.query.customers.findFirst({ where: { id }, with: { owner: true } }));
    const { name: ownerName } = yield* asked(Effect.succeed(owner ?? undefined));
    const { href: link } = yield* Site.accountsPage;
    return { facts: ({ format }) => ({ customer: name, owner: ownerName, until: format.day(until), link }) };
  }),
  OfferDeclined: Effect.fnUntraced(function* ({ customerId, name: invited }) {
    const customer = yield* nameOfAccount(customerId);
    return { facts: () => ({ customer, invited }) };
  }),
  AccountCloses: Effect.fnUntraced(function* ({ customerId }) {
    // Staff may have thought better of it before the mail is written.
    const { closesOn, customer, erasesOn } = yield* closingOf(customerId);
    const { href: link } = yield* Effect.provideService(Site.homePage, Site.Within, customerId);
    return {
      facts: ({ format }) => ({
        customer,
        day: format.day(closesOn),
        until: erasesOn === null ? "" : format.day(erasesOn),
        link,
      }),
    };
  }),
  AccountClosed: Effect.fnUntraced(function* ({ customerId }) {
    const { customer, erasesOn } = yield* closingOf(customerId);
    return { facts: ({ format }) => ({ customer, until: erasesOn === null ? "" : format.day(erasesOn) }) };
  }),
  SignatureWanted: Effect.fnUntraced(function* ({ fileId: id }) {
    const { read } = yield* Database;
    // It may be signed, or not wanted any more, before the mail is written.
    const { signBy, title } = yield* asked(
      read.query.customerFiles.findFirst({
        where: { id, standing: "to_sign" },
        columns: { signBy: true, title: true },
      }),
    );
    const { href: link } = yield* Site.filesPage;
    return { facts: ({ format }) => ({ file: title, dueOn: signBy === null ? "" : format.day(signBy), link }) };
  }),
  OrderConfirmation: Effect.fnUntraced(function* ({ orderId }) {
    const { invoice, factsOf } = yield* findOrder(orderId);
    const link = Predicate.isNull(invoice) ? "" : (yield* Site.invoicePage(invoice.id)).href;
    return { facts: (wording) => ({ ...factsOf(wording), link }) };
  }),
  OrderCancelled: Effect.fnUntraced(function* ({ message, orderId }) {
    const { read } = yield* Database;
    // It may be back before the mail is written.
    const order = yield* asked(
      read.query.orders.findFirst({
        where: { id: orderId, status: { in: [...WithdrawnStatus.literals] } },
        columns: { number: true },
      }),
    );
    const link = yield* Site.orderPage(orderId);
    return { facts: () => ({ order: order.number, message, link: link.href }) };
  }),
  InvoiceCreated: aboutUnpaid,
  InvoiceReminder: aboutUnpaid,
  InvoiceOverdue: Effect.fnUntraced(function* ({ invoiceId, notice }) {
    const { facts, invoice } = yield* aboutInvoice("unpaid")({ invoiceId });
    const { today } = yield* Office;
    // It may have another day meanwhile.
    if (invoice.dueOn >= today) return yield* new NotFound();
    const suspendOn = yield* Ahead.suspensionOf(invoice);
    const holdings = yield* holdingsOn(invoice.items);
    return {
      facts: (wording) => ({
        ...facts(wording),
        daysLate: wording.format.days(daysUntil(invoice.dueOn, today)),
        notice: wording.format.number(notice),
        holdings: holdings(wording),
        suspendOn: suspendOn === null ? "" : wording.format.day(suspendOn),
      }),
    };
  }),
  InvoicePaid: Effect.fnUntraced(function* (message) {
    const { facts, invoice } = yield* aboutInvoice("paid")(message);
    const payment = yield* paymentOf(invoice);
    return { facts: (wording) => ({ ...facts(wording), ...payment(wording) }) };
  }),
  PaymentPending: Effect.fnUntraced(function* (message) {
    const { facts, invoices } = yield* aboutPayable(message);
    // It may have come, or failed, before the mail is written.
    const [hold] = Array.flatMap(invoices, ({ hold: each }) => (each?._tag === "Payment" ? [each] : []));
    if (hold === undefined) return yield* new NotFound();
    return { facts: (wording) => ({ ...facts(wording), awaitedUntil: wording.format.day(hold.until) }) };
  }),
  PaymentFailed: Effect.fnUntraced(function* (message) {
    const {
      facts,
      invoices: [invoice],
    } = yield* aboutPayable(message);
    const [failure] = yield* ofAccount(invoice.customerId)(OwnInvoices.failuresOf(invoice.id));
    const charge = yield* chargeOf(invoice);
    const suspendOn = yield* Ahead.suspensionOf(invoice);
    const modules = yield* Modules.namedOpenly;
    return {
      facts: (wording) => {
        const { format, messages, translate } = wording;
        const cause = failure?.cause ?? null;
        return {
          ...facts(wording),
          chargeOn: charge(wording).chargeOn,
          payMethod: failure === undefined ? "" : paymentName(failure, { modules, translate }),
          reason: cause === null ? "" : messages.vocabulary.failureCause[cause],
          suspendOn: suspendOn === null ? "" : format.day(suspendOn),
        };
      },
    };
  }),
  ChargeAhead: Effect.fnUntraced(function* ({ invoiceId }) {
    const {
      facts,
      invoices: [invoice],
    } = yield* aboutPayable({ payableId: invoiceId });
    const day = Invoices.nextCharge(invoice, yield* Office);
    const [method] = yield* ofAccount(invoice.customerId)(Payments.methodsFor(invoice));
    // It may have been moved or paid, and the payment method removed, before the mail is written.
    if (day === null || method === undefined) return yield* new NotFound();
    return {
      facts: (wording) => ({
        ...facts(wording),
        day: wording.format.day(day),
        payMethod: method.label,
        description: method.label,
      }),
    };
  }),
  ChargeImpossible: aboutPayable,
  PayMethodEnding: Effect.fnUntraced(function* ({ payMethodId: id }) {
    const { read } = yield* Database;
    const { customerId, endingTold, expires, label } = yield* asked(read.query.payMethods.findFirst({ where: { id } }));
    // One whose end the bank has moved meanwhile does not end any more.
    if (!endingTold || expires === null) return yield* new NotFound();
    const { href: link } = yield* Site.payMethodsPage("customer", customerId);
    return {
      facts: ({ format }) => ({
        payMethod: label,
        description: label,
        validUntil: format.month(CalendarDate.make(`${expires}-01`)),
        link,
      }),
    };
  }),
  PaymentReminder: Effect.fnUntraced(function* ({ invoices: ids, payableId }) {
    const { read } = yield* Database;
    const { today } = yield* Office;
    const invoices = yield* read.query.invoices.findMany({
      where: { id: { in: [...ids] }, status: "unpaid" },
      with: withMoney,
      orderBy: { dueOn: "asc", id: "asc" },
    });
    if (!Array.isReadonlyArrayNonEmpty(invoices)) return yield* new NotFound();
    const [{ customer, dueOn, hold }] = invoices;
    const link = payableId === null ? "" : (yield* Payables.pageOf({ id: payableId })).href;
    return {
      facts: ({ format }) => ({
        invoice: format.list(Array.map(invoices, nameOf)),
        balance: format.money(money(Payables.balanceOf(invoices), customer.money)),
        dueOn: format.day(dueOn),
        daysLate: dueOn < today ? format.days(daysUntil(dueOn, today)) : "",
        awaitedUntil: hold?._tag === "Promise" ? format.day(hold.until) : "",
        link,
      }),
    };
  }),
  PaymentRequested: aboutPayable,
  PaymentShared: Effect.fnUntraced(function* ({ link, linkId }) {
    const { facts } = yield* aboutPayable({ payableId: linkId });
    const { customer, note, until } = yield* aboutLink(linkId);
    return {
      facts: (wording) => ({
        ...facts(wording),
        customer: customer.name,
        message: note,
        validUntil: wording.format.day(until),
        link,
      }),
    };
  }),
  MethodRequested: Effect.fnUntraced(function* ({ link, linkId: id }) {
    const { read } = yield* Database;
    // The link may be used up, taken back or replaced before the mail is written.
    const { customer, jointPayment, until } = yield* asked(
      read.query.methodLinks.findFirst({
        where: { id, keptAt: { isNull: true } },
        with: { customer: { with: { money: true } }, jointPayment: { with: { invoices: true } } },
      }),
    );
    const invoices = Array.filter(jointPayment?.invoices ?? [], Payables.isOpen);
    const balance = Payables.balanceOf(invoices);
    return {
      facts: ({ format }) => ({
        customer: customer.name,
        invoice: Payables.nameOf(invoices),
        balance: balance > 0 ? format.money(money(balance, customer.money)) : "",
        validUntil: format.day(until),
        link,
      }),
    };
  }),
  SharedPaid: Effect.fnUntraced(function* ({ linkId }) {
    const { customer } = yield* aboutLink(linkId);
    const invoices = yield* Payables.invoicesOf(linkId, customer.id);
    const total = money(Amount.sumAll(Array.map(invoices, Struct.get("payable"))), customer.money);
    return {
      facts: ({ format }) => ({
        customer: customer.name,
        invoice: format.list(Array.map(invoices, nameOf)),
        total: format.money(total),
      }),
    };
  }),
  PaymentRefunded: aboutReturn,
  PaymentCredited: aboutReturn,
  PaymentRecorded: aboutMoney,
  PayoutRecorded: aboutMoney,
  CreditChanged: Effect.fnUntraced(function* ({ amount, customerId: id, reason }) {
    const { read } = yield* Database;
    const { credit, money: currency } = yield* asked(
      read.query.customers.findFirst({ where: { id }, columns: { credit: true }, with: { money: true } }),
    );
    const { href: link } = yield* Effect.provideService(Site.creditPage, Site.Within, id);
    return {
      facts: ({ format }) => ({
        amount: format.money(amount),
        reason,
        credit: format.money(money(credit, currency)),
        link,
      }),
    };
  }),
  CreditNoteIssued: aboutCorrection,
  DebitNoteIssued: aboutCorrection,
  ServiceWelcome: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, facts } = yield* aboutAccess(...LiveServiceStatus.literals)(serviceId);
    return { template: service.product?.welcome ?? undefined, facts };
  }),
  ServicePassword: Effect.fnUntraced(function* ({ link, serviceId, until }) {
    const { factsOf } = yield* aboutService(...LiveServiceStatus.literals)(serviceId);
    return {
      facts: (wording) => ({ ...factsOf(wording), until: wording.format.instantWithZone(until), link }),
    };
  }),
  ForwardRequested: Effect.fnUntraced(function* ({ consentId, link }) {
    const { read } = yield* Database;
    const { now } = yield* Office;
    // What was asked for may be taken back before the mail is written.
    const { customer, forwards, until } = yield* asked(
      read.query.forwardConsents.findFirst({
        where: { id: consentId, until: { gt: now }, agreedAt: { isNull: true }, forwards: true },
        with: {
          customer: { columns: { name: true } },
          forwards: { with: { domain: { columns: { name: true } }, service: { columns: { domain: true } } } },
        },
      }),
    );
    return {
      facts: ({ format }) => ({
        customer: customer.name,
        mailbox: format.list(ForwardConsents.addressesOf(forwards)),
        validUntil: format.instantWithZone(until),
        link,
      }),
    };
  }),
  PassGiven: Effect.fnUntraced(function* ({ link, passId }) {
    const { read } = yield* Database;
    const { now } = yield* Office;
    // It may be taken back before the mail is written.
    const { service, until } = yield* asked(
      read.query.passes.findFirst({
        where: { id: passId, until: { gt: now } },
        with: { service: { columns: { id: true }, with: { customer: { columns: { name: true } } } } },
      }),
    );
    const { factsOf } = yield* aboutService(...RunningServiceStatus.literals)(service.id);
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        customer: service.customer.name,
        validUntil: wording.format.instantWithZone(until),
        link,
      }),
    };
  }),
  MailboxSettings: Effect.fnUntraced(function* ({ address, serviceId }) {
    const { service } = yield* aboutService(...RunningServiceStatus.literals)(serviceId);
    return { facts: () => ({ mailbox: address, server: service.server?.hostname ?? "" }) };
  }),
  ServiceSuspended: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, factsOf } = yield* aboutService("suspended")(serviceId);
    const { resumesOn, suspension } = service;
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        reason: suspension === null ? "" : Suspension.match(suspension, wording.messages.suspension),
        resumesOn: resumesOn === null ? "" : wording.format.day(resumesOn),
      }),
    };
  }),
  ServiceUnsuspended: ({ serviceId }) =>
    Effect.map(aboutService(...RunningServiceStatus.literals)(serviceId), ({ factsOf }) => ({ facts: factsOf })),
  ServiceChanged: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, factsOf } = yield* aboutService(...RunningServiceStatus.literals)(serviceId);
    const price = yield* priceOf(service);
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        price: price(wording),
        cycle: wording.messages.vocabulary.cycle[service.cycle],
      }),
    };
  }),
  PricesChanged: Effect.fnUntraced(function* ({ changeId, customerId }) {
    const { settings } = yield* Office;
    const { day, items, reason } = yield* PriceChanges.toldOf(changeId, customerId);
    const { due } = payerFrom(items[0].customer, yield* Taxes.now);
    const { href } = yield* Site.servicesPage;
    return {
      facts: (wording) => {
        const { format, messages } = wording;
        const { invoice, mail, vocabulary } = messages;
        const lines = Array.flatMap(items, ({ domain, months, next, now, service }) => {
          const line = (description: string, what: Taxable, cycle: string | null) => ({
            description,
            amount: mail.repriced({ now: format.money(due(now, what)), next: format.money(due(next, what)), cycle }),
          });
          if (service !== null) {
            const name = wording.translate(itemName(service));
            const place = service.domain;
            const description = place === null ? name : invoice.named(name, format.host(place));
            return [line(description, itemTaxable(service), vocabulary.cycle[service.cycle])];
          }
          if (domain === null) return [];
          const renewal = invoice.renewal(format.host(domain.name), format.count(months / 12));
          return [line(renewal, { taxable: settings.taxDomains }, null)];
        });
        return {
          day: format.day(day),
          items: itemsOf(lines, messages),
          lines,
          reason: wording.translate(reason),
          link: href,
        };
      },
    };
  }),
  UsageWarning: Effect.fnUntraced(function* ({ meterId, percent }) {
    const { read } = yield* Database;
    const meter = yield* asked(read.query.meters.findFirst({ where: { id: meterId, endsOn: { isNull: true } } }));
    const { service, factsOf } = yield* aboutService(...LiveServiceStatus.literals)(meter.serviceId);
    const statement = yield* ofAccount(service.customerId)(Metering.toDate(meter));
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        metric: wording.messages.vocabulary.metric[meter.metric],
        share: wording.format.rate(Rate.Rate.make((percent * Rate.whole) / 100)),
        used: wording.format.quantity(statement.used ?? Quantity.make(0)),
        included: wording.format.quantity(statement.included),
      }),
    };
  }),
  UsageLimitReached: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, factsOf } = yield* aboutService(...LiveServiceStatus.literals)(serviceId);
    const { usageLimit } = service;
    // The customer may have thought better of it.
    if (usageLimit === null) return yield* new NotFound();
    const { cost } = yield* ofAccount(service.customerId)(Metering.overview(serviceId));
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        amount: wording.format.money(cost),
        limit: wording.format.money({ ...cost, amount: usageLimit.amount }),
      }),
    };
  }),
  CancellationReceived: Effect.fnUntraced(function* ({ requestId }) {
    const { facts } = yield* aboutEnding(requestId);
    return { facts: (wording) => Struct.omit(facts(wording), ["reason"]) };
  }),
  ServiceEnding: Effect.fnUntraced(function* ({ requestId }) {
    const { facts, isAhead } = yield* aboutEnding(requestId);
    // One that has come has a mail of its own.
    if (!isAhead) return yield* new NotFound();
    return { facts };
  }),
  LastDayAhead: Effect.fnUntraced(function* ({ serviceId }) {
    const { read } = yield* Database;
    const { service, factsOf } = yield* aboutService(...LiveServiceStatus.literals)(serviceId);
    const { endsOn, productId } = service;
    // Staff may have taken the day away meanwhile.
    if (endsOn === null) return yield* new NotFound();
    const other =
      productId === null
        ? undefined
        : yield* read.query.productUpgrades.findFirst({ where: { productId, by: "customer" }, columns: { by: true } });
    const change = other === undefined ? "" : (yield* Site.planPage(serviceId)).href;
    return { facts: (wording) => ({ ...factsOf(wording), endsOn: wording.format.day(endsOn), change }) };
  }),
  // A product can have a farewell of its own, which is written with the same words as its welcome.
  ServiceEnded: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, facts } = yield* aboutAccess("terminated", "cancelled")(serviceId);
    return { template: service.product?.farewell ?? undefined, facts };
  }),
  // Whoever has given something away hears of it as it was then, also when the mail is sent again.
  HoldingsGiven: ({ domains, named }) =>
    Effect.map(handedOver(named, domains), (names) => ({ facts: (wording) => ({ holdings: names(wording) }) })),
  HoldingsTaken: Effect.fnUntraced(function* (holdings) {
    const names = yield* namesOf(holdings);
    const { href: link } = yield* Site.servicesPage;
    return { facts: (wording) => ({ holdings: names(wording), link }) };
  }),
  DomainRegistered: aboutDomain,
  TransferCodeMissing: aboutDomain,
  DomainTransferBegun: aboutDomain,
  DomainTransferred: aboutDomain,
  DomainTransferFailed: ({ domainId, reason }) =>
    Effect.map(aboutDomain({ domainId }), ({ facts }) => ({ facts: (wording) => ({ ...facts(wording), reason }) })),
  DomainRenewed: aboutDomain,
  DomainOffered: Effect.fnUntraced(function* ({ domainId: id, until }) {
    const { read } = yield* Database;
    // It may be taken back before the mail is written.
    const { domain } = yield* asked(
      read.query.domainOffers.findFirst({
        where: { domainId: id, until },
        with: { domain: { columns: { name: true, expiresOn: true }, with: { customer: { columns: { name: true } } } } },
      }),
    );
    const { href: link } = yield* Site.offeredDomainPage(id);
    return {
      facts: ({ format }) => ({
        domain: format.host(domain.name),
        customer: domain.customer.name,
        expiresOn: domain.expiresOn === null ? "" : format.day(domain.expiresOn),
        until: format.day(until),
        link,
      }),
    };
  }),
  DomainOfferDeclined: ({ domainId, invited }) =>
    Effect.map(aboutDomain({ domainId }), ({ facts }) => ({
      facts: (wording) => ({ domain: facts(wording).domain, invited }),
    })),
  DomainFree: ({ name }) =>
    Effect.map(Site.searchPage(name), ({ href: link }) => ({
      facts: ({ format }) => ({ domain: format.host(name), link }),
    })),
  DomainExpiring: aboutExpiry(...LiveDomainStatus.literals),
  DomainExpired: aboutExpiry(...LiveDomainStatus.literals),
  DomainEnded: aboutExpiry("expired"),
  TicketOpened: aboutTicket,
  TicketReplied: aboutTicket,
  TicketLink: aboutTicketLink,
  TicketFee: aboutFee,
  TicketClosed: ({ asksOpinion, ticketId }) =>
    Effect.map(aboutClosed(ticketId), ({ factsOf, ticket }) => ({
      ticket,
      facts: (_, reader) => {
        const facts = factsOf(reader);
        return { ...facts, opinion: asksOpinion ? facts.link : "" };
      },
    })),
  TicketOpinion: ({ ticketId }) =>
    Effect.map(aboutClosed(ticketId), ({ factsOf, ticket }) => ({ ticket, facts: (_, reader) => factsOf(reader) })),
  MailRefused: ({ reason, subject }) =>
    Effect.succeed({ facts: ({ messages }) => ({ subject, reason: messages.mail.refusal[reason] }) }),
  IssueTold: Effect.fnUntraced(function* ({ updateId: id }) {
    const { read } = yield* Database;
    const { body, issue, status } = yield* asked(
      read.query.issueUpdates.findFirst({ where: { id }, with: { issue: true } }),
    );
    const { facts } = yield* aboutIssue(issue, body);
    return {
      facts: (wording) => ({
        ...facts(wording),
        status: wording.messages.vocabulary.issueStatus[status],
        // What is resolved has ended.
        until: status === "resolved" ? "" : momentIn(wording, issue.endsAt),
      }),
    };
  }),
  WorkAhead: Effect.fnUntraced(function* ({ issueId: id }) {
    const { read } = yield* Database;
    const { now } = yield* Office;
    const { updates, ...issue } = yield* asked(
      read.query.networkIssues.findFirst({
        where: { id, status: "scheduled", startsAt: { gt: now } },
        with: { updates: { columns: { body: true }, orderBy: { id: "desc" }, limit: 1 } },
      }),
    );
    const { facts } = yield* aboutIssue(issue, updates[0]?.body ?? {});
    return {
      facts: (wording) => ({
        ...facts(wording),
        at: momentIn(wording, issue.startsAt),
        until: momentIn(wording, issue.endsAt),
      }),
    };
  }),
  IssueSummary: Effect.fnUntraced(function* ({ issueId: id }) {
    const { read } = yield* Database;
    const { body, issue } = yield* asked(
      read.query.issueSummaries.findFirst({
        where: { issueId: id, publishedAt: { isNotNull: true } },
        with: { issue: true },
      }),
    );
    return yield* aboutIssue(issue, body);
  }),
  StockWaitInvited: Effect.fnUntraced(function* ({ link, productId, validUntil }) {
    const { read } = yield* Database;
    const { name } = yield* asked(read.query.products.findFirst({ where: { id: productId } }));
    return {
      facts: ({ format, translate }) => ({
        product: translate(name),
        validUntil: format.instantWithZone(validUntil),
        link,
      }),
    };
  }),
  StockArrived: Effect.fnUntraced(function* ({ waitId }) {
    const { read } = yield* Database;
    const { keptUntil, product, quantity } = yield* asked(
      read.query.stockWaits.findFirst({ where: { id: waitId }, with: { product: { with: { group: true } } } }),
    );
    // By now it may be ordered already.
    if (keptUntil === null || product.group === null || product.slug === null) return yield* new NotFound();
    const { href } = yield* Site.keptStockPage({ group: product.group.slug, product: product.slug }, waitId);
    return {
      facts: (wording) => ({
        product: counted(wording, wording.translate(product.name), quantity),
        until: wording.format.instantWithZone(keptUntil),
        link: href,
      }),
    };
  }),
  FollowerInvited: ({ language, link, validUntil }) =>
    Effect.succeed({
      language,
      facts: ({ format }) => ({ validUntil: format.instantWithZone(validUntil), link }),
    }),
  QuoteDelivered: aboutOpenQuote,
  QuoteShared: Effect.fnUntraced(function* (which) {
    const { facts, quote } = yield* aboutOpenQuote(which);
    return {
      facts: (wording, reader) => ({
        ...facts(wording, reader),
        customer: quote.buyer.name,
        message: quote.notes,
      }),
    };
  }),
  QuoteEnding: aboutOpenQuote,
  QuoteAccepted: Effect.fnUntraced(function* ({ quoteId: id }) {
    const { read } = yield* Database;
    const { own: quote } = yield* Quotes.find(id);
    const { depositInvoice, invoice } = yield* asked(
      read.query.quotes.findFirst({ where: { id, stage: "accepted" }, with: { depositInvoice: true, invoice: true } }),
    );
    if (invoice === null) return yield* new NotFound();
    const first = depositInvoice ?? invoice;
    const { href: link } = yield* Site.invoicePage(first.id);
    return {
      facts: (wording) => {
        const { format } = wording;
        const ofDeposit =
          depositInvoice === null
            ? { deposit: "", rest: "", restOn: "" }
            : {
                deposit: format.money(money(depositInvoice.total, quote.currency)),
                rest: format.money(money(invoice.total, quote.currency)),
                restOn: format.day(invoice.dueOn),
              };
        return { ...termsOf(quote, wording), ...ofDeposit, dueOn: format.day(first.dueOn), link };
      },
    };
  }),
  QuoteMessage: Effect.fnUntraced(function* ({ messageId }) {
    const { admin, message, quote } = yield* aboutQuoteMessage(messageId);
    const { settings } = yield* Office;
    const { href: link } = yield* Site.quotePage(quote.id);
    const passage = yield* drawn(message, { isOwn: true });
    return {
      facts: () => ({
        quote: quote.number,
        subject: quote.subject,
        actor: admin?.name ?? settings.companyName,
        message: passage,
        link,
      }),
    };
  }),
  ProjectMessage: Effect.fnUntraced(function* ({ messageId }) {
    const { admin, message, project } = yield* aboutProjectMessage(messageId);
    const { settings } = yield* Office;
    const { href: link } = yield* Site.projectPage(project.id);
    const passage = yield* drawn(message, { isOwn: true });
    return {
      facts: () => ({ project: project.title, actor: admin?.name ?? settings.companyName, message: passage, link }),
    };
  }),
  TaskWaiting: Effect.fnUntraced(function* ({ taskId: id }) {
    const { read } = yield* Database;
    const { dueOn, project, title } = yield* asked(
      read.query.projectTasks.findFirst({
        where: { id, isForCustomer: true, doneAt: { isNull: true } },
        with: { project: { columns: { id: true, title: true } } },
      }),
    );
    const { href: link } = yield* Site.taskPage(project.id, id);
    return {
      facts: ({ format }) => ({
        project: project.title,
        task: title,
        dueOn: dueOn === null ? "" : format.day(dueOn),
        link,
      }),
    };
  }),
  TaskAnswered: Effect.fnUntraced(function* ({ messageId }) {
    const { answer, message, project } = yield* aboutProjectMessage(messageId);
    if (answer === null) return yield* new NotFound();
    const { href: link } = yield* Site.projectPage(project.id);
    return {
      facts: ({ format, messages: { objection, vocabulary } }) => ({
        project: project.title,
        task: answer.task,
        event: vocabulary.taskAnswer[answer.isConfirmed ? "confirmed" : "returned"],
        details: Array.join(
          [
            ...Array.map(answer.checklist, ({ isTicked, text }) => `${isTicked ? "✓" : "–"} ${text}`),
            ...(answer.wishedFor === null
              ? []
              : [objection.fact(vocabulary.taskAnswer.wishedFor, format.instantWithZone(answer.wishedFor))]),
          ],
          "\n",
        ),
        message,
        link,
      }),
    };
  }),
  CommissionPaid: ({ amount }) => Effect.succeed({ facts: ({ format }) => ({ amount: format.money(amount) }) }),
  PayoutRequested: ({ account, amount }) =>
    Effect.succeed({ facts: ({ format }) => ({ amount: format.money(amount), ...account }) }),
  PayoutSent: ({ account, amount, reference }) =>
    Effect.succeed({ facts: ({ format }) => ({ amount: format.money(amount), reference, ...account }) }),
  PayoutDeclined: ({ amount, reason }) =>
    Effect.succeed({ facts: ({ format }) => ({ amount: format.money(amount), reason }) }),
  AffiliateMonthly: Effect.fnUntraced(function* ({ affiliateId, span }) {
    const { earned, maturing, paidOut, payable, referred } = yield* Affiliates.figuresOf(affiliateId, span);
    const { href: link } = yield* Site.affiliatePage;
    return {
      facts: ({ format }) => ({
        period: format.span(span),
        referred: format.number(referred),
        earned: format.money(earned),
        paidOut: format.money(paidOut),
        payable: format.money(payable),
        maturing: format.money(maturing),
        link,
      }),
    };
  }),
  Statement: Effect.fnUntraced(function* ({ customerId, span }) {
    const { closing } = yield* ofAccount(customerId)(Books.statement(span));
    const { href } = yield* Site.statementPage(span);
    return { facts: ({ format }) => ({ period: format.span(span), closing: format.money(closing), link: href }) };
  }),
  TaxIdUnknown: Effect.fnUntraced(function* ({ checkId: id }) {
    const { read } = yield* Database;
    const { customer, number } = yield* asked(
      read.query.taxIdChecks.findFirst({ where: { id }, with: { customer: true } }),
    );
    const isStill =
      Option.isNone(confirmed(customer)) && Option.exists(readTaxId(customer.taxId), ({ text }) => text === number);
    if (!isStill) return yield* new NotFound();
    const { href: link } = yield* Site.profilePage;
    return { facts: () => ({ taxId: customer.taxId, link }) };
  }),
  StaffNewOrder: Effect.fnUntraced(function* ({ orderId }) {
    const { factsOf } = yield* findOrder(orderId);
    const { href: link } = yield* Site.staffOrderPage(orderId);
    return { facts: (wording) => ({ ...factsOf(wording), link }) };
  }),
  StaffTicket: ({ replyId }) => aboutTicketForStaff(replyId),
  StaffHeldMail: ({ replyId }) => aboutTicketForStaff(replyId),
  StaffAssignment: ({ ticketId }) => Effect.flatMap(lastReplyOf(ticketId), aboutTicketForStaff),
  StaffReplyDue: Effect.fnUntraced(function* ({ dueAt, replyId }) {
    const { facts, ticket } = yield* aboutTicketForStaff(replyId);
    // The whole department is told, whoever takes care of the ticket.
    return {
      ticket: { ...ticket, assigneeId: null },
      facts: ({ format }) => ({ ...facts(), dueBy: format.instantWithZone(dueAt) }),
    };
  }),
  StaffTicketRule: Effect.fnUntraced(function* ({ rule, ticketId }) {
    const { facts, ticket } = yield* aboutTicketForStaff(yield* lastReplyOf(ticketId));
    // The whole department is told, whoever takes care of the ticket.
    return { ticket: { ...ticket, assigneeId: null }, facts: () => ({ ...facts(), rule }) };
  }),
  StaffAnswerUnsent: Effect.fnUntraced(function* ({ rule, ticketId }) {
    const { facts, ticket } = yield* aboutTicketForStaff(yield* lastReplyOf(ticketId));
    return {
      ticket: { ...ticket, assigneeId: null },
      facts: ({ messages }) => ({ ...facts(), reason: messages.rule[rule] }),
    };
  }),
  StaffTicketNews: Effect.fnUntraced(function* ({ activityId: id, replyId, ticketId }) {
    const { read } = yield* Database;
    const { department, number, subject, ...ticket } = yield* asked(
      read.query.tickets.findFirst({ where: { id: ticketId }, with: { department: true } }),
    );
    const event = yield* asked(read.query.activities.findFirst({ where: { id }, with: Logs.whoActed }));
    const { href: link } = yield* Site.staffTicketPage(ticketId);
    const message = Predicate.isNull(replyId) ? "" : yield* passageOf((yield* findReply(replyId, "for staff")).reply);
    return {
      ticket: subjectFrom({ ...ticket, department, number, subject }, replyId),
      facts: ({ format, messages }) => ({
        actor: Logs.nameOf(event) ?? messages.vocabulary.actorKind[event.actor],
        event: Activity.match(event.activity, messages.activity(format)),
        ticket: number,
        subject,
        message,
        link,
      }),
    };
  }),
  StaffMention: Effect.fnUntraced(function* ({ replyId }) {
    const { reply, subject: about, ticket } = yield* findReply(replyId, "for staff");
    const message = yield* passageOf(reply);
    const { href: link } = yield* Site.staffTicketPage(ticket.id);
    const { settings } = yield* Office;
    const actor = reply.admin?.name ?? settings.companyName;
    return { ticket: about, facts: () => ({ actor, ticket: ticket.number, subject: ticket.subject, message, link }) };
  }),
  StaffDelivery: Effect.fnUntraced(function* ({ deliveryId: id, state }) {
    const { read } = yield* Database;
    const { correction, invoice, invoiceId, steps } = yield* asked(
      read.query.deliveries.findFirst({
        where: { id },
        with: {
          invoice: { columns: { number: true }, with: { customer: { columns: { name: true } } } },
          correction: { columns: { kind: true, number: true } },
          steps: { columns: { detail: true }, where: { state }, orderBy: { at: "desc", id: "desc" }, limit: 1 },
        },
      }),
    );
    const { href: link } = yield* Site.staffInvoicePage(invoiceId);
    const activity = Activity.cases.DeliveryChanged.make({
      invoiceId,
      invoice: invoice.number ?? "",
      correction,
      state,
    });
    return {
      facts: ({ format, messages }) => ({
        customer: invoice.customer.name,
        event: Activity.match(activity, messages.activity(format)),
        reason: Array.head(steps).pipe(
          Option.flatMapNullishOr(({ detail }) => detail),
          Option.getOrElse(() => ""),
        ),
        link,
      }),
    };
  }),
  StaffDispute: Effect.fnUntraced(function* ({ disputeId }) {
    const { about, dueBy, reason } = yield* aboutDispute(disputeId);
    return {
      facts: (wording) => ({
        ...about(wording),
        reason,
        dueBy: dueBy === null ? "" : wording.format.instantWithZone(dueBy),
      }),
    };
  }),
  StaffDisputeDecided: Effect.fnUntraced(function* ({ disputeId, outcome }) {
    const { about } = yield* aboutDispute(disputeId);
    return {
      facts: (wording) => ({ ...about(wording), event: wording.messages.mail.disputeOutcome[outcome] }),
    };
  }),
  StaffRefundFailed: Effect.fnUntraced(function* ({ reason, refund, transactionId: id }) {
    const { read } = yield* Database;
    const { customer, gateway, reference } = yield* asked(
      read.query.transactions.findFirst({
        where: { id },
        columns: { gateway: true, reference: true },
        with: { customer: { columns: { name: true } } },
      }),
    );
    const { href: link } = yield* Site.staffTransactionPage(id);
    const activity = Activity.cases.RefundFailed.make({
      transactionId: id,
      gateway,
      payment: reference ?? "",
      refund,
      reason,
    });
    return {
      facts: ({ format, messages }) => ({
        customer: customer.name,
        event: Activity.match(activity, messages.activity(format)),
        link,
      }),
    };
  }),
  StaffProjectNews: Effect.fnUntraced(function* ({ activityId: id, projectId }) {
    const { read } = yield* Database;
    const { title } = yield* asked(
      read.query.projects.findFirst({ where: { id: projectId }, columns: { title: true } }),
    );
    const event = yield* asked(read.query.activities.findFirst({ where: { id }, with: Logs.whoActed }));
    const { href: link } = yield* Site.staffProjectPage(projectId);
    return {
      facts: ({ format, messages }) => ({
        actor: Logs.nameOf(event) ?? messages.vocabulary.actorKind[event.actor],
        event: Activity.match(event.activity, messages.activity(format)),
        project: title,
        link,
      }),
    };
  }),
  StaffProfileChanged: Effect.fnUntraced(function* ({ changes, customerId: id }) {
    const { read } = yield* Database;
    const { name: customer } = yield* asked(read.query.customers.findFirst({ where: { id }, columns: { name: true } }));
    const { href: link } = yield* Site.staffCustomerPage(id);
    return {
      facts: ({ messages }) => ({
        customer,
        changes: valuesOf(
          Array.map(changes, ({ after, before, field }) => ({
            label: messages.vocabulary.profileField[field],
            value: messages.mail.changed(before || "–", after || "–"),
          })),
          messages,
        ),
        link,
      }),
    };
  }),
  StaffFileReceived: Effect.fnUntraced(function* ({ fileId: id }) {
    const { read } = yield* Database;
    const { customer, title } = yield* asked(
      read.query.customerFiles.findFirst({
        where: { id },
        columns: { title: true },
        with: { customer: { columns: { id: true, name: true } } },
      }),
    );
    const { href: link } = yield* Site.staffFilesPage(customer.id);
    return { facts: () => ({ customer: customer.name, file: title, link }) };
  }),
  StaffProjectMention: Effect.fnUntraced(function* ({ messageId }) {
    const { admin, message, project } = yield* aboutProjectMessage(messageId);
    const { href: link } = yield* Site.staffProjectPage(project.id);
    const { settings } = yield* Office;
    const passage = yield* drawn(message, { isOwn: true });
    return {
      facts: () => ({ actor: admin?.name ?? settings.companyName, project: project.title, message: passage, link }),
    };
  }),
  StaffNoteMention: Effect.fnUntraced(function* ({ noteId }) {
    const { read } = yield* Database;
    const { admin, customer, text } = yield* asked(
      read.query.customerNotes.findFirst({
        where: { id: noteId },
        with: { customer: { columns: { id: true, name: true } }, admin: { columns: { name: true } } },
      }),
    );
    const { href: link } = yield* Site.staffNotesPage(customer.id);
    const { settings } = yield* Office;
    const message = yield* drawn(text, { isOwn: true });
    return { facts: () => ({ actor: admin?.name ?? settings.companyName, customer: customer.name, message, link }) };
  }),
  StaffDomains: Effect.fnUntraced(function* ({ day }) {
    const { read } = yield* Database;
    const found = yield* read.query.domainFindings.findMany({
      where: { toldOn: day },
      columns: { found: true, isTaken: true, recorded: true },
      with: { domain: { columns: { name: true } } },
      orderBy: { id: "asc" },
      limit: mostFindings + 1,
    });
    if (!Array.isReadonlyArrayNonEmpty(found)) return yield* new NotFound();
    const { href: link } = yield* Site.staffFindingsPage;
    const told = Array.take(found, mostFindings);
    const [open, taken] = [Array.filter(told, (one) => !one.isTaken), Array.filter(told, (one) => one.isTaken)];
    return {
      facts: (wording) => {
        const { format, messages } = wording;
        const { findings, item } = messages.mail;
        const listed = (title: string, some: typeof open) =>
          some.length === 0
            ? []
            : [
                Array.join(
                  [
                    title,
                    ...Array.flatMap(some, ({ domain, ...finding }) =>
                      Array.map(differencesOf(finding, wording), ({ change }) =>
                        item(format.host(domain.name), change),
                      ),
                    ),
                  ],
                  "\n",
                ),
              ];
        const parts = [
          ...listed(findings.open, open),
          ...listed(findings.taken, taken),
          ...(found.length > mostFindings ? [findings.more] : []),
        ];
        return { items: Array.join(parts, "\n\n"), link };
      },
    };
  }),
  StaffCancellation: Effect.fnUntraced(function* ({ serviceId }) {
    const { read } = yield* Database;
    const { endsOn, reason, service } = yield* asked(
      read.query.cancelRequests.findFirst({
        where: { serviceId, withdrawnOn: { isNull: true } },
        orderBy: { id: "desc" },
        with: { service: { with: { product: ofProduct, customer: ofName } } },
      }),
    );
    const { href: link } = yield* Site.staffServicePage(serviceId);
    return {
      facts: ({ format, translate }) => ({
        customer: service.customer.name,
        product: translate(itemName(service)),
        domain: service.domain === null ? "" : format.host(service.domain),
        endsOn: format.day(endsOn),
        reason,
        link,
      }),
    };
  }),
  StaffQuoteAnswered: Effect.fnUntraced(function* ({ quoteId, stage }) {
    const { own: quote, buyer } = yield* Quotes.find(quoteId);
    const { href: link } = yield* Site.staffQuotePage(quoteId);
    return {
      facts: ({ format, messages }) => ({
        quote: quote.number,
        subject: quote.subject,
        customer: buyer.name,
        event: messages.vocabulary.quoteStage[stage],
        total: format.money(money(quote.total, quote.currency)),
        link,
      }),
    };
  }),
  StaffQuoteMessage: Effect.fnUntraced(function* ({ messageId }) {
    const { message, quote, wish } = yield* aboutQuoteMessage(messageId);
    const passage = message === "" ? "" : yield* drawn(message, { isOwn: false });
    const { href: link } = yield* Site.staffQuotePage(quote.id);
    return {
      facts: ({ format, messages }) => {
        const { document, vocabulary } = messages;
        return {
          quote: quote.number,
          subject: quote.subject,
          customer: quote.customer?.name ?? "",
          event: wish === null ? "" : vocabulary.quoteWish[wish._tag],
          details:
            wish?._tag === "Change"
              ? valuesOf(
                  [
                    { label: document.description, value: wish.description },
                    { label: document.quantity, value: format.number(wish.quantity) },
                    ...(wish.on === null ? [] : [{ label: document.day, value: format.day(wish.on) }]),
                  ],
                  messages,
                )
              : "",
          message: passage,
          link,
        };
      },
    };
  }),
  StaffTodo: Effect.fnUntraced(function* ({ todoId: id }) {
    const { read } = yield* Database;
    const { about, dueOn, text, title } = yield* asked(
      read.query.todos.findFirst({ where: { id, doneAt: { isNull: true } } }),
    );
    const { href: link } = yield* Site.staffTodoPage(id);
    // Whoever has to do it reads it in any case. Who reads the log may not see what it is about.
    const isOpen = about === null || needsOfHit[about._tag] === needsOfMail.StaffTodo;
    const said = (words: string) => (isOpen ? words : Redacted.make(words));
    return {
      facts: ({ format }) => ({
        todo: said(title),
        details: said(text),
        dueOn: dueOn === null ? "" : format.day(dueOn),
        link,
      }),
    };
  }),
  StaffView: Effect.fnUntraced(function* ({ count, names, viewId: id }) {
    const { read } = yield* Database;
    const { conditions, name: view } = yield* asked(read.query.savedViews.findFirst({ where: { id } }));
    const { href: link } = yield* Site.staffViewPage(conditions);
    return { facts: ({ format }) => ({ view, count: format.number(count), details: Array.join(names, "\n"), link }) };
  }),
  StaffReports: Effect.fnUntraced(function* ({ day, dispatchId }) {
    const { comeIn, parts, span } = yield* Dispatches.contentOf(dispatchId, day);
    const modules = yield* Modules.named;
    return {
      enclosures: Array.filter(Array.map(parts, Struct.get("file")), Predicate.isNotNull),
      facts: (wording, { address }) => {
        const { format, messages } = wording;
        const { entries, tooLarge } = messages.mail.reports;
        return {
          period: span === null ? format.day(day) : format.span(span),
          reports: Array.map(parts, ({ isTooLarge, link, name, sums }) => ({
            report: name._tag === "Report" ? messages.report.report[name.name].title : name.name,
            // Who reads the log may not see the figures.
            details: Redacted.make(
              valuesOf(
                Array.map(sums, ({ cells, column }) => ({
                  label: column === null ? entries : messages.report.column[column],
                  value: format.list(Array.map(cells, (cell) => cellText(cell, wording, modules))),
                })),
                messages,
              ),
            ),
            reason: isTooLarge ? tooLarge : "",
            link: Array.contains(comeIn, address) ? link.href : "",
          })),
        };
      },
    };
  }),
  StaffSummary: Effect.fnUntraced(function* ({ runId }) {
    const { counts, run } = yield* DailyHistory.summary(runId);
    const { href: link } = yield* Site.staffDailyRunPage(runId);
    return {
      facts: ({ format, messages }) => {
        const lines = (of: (count: DailyCount) => number | null) =>
          valuesOf(
            Array.flatMap(counts, (one) => {
              const many = of(one);
              return many === null || many === 0
                ? []
                : [{ label: messages.vocabulary.dailyTask[one.task], value: format.number(many) }];
            }),
            messages,
          );
        return {
          day: format.day(run.day),
          details: lines(({ done }) => done),
          failures: run.failed === 0 ? "" : format.number(run.failed),
          heldBack: lines(({ heldBack }) => heldBack),
          link,
        };
      },
    };
  }),
  StaffDigest: Effect.fnUntraced(function* ({ adminId, toldAt }) {
    const { read } = yield* Database;
    const found = yield* read.query.digestEntries.findMany({
      where: { adminId, toldAt: { eq: toldAt } },
      orderBy: { createdAt: "asc", id: "asc" },
    });
    if (!Array.isReadonlyArrayNonEmpty(found)) return yield* new NotFound();
    return {
      facts: ({ format }) => ({
        day: format.day(format.dayOf(toldAt)),
        // It is made of what its reader may see. Who reads the log may see less.
        entries: Array.map(found, ({ createdAt, link, subject }) => ({
          at: format.instant(createdAt),
          subject: Redacted.make(subject),
          link: link ?? "",
        })),
      }),
    };
  }),
  StaffFailure: Effect.fnUntraced(function* ({ failureId: id }) {
    const { read } = yield* Database;
    const { task, subject, trouble } = yield* asked(
      read.query.failures.findFirst({
        columns: { task: true, subject: true, trouble: true },
        where: { id },
      }),
    );
    const { href: link } = yield* Site.staffFailurePage(id);
    return {
      facts: (wording) => ({
        task: wording.messages.vocabulary.task[task],
        subject,
        reason: troubleText(trouble, wording.messages),
        link,
      }),
    };
  }),
  StaffEvent: Effect.fnUntraced(function* ({ deliveryId: id }) {
    const { read } = yield* Database;
    const { event, hook } = yield* asked(read.query.hookDeliveries.findFirst({ where: { id }, with: { hook: true } }));
    const modules = yield* Modules.named;
    return {
      language: hook.language,
      facts: (wording) => {
        const telling = tellingOf(event, wording, modules);
        const facts = Array.map(telling.facts, ({ name, value }) => ({ label: name, value }));
        return { event: telling.title, details: valuesOf(facts, wording.messages), link: event.link ?? "" };
      },
    };
  }),
  StaffMailReturned: Effect.fnUntraced(function* ({ logId: id }) {
    const { read } = yield* Database;
    const { customer, recipient, returned } = yield* asked(
      read.query.emailLogs.findFirst({
        columns: { recipient: true, returned: true },
        where: { id },
        with: { customer: { columns: { name: true } } },
      }),
    );
    const { href: link } = yield* Site.staffMailPage(id);
    // Its subject is for those who may read the mail, whom the link leads to it.
    return { facts: () => ({ customer: customer?.name ?? "", email: recipient, reason: returned ?? "", link }) };
  }),
  StaffCampaignHalted: Effect.fnUntraced(function* ({ campaignId: id, halt }) {
    const { read } = yield* Database;
    const { name } = yield* asked(read.query.campaigns.findFirst({ columns: { name: true }, where: { id } }));
    const { href: link } = yield* Site.staffCampaignPage(id);
    return { facts: (wording) => ({ event: name, reason: haltText(halt, wording), link }) };
  }),
  StaffKeyEnding: Effect.fnUntraced(function* ({ keyId }) {
    const { read } = yield* Database;
    const found = yield* asked(
      read.query.apiKeys.findFirst({
        where: { id: keyId },
        columns: { description: true, ending: true, expiresAt: true, successorId: true },
        with: { days: { columns: { lastAt: true }, orderBy: { day: "desc" }, limit: 1 } },
      }),
    );
    const { days, description, ending, expiresAt, successorId } = found;
    // Whoever has replaced it meanwhile knows.
    if (expiresAt === null || successorId !== null) return yield* new NotFound();
    const { href: link } = yield* Site.ownKeyPage(keyId);
    return {
      facts: ({ format }) => ({
        description,
        ending,
        until: format.instantWithZone(expiresAt),
        at: Option.match(Array.head(days), {
          onNone: () => "",
          onSome: ({ lastAt }) => format.instantWithZone(lastAt),
        }),
        link,
      }),
    };
  }),
  StaffServer: Effect.fnUntraced(function* ({ checks, isAnswering, name, serverId }) {
    const { href: link } = yield* Site.staffServersPage;
    const activity = Activity.cases[isAnswering ? "ServerAnswering" : "ServerSilent"].make({ serverId, name, checks });
    return { facts: ({ format, messages }) => ({ event: Activity.match(activity, messages.activity(format)), link }) };
  }),
  StaffVisitorBlocked: Effect.fnUntraced(function* ({ email, network, until }) {
    const { href: link } = yield* Site.staffBlocksPage;
    return { facts: ({ format }) => ({ network, email, until: format.instantWithZone(until), link }) };
  }),
} satisfies {
  readonly [Name in WordedName]: (message: Extract<Message, { readonly _tag: Name }>) => Uses<Name>;
};

/** A dispute, and what every mail about one says of it. */
const aboutDispute = Effect.fnUntraced(function* (id: DisputeId) {
  const { read } = yield* Database;
  const { amount, customer, dueBy, gateway, payment, reason } = yield* asked(
    read.query.disputes.findFirst({
      where: { id },
      with: {
        customer: { columns: { name: true }, with: { money: true } },
        payment: { columns: { reference: true } },
      },
    }),
  );
  const { href: link } = yield* Site.staffDisputePage(id);
  const { code, decimals } = customer.money;
  const modules = yield* Modules.namedOpenly;
  return {
    dueBy,
    reason,
    about: ({ format, translate }: Wording) => ({
      customer: customer.name,
      amount: format.money({ amount, currency: { code, decimals } }),
      payment: payment.reference,
      provider: moduleName(gateway, { modules, translate }),
      link,
    }),
  };
});

/** A project, with a link to it if the operator shows customers their projects. */
const aboutProject = Effect.fnUntraced(function* (id: ProjectId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { dueOn, state, title } = yield* asked(read.query.projects.findFirst({ where: { id }, with: { state: true } }));
  const link = settings.projectsShown === null ? "" : (yield* Site.projectPage(id)).href;
  return {
    facts: (wording: Wording) => ({
      project: title,
      status: projectStatusName(wording, state),
      dueOn: dueOn === null ? "" : wording.format.day(dueOn),
      link,
    }),
  };
});

/** What staff write about. They can write of what is over as well, but not of an invoice that nobody has got yet. */
const aboutMatter = {
  Customer: ({ id }) => aboutCustomer(id),
  Service: ({ id }) => aboutAccess(...ServiceStatus.literals)(id),
  Domain: ({ id }) => aboutDomain({ domainId: id }),
  Invoice: Effect.fnUntraced(function* ({ id }) {
    const { facts, invoice } = yield* aboutInvoice(...IssuedStatus.literals)({ invoiceId: id });
    const settled = yield* invoice.status === "unpaid" ? chargeOf(invoice) : paymentOf(invoice);
    return { facts: (wording) => ({ paidOn: "", chargeOn: "", ...facts(wording), ...settled(wording) }) };
  }),
  Project: ({ id }) => aboutProject(id),
} satisfies { readonly [Name in Matter["_tag"]]: (matter: Extract<Matter, { readonly _tag: Name }>) => Uses<Name> };

/** What staff have written. Who sends it and what goes along is in the template with which they began. */
const written = Effect.fnUntraced(function* ({
  about,
  draft,
  files = [],
  templateId,
}: Extract<Message, { readonly _tag: "Custom" }>) {
  const { read } = yield* Database;
  const begun =
    templateId === null
      ? undefined
      : yield* read.query.mailTemplates.findFirst({ where: { id: templateId }, with: { files: true } });
  // A file that was removed meanwhile stays behind.
  const along = Array.isReadonlyArrayEmpty(files)
    ? []
    : yield* read.query.customerFiles.findMany({ where: { id: { in: [...files] } }, orderBy: { id: "asc" } });
  const { facts } = yield* Matter.match(about, aboutMatter);
  return {
    facts,
    template: { delivery: usualDelivery, ...begun, files: [...(begun?.files ?? []), ...along], drafts: draft },
  };
});

export const subjectOf = (message: Message) => Message.match(message, { ...abouts, Custom: written });
