/** What happened, in the words of people. Channels and mails show it, each in its own way. */
import { Array, Predicate, String } from "effect";

import type { Event } from "#domain/Hooks";
import type { NamedModules } from "#domain/Modules";
import { activityText } from "#localization/ActivityText";

import type { Wording } from "../Wording.ts";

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

/** Line by line, as a mail has it. */
export const linesOf = ({ facts }: Telling): string =>
  Array.join(
    Array.map(facts, ({ name, value }) => `${name}: ${value}`),
    "\n",
  );
