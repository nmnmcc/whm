/** Which staff were in the account in the place of its customer: when, how long, why, and what they changed. */
import { Array, DateTime, Duration, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { ErrandId } from "#domain/Ids";
import { activityText } from "#localization/ActivityText";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetErrands extends UiHttpApi.QueryService<GetErrands>()("customer/GetErrands", {
  ...queries,
  group: "account",
  endpoint: "errands",
}) {}

export const StaffAccess = Html.component({
  name: "StaffAccess",
  props: Schema.Struct({ before: Schema.optionalKey(ErrandId) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { errands: { query: GetErrands, args: ({ props }) => ({ query: props }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { staff: own } = texts.account.members;
      const { before } = h.props;
      return Loaded(h, words, h.queries.errands, (found) =>
        // Where nobody ever was, there is nothing to tell.
        before === undefined && Array.isReadonlyArrayEmpty(found.entries)
          ? h.span.attr("hidden", "")
          : Part(
              h,
              { title: own.title },
              Table(h, words, {
                rows: found.entries,
                key: ({ id }) => id,
                empty: { add: null },
                columns: [
                  { name: own.at, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                  { name: own.who, cell: ({ staff }) => staff },
                  {
                    name: own.time,
                    // They were there for a moment at least.
                    cell: ({ createdAt, seenAt }) =>
                      format.minutes(Math.max(Math.ceil(Duration.toMinutes(DateTime.distance(createdAt, seenAt))), 1)),
                  },
                  {
                    name: own.reason,
                    cell: ({ reason, ticket }) =>
                      ticket === null
                        ? reason === ""
                          ? "–"
                          : reason
                        : h.a.attr("href", CustomerRoute.Ticket.href({ params: { number: ticket } })).children(reason),
                  },
                  {
                    name: own.changes,
                    cell: ({ changes, mayChange, others }) =>
                      Array.isReadonlyArrayEmpty(changes) && others === 0
                        ? mayChange
                          ? "–"
                          : own.readOnly
                        : h.ul.children(
                            ...Array.map(changes, ({ activity, id }) =>
                              h.li.key(id).children(activityText(words, activity)),
                            ),
                            others > 0 &&
                              h.li
                                .key("others")
                                .class("faint")
                                .children(own.others(format.count(others))),
                          ),
                  },
                ],
              }),
              Pager(h, words, before, nextOf(found), (search) => CustomerRoute.Members.href({ search })),
            ),
      );
    },
  })
  .pipe(Component.provide(GetErrands.layer));
