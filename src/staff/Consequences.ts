/** What the server finds that something brings with it which staff are about to do, above the button that does it. */
import { Array, Option } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { type Effect, Effects } from "#components/Effects";
import { explain, type Failure } from "#components/Failure";
import type { Wording } from "#components/Words";
import * as Amount from "#domain/Amount";
import { Consequence, type Consequences as Found } from "#domain/Consequences";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { serviceTitle } from "./Links.ts";

/** What is asked for is not complete before the form is. Until then, and if there is nothing, nothing is said. */
export const Consequences = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  result: AsyncResult.AsyncResult<Found, Failure>,
  /** What the page knows by itself. */
  more: ReadonlyArray<Effect> = [],
) => {
  const { format } = words;
  const { consequences: own } = texts.frame;
  const failure = AsyncResult.error(result);
  // Why it is refused counts more than what it was before.
  if (Option.isSome(failure)) return h.p.class("notice notice-bad").children(explain(failure.value, words));
  const found = Option.getOrElse(AsyncResult.value(result), (): Found => []);
  const effectOf = Consequence.match({
    Relief: ({ by, invoice, isWhole }): Effect => {
      const number = invoice.number ?? texts.billing.invoices.draft;
      return {
        icon: "invoice",
        name: isWhole ? own.withdrawn(number) : own.reduced(number),
        end: format.money({ ...by, amount: Amount.negate(by.amount) }),
      };
    },
    Settled: ({ from, invoice, on, to }): Effect => {
      const number = invoice.number ?? texts.billing.invoices.draft;
      return {
        icon: "invoice",
        ...(on === undefined && to.amount === 0
          ? { name: texts.billing.invoice.title(number), end: words.messages.vocabulary.invoiceStatus.paid }
          : {
              name: on === undefined ? own.settled(number) : own.settledOn(number, format.day(on)),
              before: format.money(from),
              end: format.money(to),
            }),
      };
    },
    Owed: ({ invoice, of }): Effect => ({
      icon: "invoice",
      name: own.owed(invoice.number ?? texts.billing.invoices.draft),
      end: format.money(of),
    }),
    Uncharged: ({ on }): Effect => ({ icon: "schedule", name: own.uncharged, end: format.day(on) }),
    Credit: ({ from, to }): Effect => ({
      icon: "currency",
      name: texts.billing.bank.credit,
      before: format.money(from),
      end: format.money(to),
    }),
    Splittable: ({ until }): Effect => ({ icon: "undo", name: own.splittable, end: format.day(until) }),
    Bill: ({ customer, of }): Effect => ({ icon: "invoice", name: own.bill(customer.name), end: format.money(of) }),
    CreditNote: ({ number, of }): Effect => ({
      icon: "undo",
      name: own.creditNote(number),
      end: format.money({ ...of, amount: Amount.negate(of.amount) }),
    }),
    Invoices: ({ count }): Effect => ({ icon: "invoice", name: own.invoices, end: format.number(count) }),
    Tickets: ({ count }): Effect => ({ icon: "ticket", name: own.tickets, end: format.number(count) }),
    Messages: ({ count }): Effect => ({ icon: "note", name: own.messages, end: format.number(count) }),
    Copies: ({ count }): Effect => ({ icon: "mail", name: own.copies, end: format.number(count) }),
    Files: ({ count }): Effect => ({ icon: "file", name: own.files, end: format.number(count) }),
    Proposals: ({ count }): Effect => ({ icon: "handshake", name: own.proposals, end: format.number(count) }),
    Customer: ({ email, name }): Effect => ({ icon: "customer", name: own.customer(name), end: email }),
    Renewal: ({ day, of, service }): Effect => ({
      icon: "invoice",
      name: own.renewal(serviceTitle(words, texts, service), format.day(day)),
      end: format.money(of),
    }),
    Mails: ({ count }): Effect => ({ icon: "mail", name: own.mails, end: format.number(count) }),
    Suspension: ({ from, service, to }): Effect => ({
      icon: "suspend",
      name: own.suspension(serviceTitle(words, texts, service)),
      end: to === null ? own.never : format.day(to),
      ...(from === null ? {} : { before: format.day(from) }),
    }),
  });
  const all = [...Array.map(found, effectOf), ...more];
  return Array.isReadonlyArrayEmpty(all) ? null : Effects(h, words, all);
};
