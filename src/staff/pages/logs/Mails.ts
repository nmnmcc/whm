/** Every mail that was sent, and those that could not be. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { MailState } from "#domain/Mail";

import { queries } from "../../Client.ts";
import { opening, Panes } from "../../Panes.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Days, EntryLine, Message, NoEntries } from "./Log.ts";
import { MailContent, mailLine } from "./MailParts.ts";

class ListMails extends UiHttpApi.QueryService<ListMails>()("staff/ListMails", {
  ...queries,
  group: "mailLog",
  endpoint: "list",
}) {}
class GetMail extends UiHttpApi.QueryService<GetMail>()("staff/GetMail", {
  ...queries,
  group: "mailLog",
  endpoint: "get",
}) {}

export const Mails = Html.component({
  name: "Mails",
  props: Schema.Struct({ route: StaffRoute.subset(["Mails"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    mails: { query: ListMails, args: ({ props }) => ({ query: Struct.omit(props.route.search, ["open"]) }) },
    mail: {
      query: GetMail,
      args: ({ props: { route } }) =>
        route.search.open === undefined ? undefined : { params: { id: route.search.open } },
    },
  },
})
  .make({
    init: () => null,
    update: { Opened: ($, { id }) => $.run(opening(id)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { mails: own } = texts.logs;
      const { before, open, ...filter } = h.props.route.search;
      const list = { ...filter, ...(before === undefined ? {} : { before }) };
      return Page(h, {
        props: { title: texts.titles.Mails },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: own.intro }),
            Panes(h, {
              list: (isWide) =>
                h.div.class("stack").children(
                  Filter(
                    h,
                    FilterText({ label: own.search, name: "search", value: filter.search }),
                    FilterChoice({
                      label: own.state,
                      name: "state",
                      value: filter.state,
                      options: Array.map(MailState.literals, (value) => ({ value, label: own.states[value] })),
                    }),
                  ),
                  Loaded(h, words, h.queries.mails, (mails) =>
                    h.div.class("stack").children(
                      Array.isReadonlyArrayNonEmpty(mails.entries)
                        ? Days(h, h.reads, mails.entries, (mail) =>
                            EntryLine(h, words, {
                              ...mailLine(texts, mail),
                              href: StaffRoute.Mails.href({ search: { ...list, open: mail.id } }),
                              isOpen: mail.id === open,
                              isWide,
                            }),
                          )
                        : NoEntries(h, words, filter, "mail"),
                      Pager(h, words, before, nextOf(mails), (more) =>
                        StaffRoute.Mails.href({ search: { ...filter, ...more } }),
                      ),
                    ),
                  ),
                ),
              entry:
                open === undefined
                  ? null
                  : Loaded(h, words, h.queries.mail, (mail) =>
                      h.article
                        .class("stack")
                        .children(
                          h.h2(mail.subject),
                          MailContent(
                            h,
                            h.reads,
                            mail,
                            mail.customerId !== null && visit.sees("Customer")
                              ? StaffRoute.Customer.href({ params: { id: mail.customerId } })
                              : undefined,
                          ),
                        ),
                    ),
              back: { label: texts.logs.toList, href: StaffRoute.Mails.href({ search: list }) },
              none: own.none,
              icon: "mail",
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListMails.layer, GetMail.layer, PatchAddress.layer]));
