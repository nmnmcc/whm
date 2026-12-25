/** The mails that went to the people of the account, of which one is open beside the others. */
import { Array, Option, pipe, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { DownloadButton } from "#components/Button";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { LineItem } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { opening, opensBeside, Panes } from "#components/Panes";
import { Figures, Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Day, Empty, Moment, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import { EmailLogId } from "#domain/Ids";
import type { MailEntry, MailView } from "#domain/Mail";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hintOf, MatterBadge, wayTo } from "./MailMatter.ts";
import { MailViews, SumUpMails } from "./MailViews.ts";

const group = "ownMails";

class ListMails extends UiHttpApi.QueryService<ListMails>()("customer/ListMails", {
  ...queries,
  group,
  endpoint: "list",
}) {}
class ReadMail extends UiHttpApi.QueryService<ReadMail>()("customer/ReadMail", {
  ...queries,
  group,
  endpoint: "get",
}) {}
class RepeatMail extends UiHttpApi.CommandService<RepeatMail>()("customer/RepeatMail", {
  ...commands,
  group,
  endpoint: "repeat",
}) {}

const RepeatButton = Action.make("RepeatMailButton", EmailLogId, {
  command: RepeatMail,
  args: (id) => ({ params: { id } }),
});

/** The addresses of these very pages in a mail are links again. Others may come from anybody, and stay text. */
const Written = <M>(h: Html.H<M>, url: string, { body, language }: MailView) =>
  h.div
    .class("written")
    .attr("lang", language)
    .children(
      ...Array.map(String.split(/(https?:\/\/\S+)/u)(body), (part, index) =>
        String.startsWith(url)(part)
          ? h.a.key(`${index}`).attr("href", part).children(part)
          : h.span.key(`${index}`).children(part),
      ),
    );

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String } });

export const Mails = Html.component({
  name: "Mails",
  props: Schema.Struct({ route: CustomerRoute.subset(["Mails"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    summary: { query: SumUpMails, args: () => ({}) },
    mails: { query: ListMails, args: ({ props }) => ({ query: Struct.omit(props.route.search, ["open"]) }) },
    mail: {
      query: ReadMail,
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
      const { common, vocabulary } = words.messages;
      const { mails: own } = texts.account;
      const { open, ...list } = h.props.route.search;
      const { before, ...filter } = list;
      const { kind, ...sought } = filter;
      const title = texts.titles.Mails;
      const choices = Option.getOrElse(AsyncResult.value(h.queries.summary), () => ({ years: [], recipients: [] }));

      const line = ({ about, createdAt, id, kind: of, recipients, subject }: MailEntry, isWide: boolean) =>
        LineItem(h, {
          key: id,
          name: subject,
          about: pipe(
            // One about how somebody signs in is about their address.
            [
              vocabulary.mailKind[of],
              ...(about !== null ? [hintOf(words, about)] : of === "signIn" ? Array.take(recipients, 1) : []),
            ],
            Array.join(" · "),
          ),
          href: CustomerRoute.Mails.href({ search: { ...list, open: id } }),
          isCurrent: id === open,
          link: isWide ? opensBeside(h.a, () => Message.Opened({ id })) : h.a,
          end: Day(h, words, words.format.dayOf(createdAt)),
        });

      const entry = (mail: MailView) => {
        const { about, createdAt, id, isRepeatable, recipients, subject } = mail;
        const way = about === null ? null : wayTo(h.reads, about);
        return h.article.class("stack stack-l").children(
          Head(h, {
            title: h.h2(subject),
            actions: [
              about?._tag === "Invoice" &&
                DownloadButton(h, visit.site, {
                  label: texts.billing.invoice.pdf,
                  path: addresses.documents.invoice({ params: { id: about.id } }),
                }),
              isRepeatable && RepeatButton(h, { props: { subject: id, label: own.repeat, success: own.repeated } }),
            ],
          }),
          Figures(h, [
            [own.sent, Moment(h, words, createdAt)],
            [
              own.recipients,
              h.div.children(...Array.map(recipients, (recipient) => h.div.key(recipient).children(recipient))),
            ],
            [own.about, way === null ? null : h.a.attr("href", way.href).children(way.label)],
            [own.state, about === null ? null : MatterBadge(h, words, about)],
          ]),
          h.div.class("paper").children(Written(h, visit.site.url, mail)),
        );
      };

      return Page(h, {
        props: { title, isPrivate: true },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, { title: page.title(h.h1) }),
            MailViews(h, h.reads, h.queries.summary, kind ?? "all", sought),
            Filter(
              h,
              FilterText({ label: own.search, name: "search", value: sought.search }),
              FilterChoice({
                label: common.payMethods.year,
                name: "year",
                value: sought.year,
                options: Array.map(choices.years, (value) => ({ value, label: value })),
              }),
              FilterChoice({
                label: own.recipient,
                name: "recipient",
                value: sought.recipient,
                options: Array.map(choices.recipients, (value) => ({ value, label: value })),
              }),
            ),
            Panes(h, {
              isEarly: true,
              isOffered: false,
              list: (isWide) =>
                Loaded(h, words, h.queries.mails, (mails) =>
                  h.div.class("stack").children(
                    Array.isReadonlyArrayNonEmpty(mails.entries)
                      ? h.ul
                          .class("lines")
                          .attr("aria-label", title)
                          .children(...Array.map(mails.entries, (mail) => line(mail, isWide)))
                      : Empty(h, {
                          text: Struct.keys(filter).length > 0 ? common.notFound : common.nothing,
                        }),
                    Pager(h, words, before, nextOf(mails), (more) =>
                      CustomerRoute.Mails.href({ search: { ...filter, ...more } }),
                    ),
                  ),
                ),
              entry: open === undefined ? null : Loaded(h, words, h.queries.mail, entry),
              back: { label: own.back, href: CustomerRoute.Mails.href({ search: list }) },
              none: own.none,
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([SumUpMails.layer, ListMails.layer, ReadMail.layer, RepeatMail.layer, PatchAddress.layer]));
