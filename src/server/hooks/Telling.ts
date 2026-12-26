/** What happened, in the words of people. Channels and mails show it, each in its own way. */
import { Array, Effect, Predicate, String } from "effect";

import type { Event } from "#domain/Hooks";
import type { Language } from "#domain/Language";
import type { NamedModules } from "#domain/Modules";
import { companyCountry } from "#domain/Settings";
import { activityText } from "#localization/ActivityText";

import * as Modules from "../Modules.ts";
import { Office } from "../Operation.ts";
import { type Wording, wordingFor } from "../Wording.ts";

export interface Telling {
  /** Who did what. */
  readonly title: string;
  readonly facts: ReadonlyArray<{ readonly name: string; readonly value: string }>;
  readonly link: { readonly label: string; readonly href: string } | null;
}

/** What happened, with the modules of plugins by the names that they have. */
export const tellingOf = (event: Event, { format, messages, translate }: Wording, modules: NamedModules): Telling => {
  const { activity, by, customer, domain, invoice, order, quote, service, ticket } = event;
  const { event: own, vocabulary } = messages;
  const { department, assignee } = ticket ?? {};
  const statuses = [
    ticket?.statusName,
    order && vocabulary.orderStatus[order.status],
    invoice && vocabulary.invoiceStatus[invoice.status],
    service && vocabulary.serviceStatus[service.status],
    domain && vocabulary.domainStatus[domain.status],
  ];
  const items = service ? [service.name] : Array.map(order?.products ?? [], ({ name }) => name);
  const host = service?.domain ?? domain?.name;
  const total = invoice?.total ?? order?.total;
  const facts = [
    [own.customer, customer && Array.join(Array.filter([customer.name, customer.company], String.isNonEmpty), ", ")],
    [own.subject, ticket?.subject ?? quote?.subject],
    [own.department, department?.name],
    [own.assignee, assignee],
    [own.product, format.list(items)],
    [own.domain, host && format.host(host)],
    [own.total, total && format.money(total)],
    [own.status, Array.join(Array.filter(statuses, Predicate.isNotUndefined), ", ")],
  ] as const;
  return {
    title: `${by.name ?? vocabulary.actorKind[by.kind]}: ${activityText({ format, messages, naming: { modules, translate } }, activity)}`,
    facts: Array.flatMap(facts, ([name, value]) => (value ? [{ name, value }] : [])),
    link: event.link === null ? null : { label: own.open, href: event.link },
  };
};

/** The same in a language, for people whose place and time are those of the company. */
export const tellingIn = Effect.fnUntraced(function* (event: Event, language: Language) {
  const { settings } = yield* Office;
  const wording = wordingFor({ language, region: companyCountry(settings), timeZone: null }, settings);
  return tellingOf(event, wording, yield* Modules.named);
});

/** Line by line, as a mail has it. */
export const linesOf = ({ facts }: Telling): string =>
  Array.join(
    Array.map(facts, ({ name, value }) => `${name}: ${value}`),
    "\n",
  );
