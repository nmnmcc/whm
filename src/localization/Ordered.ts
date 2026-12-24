/** What is ordered, in the words of its reader. */
import { Array } from "effect";

import { OrderContent, type OrderEntry, type PlanInOrder } from "#domain/Orders";

import { counted } from "./Counted.ts";
import type { Messages } from "./Messages.ts";
import { firstOf } from "./Purchases.ts";
import type { Words } from "./Words.ts";

type Wording = Pick<Words<Pick<Messages, "document" | "invoice" | "vocabulary">>, "format" | "messages" | "translate">;

/** What becomes of a running service: what it was and what it is then, as far as that differs. */
export const changeName = (
  words: Wording,
  { from, to }: { readonly from: PlanInOrder; readonly to: PlanInOrder },
): string => {
  const { invoice, vocabulary } = words.messages;
  const isAsMany = from.quantity === to.quantity;
  const nameOf = ({ cycle, product, quantity }: PlanInOrder) => {
    const all = counted(words, words.translate(product), isAsMany ? 1 : quantity);
    return from.cycle === to.cycle ? all : `${all}, ${vocabulary.cycle[cycle]}`;
  };
  const [before, after] = [nameOf(from), nameOf(to)];
  return before === after ? invoice.changedOptions(before) : invoice.change(before, after);
};

/** What something in an order is, without what it is for. */
export const contentName = (words: Wording, content: OrderContent): string => {
  const { format, messages } = words;
  const { invoice, vocabulary } = messages;
  return OrderContent.match(content, {
    Service: ({ product, quantity }) => counted(words, words.translate(product), quantity),
    Domain: ({ kind, years }) => invoice.during(vocabulary.domainKind[kind], format.months(years * 12)),
    Change: (change) => changeName(words, change),
    ServiceRenewal: ({ product }) => invoice.serviceGoesOn(words.translate(product)),
    DomainRenewal: () => invoice.domainGoesOn,
  });
};

/** The first of what is in an order, and how much more there is. */
export const contentsName = (words: Wording, { count, first }: OrderEntry["contents"]): string =>
  firstOf(
    words,
    Array.map(first, (content) => contentName(words, content)),
    count,
  );
