/** Every mail that people wrote to the departments, also those that became no ticket. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { PatchAddress } from "#components/Searching";
import { Badge, Facts, Moment, type Mood, Pager } from "#components/Show";
import { nextOf } from "#components/Table";
import { Words } from "#components/Words";
import type { IncomingEntry, IncomingView, UnfiledMail } from "#domain/Incoming";
import { MailOutcome } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { opening, Panes } from "../../Panes.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Days, EntryLine, Message, NoEntries } from "./Log.ts";

class ListIncoming extends UiHttpApi.QueryService<ListIncoming>()("staff/ListIncomingMails", {
  ...queries,
  group: "mailLog",
  endpoint: "incoming",
}) {}
class GetIncoming extends UiHttpApi.QueryService<GetIncoming>()("staff/GetIncomingMail", {
  ...queries,
  group: "mailLog",
  endpoint: "getIncoming",
}) {}

const looks: Readonly<Record<MailOutcome, { readonly mood: Mood; readonly icon: string }>> = {
  opened: { mood: "good", icon: "confirmation_number" },
  answered: { mood: "good", icon: "reply" },
  held: { mood: "warn", icon: "hourglass_empty" },
  ignored: { mood: "quiet", icon: "block" },
  refused: { mood: "bad", icon: "error" },
};

/** Where staff change what kept a mail out. */
const placeOf = (reason: UnfiledMail | null) =>
  reason === "filtered"
    ? { tag: "MailFilters" as const, href: StaffRoute.MailFilters.href() }
    : reason === "no_department" || reason === "customers_only"
      ? { tag: "Departments" as const, href: StaffRoute.Departments.href() }
      : null;

/** Who sent a mail, as it says itself. */
const senderIn = ({ logs }: StaffTexts, { sender, senderName }: IncomingEntry): string =>
  sender === null ? logs.incoming.unknown : senderName === "" ? sender : `${senderName} <${sender}>`;

/** Some mails have none. */
const subjectIn = ({ logs }: StaffTexts, { subject }: IncomingEntry): string =>
  subject === "" ? logs.incoming.unknown : subject;

export const IncomingMails = Html.component({
  name: "IncomingMails",
  props: Schema.Struct({ route: StaffRoute.subset(["IncomingMails"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    mails: { query: ListIncoming, args: ({ props }) => ({ query: Struct.omit(props.route.search, ["open"]) }) },
    mail: {
      query: GetIncoming,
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
      const { incoming: own, mails: alike } = texts.logs;
      const { before, open, ...filter } = h.props.route.search;
      const list = { ...filter, ...(before === undefined ? {} : { before }) };

      const Entry = (mail: IncomingView) => {
        const { createdAt, filter: applied, message, outcome, reason, recipient, ticket } = mail;
        const place = placeOf(reason);
        return h.article.class("stack").children(
          h.h2(subjectIn(texts, mail)),
          Facts(h, [
            [own.from, senderIn(texts, mail)],
            [alike.to, recipient],
            [alike.date, Moment(h, words, createdAt)],
            [alike.state, Badge(h, looks[outcome].mood, own.outcomes[outcome])],
            [own.reason, reason === null ? null : own.reasons[reason]],
            [own.filter, applied],
            [own.ticket, ticket?.number ?? null],
          ]),
          h.div.class("row").children(
            ticket !== null &&
              visit.sees("Ticket") &&
              LinkButton(h, {
                label: own.toTicket,
                color: "tonal",
                href: StaffRoute.Ticket.href({ params: { id: ticket.id } }),
              }),
            place !== null &&
              visit.sees(place.tag) &&
              LinkButton(h, { label: texts.titles[place.tag], color: "tonal", href: place.href }),
          ),
          message !== "" && h.div.class("card written").children(message),
        );
      };

      return Page(h, {
        props: { title: texts.titles.IncomingMails },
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
                      label: alike.state,
                      name: "outcome",
                      value: filter.outcome,
                      options: Array.map(MailOutcome.literals, (value) => ({ value, label: own.outcomes[value] })),
                    }),
                  ),
                  Loaded(h, words, h.queries.mails, (mails) =>
                    h.div.class("stack").children(
                      Array.isReadonlyArrayNonEmpty(mails.entries)
                        ? Days(h, h.reads, mails.entries, (mail) =>
                            EntryLine(h, words, {
                              id: mail.id,
                              title: subjectIn(texts, mail),
                              about: [senderIn(texts, mail), own.outcomes[mail.outcome]],
                              createdAt: mail.createdAt,
                              icon: looks[mail.outcome].icon,
                              isBad: mail.outcome === "refused",
                              href: StaffRoute.IncomingMails.href({ search: { ...list, open: mail.id } }),
                              isOpen: mail.id === open,
                              isWide,
                            }),
                          )
                        : NoEntries(h, words, filter, "inbox"),
                      Pager(h, words, before, nextOf(mails), (more) =>
                        StaffRoute.IncomingMails.href({ search: { ...filter, ...more } }),
                      ),
                    ),
                  ),
                ),
              entry: open === undefined ? null : Loaded(h, words, h.queries.mail, Entry),
              back: { label: texts.logs.toList, href: StaffRoute.IncomingMails.href({ search: list }) },
              none: alike.none,
              icon: "inbox",
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListIncoming.layer, GetIncoming.layer, PatchAddress.layer]));
