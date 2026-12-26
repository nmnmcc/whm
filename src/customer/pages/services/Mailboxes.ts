/** The mail of a website: its mailboxes, what it forwards, and what programs for mail have to be told. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Breaking, Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { OwnServiceView } from "#domain/Services";
import type { SiteMailView } from "#domain/SiteMail";

import { ServicePartSearch } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { byAddress, type Forwarded, States, Targets } from "../domains/Awaited.ts";
import { hrefOf } from "./Address.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { MailboxForm, SiteForwardForm, UnmatchedForm } from "./MailForms.ts";
import { OnPhone } from "./OnPhone.ts";
import { OpenPanel } from "./OpenPanel.ts";
import { GetMail } from "./Queries.ts";
import { rightsOf } from "./Rights.ts";
import { sizeOf, usedOf } from "./Used.ts";

/** Where programs find their mail: the ports on which every connection is encrypted from its beginning. */
const ports = { IMAP: 993, POP3: 995, SMTP: 465 } as const;

const kinds = ["mailbox", "forward"] as const;

interface Row {
  readonly kind: (typeof kinds)[number];
  readonly address: string;
  /** What the address of the page calls it, which is the name alone where the domain is always the same. */
  readonly named: string;
  /** Where its mail goes, or will go. */
  readonly forwarded: Forwarded | null;
  readonly mailbox: SiteMailView["mailboxes"][number] | null;
}

/** The mailboxes, then what is forwarded, with all targets of an address in one row. */
const rowsOf = ({ awaited, forwards, mailboxes }: SiteMailView, host: string): ReadonlyArray<Row> => [
  ...Array.map(mailboxes, (mailbox): Row => ({
    kind: "mailbox",
    address: mailbox.address,
    named: mailbox.address,
    forwarded: null,
    mailbox,
  })),
  ...Array.map(byAddress(forwards, awaited), (forwarded): Row => ({
    kind: "forward",
    address: `${forwarded.mailbox}@${host}`,
    named: forwarded.mailbox,
    forwarded,
    mailbox: null,
  })),
];

export const Mailboxes = Html.component({
  name: "Mailboxes",
  props: Schema.Struct({ service: OwnServiceView, search: ServicePartSearch }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { mail: { query: GetMail, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { mail: own, panel, parts, title } = texts.services;
      const { search, service } = h.props;
      const { id, server, space } = service;
      const rights = rightsOf(visit, service);
      const hasWebmail = Array.contains(rights.shortcuts, "webmail");
      const name = titleOf(words, service);
      const mail = Option.getOrNull(AsyncResult.value(h.queries.mail));
      const rows = mail === null ? [] : rowsOf(mail, name);
      const mailboxes = Array.map(mail?.mailboxes ?? [], Struct.get("address"));
      const countOf = (kind: Row["kind"]) => Array.countBy(rows, (row) => row.kind === kind);
      const { address, form, show } = search;
      const listed = Array.filter(rows, ({ kind }) => show === undefined || kind === show);

      const edited =
        address === undefined
          ? null
          : Option.getOrNull(Array.findFirst(rows, (row) => row.kind === form && row.named === address));
      const isNew = address === undefined && (form === "mailbox" || form === "forward");
      const replaced = Array.map(edited?.forwarded?.targets ?? [], ({ mailbox, target }) => ({ mailbox, target }));

      const shown = (kind: Row["kind"] | undefined) => ({
        label: kind === undefined ? common.all : own.several[kind],
        count: format.number(kind === undefined ? rows.length : countOf(kind)),
        href: hrefOf(service, "mail", kind === undefined ? {} : { show: kind }),
        isCurrent: show === kind,
      });

      return Page(h, {
        props: { title: parts.mail, headTitle: title(parts.mail, name), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                LinkButton(h, {
                  label: common.new,
                  icon: "add",
                  href: hrefOf(service, "mail", { form: "mailbox" }),
                  look: "main",
                }),
                hasWebmail &&
                  OpenPanel(h, {
                    props: { entrance: { id }, to: "webmail", label: panel.shortcut.webmail, look: "side" },
                  }),
              ],
            }),
            service.isWebsite && Tabs(h, words, texts, rights, service, "mail"),
            mail !== null &&
              Figures(h, [
                [own.several.mailbox, format.number(countOf("mailbox"))],
                [own.several.forward, format.number(countOf("forward"))],
                [own.used, sizeOf(words, Number.sumAll(Array.map(mail.mailboxes, Struct.get("usedMegabytes"))))],
                [
                  own.free,
                  space === null || space.limitMegabytes === null
                    ? null
                    : sizeOf(words, Math.max(space.limitMegabytes - space.usedMegabytes, 0)),
                ],
              ]),
            h.div
              .class("stack")
              .attr("aria-live", "polite")
              .children(
                AsyncResult.isFailure(h.queries.mail)
                  ? h.p.class("faint").children(own.unknown)
                  : Loaded(h, words, h.queries.mail, () =>
                      h.div.class("stack").children(
                        Views(h, own.kind, [shown(undefined), ...Array.map(kinds, shown)]),
                        Table(h, words, {
                          rows: listed,
                          key: (row) => `${row.kind} ${row.named}`,
                          empty: { text: own.none, add: null },
                          columns: [
                            { name: own.address, cell: (row) => Breaking(h, row.address) },
                            { name: own.kind, cell: ({ kind }) => own.kinds[kind] },
                            {
                              name: own.target,
                              cell: ({ forwarded }) => forwarded !== null && Targets(h, forwarded),
                            },
                            {
                              name: common.payMethods.state,
                              cell: ({ forwarded }) => forwarded !== null && States(h, words, forwarded),
                            },
                            {
                              name: own.used,
                              cell: ({ mailbox }) =>
                                mailbox !== null &&
                                h.div.children(
                                  usedOf(words, texts, mailbox.usedMegabytes, mailbox.quotaMegabytes),
                                  mailbox.suspended && h.div.children(Status(h, "warn", own.suspended)),
                                ),
                            },
                            {
                              name: null,
                              cell: (row) =>
                                h.a
                                  .attrs({
                                    href: hrefOf(service, "mail", { form: row.kind, address: row.named }),
                                    "aria-label": common.about(common.edit, row.address),
                                  })
                                  .children(common.edit),
                            },
                          ],
                        }),
                      ),
                    ),
              ),
            Beside(
              h,
              [
                server !== null &&
                  Array.isReadonlyArrayNonEmpty(mailboxes) &&
                  OnPhone(h, { props: { id, hostname: server.hostname, mailboxes } }),
              ],
              server !== null &&
                Part(
                  h,
                  { title: own.programs },
                  Facts(h, [
                    ...Array.map(Struct.keys(ports), (protocol) => {
                      const at = `${server.hostname}:${ports[protocol]}`;
                      return [
                        `${protocol} (SSL)`,
                        Copyable(h, { key: protocol, props: { text: at, isName: true } }),
                      ] as const;
                    }),
                    [own.username, own.ownAddress],
                  ]),
                ),
              mail !== null &&
                Part(
                  h,
                  { title: own.unmatched.title },
                  UnmatchedForm(h, { props: { id, unmatched: mail.unmatched, mailboxes } }),
                ),
            ),
            Front(h, {
              props: { title: isNew ? own.create : (edited?.address ?? null), name: "form" },
              slots: {
                form: h.div.class("stack").children(
                  isNew &&
                    Views(
                      h,
                      own.kind,
                      Array.map(kinds, (kind) => ({
                        label: own.kinds[kind],
                        href: hrefOf(service, "mail", { form: kind }),
                        isCurrent: form === kind,
                      })),
                    ),
                  form === "mailbox" &&
                    (isNew || edited !== null) &&
                    MailboxForm(h, { props: { service, mailbox: edited?.mailbox ?? null } }),
                  form === "forward" &&
                    (isNew || edited !== null) &&
                    SiteForwardForm(h, { props: { service, replaced, familiar: mail?.familiar ?? null } }),
                ),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(GetMail.layer));
