/** What a domain has beside its name, and what it can still get, with what that costs until it is renewed. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { DomainId, InvoiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { OwnDomainView } from "#domain/OwnDomains";
import { DomainExtra, type ExtraStatus, isLiveDomain } from "#domain/Vocabulary";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { EndExtra, OrderExtra } from "./Deeds.ts";
import { ListExtraOffers } from "./Queries.ts";
import { isSwitched, rightsOf } from "./Rights.ts";

const Subject = Schema.Struct({ id: DomainId, extra: DomainExtra });

const OrderButton = Action.make("OrderButton", Subject, {
  command: OrderExtra,
  args: ({ extra, id }) => ({ params: { id }, payload: { extra } }),
});
const EndButton = Action.make("EndButton", Subject, {
  command: EndExtra,
  args: (params) => ({ params }),
});

const Message = UiSchema.TaggedEnum({ Ordered: { invoice: Schema.NullOr(InvoiceId) } });

const { Invoice: address } = Router.navigable(CustomerRoute);

/** One that the domain has, or one that it can get. */
interface Extra {
  readonly extra: DomainExtra;
  readonly yearly: Money;
  /** How it stands, and the day on which it ends if nobody renews it. */
  readonly has: { readonly status: ExtraStatus; readonly endsOn: CalendarDate | null } | null;
  /** What it costs until the domain is renewed. */
  readonly due: Money | null;
}

export const Extras = Html.component({
  name: "Extras",
  props: Schema.Struct({ domain: OwnDomainView }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    offers: {
      query: ListExtraOffers,
      args: ({ props: { domain }, reads: { visit } }) =>
        isLiveDomain(domain.status) && rightsOf(visit, domain).may("orders")
          ? { params: { id: domain.id } }
          : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Ordered: ($, { invoice }) =>
        invoice === null ? $.model : $.run(address.push({ params: { id: invoice } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { vocabulary } = words.messages;
      const { extras: own } = texts.domains;
      const { domain } = h.props;
      const { id, nextDue } = domain;
      const { may } = rightsOf(visit, domain);

      const offers = Option.getOrElse(AsyncResult.value(h.queries.offers), () => []);
      const all: ReadonlyArray<Extra> = [
        ...Array.map(domain.extras, ({ endsOn, extra, status, yearly }) => ({
          extra,
          yearly,
          has: { status, endsOn },
          due: null,
        })),
        ...Array.map(offers, ({ due, extra, yearly }) => ({ extra, yearly, has: null, due })),
      ];
      const extras = Array.filter(all, (each) => !isSwitched(each));
      if (Array.isReadonlyArrayEmpty(extras)) return h.section.attr("hidden", "");
      return Part(
        h,
        { title: own.title },
        Table(h, words, {
          rows: extras,
          key: ({ extra, has }) => `${extra} ${has === null ? "" : "own"}`,
          empty: { add: null },
          columns: [
            { name: own.extra, cell: ({ extra }) => vocabulary.domainExtra[extra] },
            {
              name: own.term,
              cell: ({ has }) =>
                has === null
                  ? format.span({ from: words.today, until: nextDue })
                  : has.endsOn === null
                    ? vocabulary.extraStatus[has.status]
                    : own.endsOn(format.day(has.endsOn)),
            },
            { name: own.dueNow, cell: ({ due }) => (due === null ? "–" : format.money(due)), isNumber: true },
            { name: own.yearly, cell: ({ yearly }) => format.money(yearly), isNumber: true },
            {
              name: null,
              cell: ({ due, extra, has }) =>
                due !== null
                  ? OrderButton(h, {
                      key: extra,
                      props: {
                        subject: { id, extra },
                        label: own.order,
                        look: "text",
                        doubt: {
                          question: own.question(vocabulary.domainExtra[extra]),
                          consequence: due.amount === 0 ? own.free : own.consequence(format.money(due)),
                        },
                      },
                      onEmit: { Done: ({ result }) => Message.Ordered({ invoice: result?.id ?? null }) },
                    })
                  : may("domains.change") &&
                    has !== null &&
                    has.endsOn === null &&
                    EndButton(h, {
                      key: extra,
                      props: {
                        subject: { id, extra },
                        label: own.end,
                        look: "text",
                        doubt: {
                          question: own.endQuestion(vocabulary.domainExtra[extra]),
                          consequence: own.endConsequence[extra],
                        },
                      },
                    }),
            },
          ],
        }),
      );
    },
  })
  .pipe(Component.provide([ListExtraOffers.layer, OrderExtra.layer, EndExtra.layer]));
