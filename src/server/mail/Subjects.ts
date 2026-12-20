/**
 * What each message is about, as it is at the moment when the message goes
 * out. What is gone, or is not so any more, is not found: nobody is reminded
 * of an invoice that is paid by now.
 */
import { Array, Effect, pipe, Predicate, Redacted, String, Struct } from "effect";

import { Activity } from "#domain/Activity";
import type * as Amount from "#domain/Amount";
import { NotFound } from "#domain/Errors";
import type { DomainId, InvoiceId, OrderId, ServiceId, TicketId, TicketReplyId } from "#domain/Ids";
import { taskOf, Trouble } from "#domain/Job";
import { type Draft, Message } from "#domain/Message";
import type { Currency } from "#domain/Money";
import { Suspension } from "#domain/Suspension";
import * as Tax from "#domain/Tax";
import type { TemplateName, VariableOf } from "#domain/Templates";
import type { InEach } from "#domain/Translated";
import { type InvoiceStatus, LiveServiceStatus, type ReplyAuthor, type ServiceStatus } from "#domain/Vocabulary";

import { Database } from "../database/Database.ts";
import type * as tables from "../database/schema/index.ts";
import { policyOf } from "../Invoices.ts";
import { balanceOf, type Invoice } from "../Ledger.ts";
import { nameOf, whoActed } from "../Logs.ts";
import { asked, Office } from "../Operation.ts";
import * as Quotes from "../Quotes.ts";
import { Vault } from "../security/Vault.ts";
import * as Site from "../Site.ts";
import type { Wording } from "../Wording.ts";
import type { Fact } from "./Letter.ts";
import { passageOf } from "./Passage.ts";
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
  readonly language: typeof tables.tickets.$inferSelect.language;
}

type About<Variable extends string> = {
  readonly facts: (wording: Wording, reader: Reader) => Readonly<Record<Variable, Fact>>;
  /** The words for this occasion, which replace the template. */
  readonly drafts?: InEach<Draft> | undefined;
  readonly ticket?: Ticket;
};
export type Subject = About<string>;

const money = (amount: Amount.Amount, { code, decimals }: Currency) => ({
  amount,
  currency: { code, decimals },
});

interface Line {
  readonly description: string;
  readonly amount: Amount.Amount;
}

/** What something costs, line by line. Taxes are only among them if they come on top. */
const itemsOf = (
  lines: ReadonlyArray<Line>,
  taxes: ReadonlyArray<Tax.Charged>,
  isInclusive: boolean,
  currency: Currency,
  { format, messages }: Wording,
): string =>
  pipe(
    [...lines, ...(isInclusive ? [] : Array.map(taxes, ({ amount, name }) => ({ description: name, amount })))],
    Array.map(({ description, amount }) => messages.mail.item(description, format.money(money(amount, currency)))),
    Array.join("\n"),
  );

const itemsOfInvoice = (invoice: Invoice, currency: Currency, wording: Wording): string => {
  const policy = policyOf(invoice);
  return itemsOf(invoice.items, Tax.charges(policy, invoice.items), policy.inclusive, currency, wording);
};

const withItems = { items: { orderBy: { id: "asc" } } } as const;
const withMoney = { customer: { with: { money: true } } } as const;

const aboutInvoice = (status: InvoiceStatus) =>
  Effect.fnUntraced(function* ({ invoiceId: id }: { readonly invoiceId: InvoiceId }) {
    const { read } = yield* Database;
    const invoice = yield* asked(
      read.query.invoices.findFirst({ where: { id, status }, with: { ...withItems, ...withMoney } }),
    );
    const currency = invoice.customer.money;
    const link = yield* Site.invoicePage(id);
    return {
      facts: (wording: Wording) => ({
        invoice: invoice.number ?? "",
        items: itemsOfInvoice(invoice, currency, wording),
        total: wording.format.money(money(invoice.total, currency)),
        balance: wording.format.money(money(balanceOf(invoice), currency)),
        dueOn: wording.format.day(invoice.dueOn),
        link: link.href,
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
    items: Predicate.isNull(invoice) ? "" : itemsOfInvoice(invoice, customer.money, wording),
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
        with: { product: { with: { welcome: true } }, server: true },
      }),
    );
    const link = yield* Site.servicePage(id);
    const factsOf = ({ format, translate }: Wording) => ({
      product: translate(service.product.name),
      domain: service.domain === null ? "" : format.host(service.domain),
      link: link.href,
    });
    return { service, factsOf };
  });

const aboutDomain = Effect.fnUntraced(function* ({ domainId: id }: { readonly domainId: DomainId }) {
  const { read } = yield* Database;
  const { name, expiresOn } = yield* asked(read.query.domains.findFirst({ where: { id } }));
  const link = yield* Site.domainPage(id);
  return {
    facts: ({ format }: Wording) => ({
      domain: format.host(name),
      expiresOn: expiresOn === null ? "" : format.day(expiresOn),
      link: link.href,
    }),
  };
});

type Conversation = typeof tables.tickets.$inferSelect & Pick<Ticket, "department">;

/** What a mail has to know of the ticket that it is about, and of the message that it repeats, if it does. */
const subjectFrom = (ticket: Conversation, replyId: TicketReplyId | null): Ticket => {
  const { guestEmail, guestName } = ticket;
  const guest = guestEmail === null || guestName === null ? null : { name: guestName, email: guestEmail };
  return { ...ticket, guest, replyId };
};

/** A message in a ticket. Notes among staff are not for anybody else. */
const findReply = Effect.fnUntraced(function* (
  id: TicketReplyId,
  notes: "with notes" | "without notes" = "without notes",
) {
  const { read } = yield* Database;
  const { ticket, ...reply } = yield* asked(
    read.query.ticketReplies.findFirst({
      where: { id, ...(notes === "with notes" ? {} : { internal: false }) },
      with: { admin: true, contact: true, ticket: { with: { customer: true, department: true } } },
    }),
  );
  return { reply, ticket, subject: subjectFrom(ticket, id) };
});

/** Where each of those who get a mail about a ticket finds it. Only those who can open its page are sent there. */
const linksTo = Effect.fnUntraced(function* ({ accessKey, customerId, guestEmail, number }: Conversation) {
  const page = yield* Site.ticketPage(number, null);
  const guestPage = yield* Site.ticketPage(number, accessKey);
  return (reader: Reader): Fact => {
    if (reader.customerId !== null && reader.customerId === customerId) return page.href;
    return reader.address === guestEmail ? Redacted.make(guestPage.href) : "";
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
  const { reply, ticket, subject } = yield* findReply(replyId);
  const message = yield* passageOf(reply);
  const linkFor = yield* linksTo(ticket);
  return {
    ticket: subject,
    facts: (_: Wording, reader: Reader) => ({
      ticket: ticket.number,
      subject: ticket.subject,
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
      where: { ticketId, internal: false, author },
      orderBy: { id: "desc" },
      columns: { id: true },
    });
  const { id } = (yield* last({ ne: "staff" })) ?? (yield* asked(last("staff")));
  return id;
});

/** What staff are told about a message in a ticket. */
const aboutTicketForStaff = Effect.fnUntraced(function* (id: TicketReplyId) {
  const { reply, ticket, subject } = yield* findReply(id);
  const message = yield* passageOf(reply);
  const { href: link } = yield* Site.staffTicketPage(ticket.id);
  const { settings } = yield* Office;
  const author =
    reply.author === "staff"
      ? (reply.admin?.name ?? settings.companyName)
      : (reply.sender ?? reply.contact?.name ?? ticket.customer?.name ?? ticket.guestName ?? "");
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

const firstLine = (text: string): string => Array.join(Array.take(String.split(text, "\n"), 1), "");

const reasonOf = (trouble: Trouble, { messages }: Wording): string =>
  Trouble.match(trouble, {
    Rule: ({ rule, detail }) => Array.join([messages.rule[rule], ...(detail === null ? [] : [detail])], "\n"),
    Elsewhere: Struct.get("detail"),
    // What follows is where in whm it happened, which the list of failures has.
    Fault: ({ detail }) => firstLine(detail),
  });

const nothingMore = { facts: () => ({}) };

const abouts = {
  Welcome: () =>
    Effect.map(Site.signInPage, ({ href: link }) => ({
      facts: (_: Wording, { address }: Reader) => ({ email: address, link }),
    })),
  VerifyEmail: ({ link }) => Effect.succeed({ facts: () => ({ link: Redacted.make(link) }) }),
  ResetPassword: ({ link }) => Effect.succeed({ facts: () => ({ link: Redacted.make(link) }) }),
  Invitation: ({ link }) =>
    Effect.succeed({ facts: (_, { address }) => ({ email: address, link: Redacted.make(link) }) }),
  EmailChanged: ({ email }) => Effect.succeed({ facts: () => ({ email }) }),
  OrderConfirmation: Effect.fnUntraced(function* ({ orderId }) {
    const { invoice, factsOf } = yield* findOrder(orderId);
    const link = Predicate.isNull(invoice) ? "" : (yield* Site.invoicePage(invoice.id)).href;
    return { facts: (wording) => ({ ...factsOf(wording), link }) };
  }),
  InvoiceCreated: aboutInvoice("unpaid"),
  InvoiceReminder: aboutInvoice("unpaid"),
  InvoiceOverdue: aboutInvoice("unpaid"),
  InvoicePaid: aboutInvoice("paid"),
  PaymentFailed: aboutInvoice("unpaid"),
  ServiceWelcome: Effect.fnUntraced(function* ({ serviceId }) {
    const vault = yield* Vault;
    const { service, factsOf } = yield* aboutService(...LiveServiceStatus.literals)(serviceId);
    const password = service.password === null ? "" : yield* vault.open("service", service.password);
    const { server } = service;
    return {
      drafts: service.product.welcome?.drafts,
      facts: (wording) => ({
        ...factsOf(wording),
        server: server?.hostname ?? "",
        ip: service.ip === "" ? (server?.ip ?? "") : service.ip,
        nameservers: Array.join(server?.nameservers ?? [], "\n"),
        username: service.username,
        password,
      }),
    };
  }),
  ServiceSuspended: Effect.fnUntraced(function* ({ serviceId }) {
    const { service, factsOf } = yield* aboutService("suspended")(serviceId);
    const { suspension } = service;
    return {
      facts: (wording) => ({
        ...factsOf(wording),
        reason: suspension === null ? "" : Suspension.match(suspension, wording.messages.suspension),
      }),
    };
  }),
  ServiceUnsuspended: ({ serviceId }) =>
    Effect.map(aboutService("active")(serviceId), ({ factsOf }) => ({ facts: factsOf })),
  DomainRegistered: aboutDomain,
  DomainTransferred: aboutDomain,
  DomainRenewed: aboutDomain,
  TicketOpened: aboutTicket,
  TicketReplied: aboutTicket,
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
  QuoteDelivered: Effect.fnUntraced(function* ({ quoteId: id }) {
    const { own: quote } = yield* Quotes.find(id);
    if (quote.stage !== "delivered") return yield* new NotFound();
    const { href } = yield* Site.quotePage(id);
    return {
      facts: (wording, { customerId }) => {
        const { format, messages } = wording;
        const lines = Array.map(quote.lines, ({ amount, description, quantity }) => ({
          description: quantity === 1 ? description : messages.invoice.times(format.number(quantity), description),
          amount,
        }));
        return {
          quote: quote.number,
          subject: quote.subject,
          items: itemsOf(lines, quote.taxes, quote.taxInclusive, quote.currency, wording),
          total: format.money(money(quote.total, quote.currency)),
          validUntil: format.day(quote.validUntil),
          // Only who has an account can open the page.
          link: customerId === null ? "" : href,
        };
      },
    };
  }),
  CommissionPaid: ({ amount }) => Effect.succeed({ facts: ({ format }) => ({ amount: format.money(amount) }) }),
  StaffNewOrder: Effect.fnUntraced(function* ({ orderId }) {
    const { factsOf } = yield* findOrder(orderId);
    const { href: link } = yield* Site.staffOrderPage(orderId);
    return { facts: (wording) => ({ ...factsOf(wording), link }) };
  }),
  StaffTicket: ({ replyId }) => aboutTicketForStaff(replyId),
  StaffAssignment: ({ ticketId }) => Effect.flatMap(lastReplyOf(ticketId), aboutTicketForStaff),
  StaffTicketRule: Effect.fnUntraced(function* ({ rule, ticketId }) {
    const { facts, ticket } = yield* aboutTicketForStaff(yield* lastReplyOf(ticketId));
    // The whole department is told, whoever takes care of the ticket.
    return { ticket: { ...ticket, assigneeId: null }, facts: () => ({ ...facts(), rule }) };
  }),
  StaffTicketNews: Effect.fnUntraced(function* ({ activityId: id, replyId, ticketId }) {
    const { read } = yield* Database;
    const { department, number, subject, ...ticket } = yield* asked(
      read.query.tickets.findFirst({ where: { id: ticketId }, with: { department: true } }),
    );
    const event = yield* asked(read.query.activities.findFirst({ where: { id }, with: whoActed }));
    const { href: link } = yield* Site.staffTicketPage(ticketId);
    const message = Predicate.isNull(replyId) ? "" : yield* passageOf((yield* findReply(replyId, "with notes")).reply);
    return {
      ticket: subjectFrom({ ...ticket, department, number, subject }, replyId),
      facts: ({ format, messages }) => ({
        actor: nameOf(event) ?? messages.vocabulary.actorKind[event.actor],
        event: Activity.match(event.activity, messages.activity(format)),
        ticket: number,
        subject,
        message,
        link,
      }),
    };
  }),
  StaffMention: Effect.fnUntraced(function* ({ replyId }) {
    const { reply, subject: about, ticket } = yield* findReply(replyId, "with notes");
    const message = yield* passageOf(reply);
    const { href: link } = yield* Site.staffTicketPage(ticket.id);
    const { settings } = yield* Office;
    const actor = reply.admin?.name ?? settings.companyName;
    return { ticket: about, facts: () => ({ actor, ticket: ticket.number, subject: ticket.subject, message, link }) };
  }),
  StaffFailure: Effect.fnUntraced(function* ({ failureId: id }) {
    const { read } = yield* Database;
    const { job, subject, trouble } = yield* asked(read.query.failures.findFirst({ where: { id } }));
    const { href: link } = yield* Site.staffFailuresPage;
    return {
      facts: (wording) => ({
        task: wording.messages.vocabulary.task[taskOf(job)],
        subject,
        reason: reasonOf(trouble, wording),
        link,
      }),
    };
  }),
} satisfies {
  readonly [Name in TemplateName]: (
    message: Extract<Message, { readonly _tag: Name }>,
  ) => Effect.Effect<About<VariableOf<Name>>, unknown, unknown>;
};

export const subjectOf = (message: Message) =>
  Message.match(message, { ...abouts, Custom: ({ draft }) => Effect.succeed({ ...nothingMore, drafts: draft }) });
