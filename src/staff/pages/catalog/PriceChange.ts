/** One change of prices: when what happens with it, who pays what from when on, and who was told. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Day, Facts, Pager, Status } from "#components/Show";
import { nextOf } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { PriceChangeId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ReceiptBadge } from "../customers/Progress.ts";
import {
  changeOf,
  ItemTable,
  PriceChangeBadge,
  pricesOf,
  renewalsOf,
  StepTable,
  storeFrom,
  subjectOf,
} from "./Repricing.ts";

const group = "priceChanges";

class GetPriceChange extends UiHttpApi.QueryService<GetPriceChange>()("staff/GetPriceChange", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class ListRepriced extends UiHttpApi.QueryService<ListRepriced>()("staff/ListRepriced", {
  ...queries,
  group,
  endpoint: "items",
}) {}
class WithdrawChange extends UiHttpApi.CommandService<WithdrawChange>()("staff/WithdrawPriceChange", {
  ...commands,
  group,
  endpoint: "withdraw",
}) {}

const WithdrawButton = Action.make("WithdrawPriceChange", PriceChangeId, {
  command: WithdrawChange,
  args: (id) => ({ params: { id } }),
  needs: "services.change",
});

export const PriceChange = Html.component({
  name: "PriceChange",
  props: Schema.Struct({ route: StaffRoute.subset(["PriceChange"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    change: { query: GetPriceChange, args: ({ props: { route } }) => ({ params: route.params }) },
    items: { query: ListRepriced, args: ({ props: { route } }) => ({ params: route.params, query: route.search }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { campaigns, sales, titles } = texts;
      const { priceChange: own } = sales;
      const { format } = words;
      const { params, search } = h.props.route;
      const at = (next: typeof search) => StaffRoute.PriceChange.href({ params, search: next });

      return LoadedPage(h, words, h.queries.change, (change) => {
        const { begins, count, customers, id, mails, monthly, notice, state, states } = change;
        const isOfDomains = change.change._tag === "Held" && change.change.of._tag === "Domains";
        const { next, now } = pricesOf(words, change);
        /** Nothing comes any more of what was withdrawn. */
        const isOff = state === "withdrawn";
        const isAhead = state === "planned" || state === "running";
        const told = mails.sent + mails.returned + mails.failed;
        const dayOf = (moment: typeof change.withdrawnAt) => (moment === null ? null : format.dayOf(moment));
        const only = Struct.omit(search, ["before"]);

        const views = [
          {
            label: words.messages.common.all,
            count: format.number(count),
            isCurrent: Struct.keys(only).length === 0,
            href: at({}),
          },
          ...Array.map(["applied", "dropped"] as const, (each) => ({
            label: own.items[each],
            count: format.number(states[each]),
            isCurrent: search.state === each,
            href: at({ state: each }),
          })),
          ...(notice === null
            ? []
            : Array.map(["sent", "returned", "failed"] as const, (each) => ({
                label: campaigns.receipts[each],
                count: format.number(mails[each]),
                isCurrent: search.mail === each,
                href: at({ mail: each }),
              }))),
        ] as const;

        return Page(h, {
          props: { title: subjectOf(words, texts, change) },
          view: (page) =>
            h.article.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: PriceChangeBadge(h, texts, state),
                about: now === null ? next : `${now} → ${next}`,
                actions: [
                  !isOff &&
                    visit.sees("NewAnnouncement") &&
                    LinkButton(h, {
                      label: titles.NewAnnouncement,
                      href: StaffRoute.NewAnnouncement.href({ search: { priceChange: id } }),
                    }),
                  state === "planned" &&
                    WithdrawButton(h, {
                      props: {
                        subject: id,
                        label: own.withdraw,
                        doubt: { question: own.withdrawing, consequence: own.kept },
                      },
                    }),
                ],
              }),
              Figures(h, [
                [own.day, Day(h, words, change.day)],
                [isOfDomains ? titles.Domains : titles.Services, format.number(count)],
                [titles.Customers, format.number(customers)],
                [own.difference, changeOf(words, monthly)],
                [own.told, told === 0 ? null : `${format.number(mails.sent)} / ${format.number(customers)}`],
                [own.admin, change.admin],
              ]),
              Timeline(h, words, isAhead ? own.state[state] : null, [
                [own.steps.made, format.dayOf(change.createdAt)],
                [own.steps.told, dayOf(change.noticedAt) ?? (isOff ? null : (notice?.on ?? null))],
                [own.steps.listed, dayOf(change.listedAt) ?? (isOff ? null : storeFrom(change))],
                ...(isOff ? [] : renewalsOf(texts, begins)),
                [own.steps.withdrawn, dayOf(change.withdrawnAt)],
              ]),
              count > 0 &&
                h.section.class("stack").children(
                  Views(h, own.affected, views),
                  Loaded(h, words, h.queries.items, (items) =>
                    h.div.class("stack").children(
                      ItemTable(h, words, texts, visit, items.entries, {
                        name: sales.state,
                        cell: ({ mail, state: each }) =>
                          h.div
                            .class("row")
                            .children(
                              Status(
                                h,
                                each === "applied" ? "good" : each === "planned" ? "info" : "quiet",
                                own.items[each],
                              ),
                              mail !== null && ReceiptBadge(h, texts, mail),
                            ),
                      }),
                      Pager(h, words, search.before, nextOf(items), (more) => at({ ...only, ...more })),
                    ),
                  ),
                ),
              count > 0 &&
                h.div.class("columns columns-l").children(
                  Part(h, { title: own.affected }, StepTable(h, words, texts, change, isOfDomains)),
                  Part(
                    h,
                    { title: own.monthly },
                    Facts(h, [
                      [own.now, format.money(monthly.now)],
                      [own.difference, changeOf(words, monthly)],
                      [own.next, h.strong(format.money(monthly.next))],
                    ]),
                  ),
                ),
              notice !== null &&
                words.translate(notice.reason) !== "" &&
                Part(h, { title: own.reason }, h.p.class("written").children(words.translate(notice.reason))),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetPriceChange.layer, ListRepriced.layer, WithdrawChange.layer]));
