/** Closes the account: what has to be over before, and once nothing is left, what follows from it. */
import { Array, Schema, String } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Effects } from "#components/Effects";
import { Leave } from "#components/Leave";
import { type Line, Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Finish } from "#components/Submission";
import { type Wording, Words } from "#components/Words";
import { type ClosingView, obstacleOf } from "#domain/Closing";
import { Email } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetClosing extends UiHttpApi.QueryService<GetClosing>()("customer/GetClosing", {
  ...queries,
  group: "ownership",
  endpoint: "closing",
}) {}
class CloseOwn extends UiHttpApi.CommandService<CloseOwn>()("customer/CloseOwn", {
  ...commands,
  group: "ownership",
  endpoint: "close",
}) {}

const CloseButton = Action.make("CloseAccountButton", Schema.Null, { command: CloseOwn, args: () => ({}) });

const Message = UiSchema.TaggedEnum({ Closed: {} });

/** What is in the way, each with the page on which it can be brought to its end. */
const obstacles = (
  { format, messages, translate }: Wording,
  { account }: CustomerTexts,
  { credit, domains, hasDispute, hasPayout, invoices, orders, services }: ClosingView,
): ReadonlyArray<Line<never>> => {
  const { closing: own, profile } = account;
  const { document, vocabulary } = messages;
  const ends = (day: ClosingView["domains"][number]["endsOn"]) =>
    day === null ? own.endless : own.ends(format.day(day));
  const creditPage = CustomerRoute.Credit.href();
  return [
    ...Array.map(services, ({ domain, endsOn, id, product }) => ({
      key: id,
      name: translate(product),
      icon: "server" as const,
      about: Array.join(
        Array.filter([domain === null ? "" : format.host(domain), ends(endsOn)], String.isNonEmpty),
        " · ",
      ),
      href: CustomerRoute.Service.href({ params: { id } }),
    })),
    ...Array.map(domains, ({ endsOn, id, name }) => ({
      key: id,
      name: format.host(name),
      icon: "globe" as const,
      about: ends(endsOn),
      href: CustomerRoute.Domain.href({ params: { name } }),
    })),
    ...Array.map(orders, ({ id, number }) => ({
      key: id,
      name: own.order(number),
      icon: "order" as const,
      href: CustomerRoute.Order.href({ params: { id } }),
    })),
    ...Array.map(invoices, ({ balance, id, number }) => ({
      key: id,
      icon: "invoice" as const,
      about: format.money(balance),
      // The customer sees no draft yet.
      ...(number === null
        ? { name: own.draft }
        : {
            name: document.numbered(vocabulary.documentKind.invoice, number),
            href: CustomerRoute.Invoice.href({ params: { id } }),
          }),
    })),
    ...(credit.amount > 0
      ? [
          {
            key: "credit",
            name: profile.credit,
            icon: "payment" as const,
            about: format.money(credit),
            href: creditPage,
          },
        ]
      : []),
    ...(hasPayout ? [{ key: "payout", name: own.payout, icon: "schedule" as const, href: creditPage }] : []),
    ...(hasDispute ? [{ key: "dispute", name: own.dispute, icon: "warning" as const }] : []),
  ];
};

export const CloseAccount = Html.component({
  name: "CloseAccount",
  props: Schema.Struct({
    /** Where the mail about it goes. */
    email: Email,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { closing: { query: GetClosing, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Closed: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { closing: own, owner } = texts.account;
      return Loaded(h, words, h.queries.closing, (closing) =>
        obstacleOf(closing) === null
          ? h.div.class("stack").children(
              Effects(h, words, [
                {
                  icon: "logout",
                  name: own.people,
                  before: words.format.number(closing.members),
                  end: words.format.number(0),
                },
                { icon: "mail", name: owner.mails, end: h.props.email },
              ]),
              h.p(own.reopening),
              Finish(
                h,
                words,
                CustomerRoute.Account.href(),
                CloseButton(h, {
                  props: { subject: null, label: own.title, look: "bad", success: own.done },
                  onEmit: { Done: () => Message.Closed() },
                }),
              ),
            )
          : h.div.class("stack").children(h.p(own.open), Lines(h, own.open, obstacles(words, texts, closing))),
      );
    },
  })
  .pipe(Component.provide([GetClosing.layer, CloseOwn.layer]));
