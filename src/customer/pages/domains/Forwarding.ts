/** Where the names and the mail of a domain go on to, and what becomes of one address. */
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Input } from "#components/Control";
import { OwnServers } from "#components/domain/OwnServers";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Breaking, Facts } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { OwnDomainView } from "#domain/OwnDomains";
import { HostName } from "#domain/Text";
import { Forward, recordKey, type RecordKind, ZoneRecord } from "#domain/Zone";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { hrefOf } from "./Address.ts";
import { byAddress, States, Targets } from "./Awaited.ts";
import { ForwardForm } from "./ForwardForm.ts";
import { Tabs } from "./Frame.ts";
import { GetForwards, GetRecords } from "./Queries.ts";
import { RecordForm } from "./RecordForm.ts";
import { rightsOf } from "./Rights.ts";

/** What only leads a name on to an address on the web. */
const WebForward = Schema.Union([ZoneRecord.cases.Redirect, ZoneRecord.cases.Frame]);
type WebForward = typeof WebForward.Type;
const isWebForward = Schema.is(WebForward);

const below = (host: string, domain: string) => (host === "@" ? domain : `${host}.${domain}`);
/** How browsers are sent on: for good, for now, or not at all, as they show the other page within this one. */
const wayOf = (record: WebForward, frame: string) =>
  record._tag === "Frame" ? frame : record.isPermanent ? "301" : "302";

const Tried = UiSchema.TaggedEnum({ Typed: { text: Schema.String } });

/** Says which of the forwards an address meets, and where it goes. */
const Trial = Html.component({
  name: "ForwardTrial",
  props: Schema.Struct({ name: HostName, web: Schema.Array(WebForward), mail: Schema.Array(Forward) }),
  model: Schema.Struct({ text: Schema.String }),
  message: Tried,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => ({ text: "" }),
  update: { Typed: (_, { text }) => ({ text }) },
  view: (h, { text }) => {
    const { texts, words } = h.reads;
    const { forwarding: own } = texts.domains;
    const { mail, name, web } = h.props;
    const typed = String.toLowerCase(String.trim(text));
    const [mailbox, domain] = String.split(typed, "@");
    const isMail = String.includes("@")(typed);
    const exact = Array.filter(mail, (each) => each.mailbox === mailbox);
    const met =
      domain === name
        ? Array.isReadonlyArrayNonEmpty(exact)
          ? exact
          : Array.filter(mail, (each) => each.mailbox === "*")
        : [];
    const host = String.replace(/^https?:\/\//, "")(typed);
    const [asked] = String.split(host, "/");
    const page = Option.orElse(
      Array.findFirst(web, (each) => below(each.host, name) === asked),
      () => Array.findFirst(web, (each) => each.host === "*" && String.endsWith(`.${name}`)(asked)),
    );
    const found = isMail
      ? Option.map(Array.head(met), (first) => ({
          rule: `${first.mailbox}@${words.format.host(name)}`,
          kind: own.mail,
          result: words.format.list(Array.map(met, ({ target }) => target)),
        }))
      : Option.map(page, (first) => ({
          rule: below(first.host, words.format.host(name)),
          kind: wayOf(first, own.frame),
          result: first.url.href,
        }));
    return Part(
      h,
      { title: own.trial },
      h.div.class("field").children(
        h.label.class("field-label").attr("for", h.id("trial")).children(own.address),
        Input(h, {
          id: h.id("trial"),
          name: "trial",
          label: own.address,
          isRequired: false,
          value: text,
          onUpdate: (next) => Tried.Typed({ text: next }),
        }),
      ),
      h.div.attr("role", "status").children(
        typed !== "" &&
          Option.match(found, {
            onNone: () => h.p.class("faint").children(own.noRule),
            onSome: ({ kind, result, rule }) =>
              Facts(h, [
                [own.rule, rule],
                [own.kind, kind],
                [own.result, h.code(result)],
              ]),
          }),
      ),
    );
  },
});

export const Forwarding = Html.component({
  name: "Forwarding",
  props: Schema.Struct({ domain: OwnDomainView, search: CustomerRoute.cases.DomainPart.fields.search }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    zone: {
      query: GetRecords,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("records") ? { params: { id: domain.id } } : undefined,
    },
    mail: {
      query: GetForwards,
      args: ({ props: { domain }, reads: { visit } }) =>
        rightsOf(visit, domain).can("forwards") ? { params: { id: domain.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { forwarding: own, pageOf, parts } = texts.domains;
      const { domain, search } = h.props;
      const { id, name } = domain;
      const rights = rightsOf(visit, domain);
      const host = words.format.host(name);
      const zone = Option.getOrNull(AsyncResult.value(h.queries.zone));
      const records = zone?.records ?? null;
      const web = Array.filter(records ?? [], isWebForward);
      /** Not every registrar leads names on. */
      const ways = Array.filter(
        zone?.kinds ?? [],
        (kind): kind is Extract<RecordKind, "Frame" | "Redirect"> => kind === "Redirect" || kind === "Frame",
      );
      const mail = Option.getOrNull(AsyncResult.value(h.queries.mail));
      const forwards = mail?.forwards ?? null;
      const awaited = mail?.awaited ?? [];
      const familiar = mail?.familiar ?? null;
      const isServed = (zone?.isServed ?? true) && (mail?.isServed ?? true);
      const canWeb = records !== null && Array.isReadonlyArrayNonEmpty(ways);

      const link = (what: string, record: string) =>
        h.a
          .attrs({
            href: hrefOf(name, "forwarding", { record }),
            "aria-label": common.about(common.edit, what),
          })
          .children(common.edit);
      const editedWeb =
        search.record === undefined
          ? null
          : Option.getOrNull(Array.findFirst(web, (record) => recordKey(record) === search.record));
      const editedMail = Array.flatMap([...(forwards ?? []), ...awaited], ({ mailbox, target }) =>
        `${mailbox}@` === search.record ? [{ mailbox, target }] : [],
      );
      const isNewWeb = search.form === "web" && canWeb;
      const isNewMail = search.form === "mail" && forwards !== null;
      const views = [
        ...(forwards === null
          ? []
          : [{ label: own.mail, href: hrefOf(name, "forwarding", { form: "mail" }), isCurrent: isNewMail }]),
        ...(canWeb ? [{ label: own.web, href: hrefOf(name, "forwarding", { form: "web" }), isCurrent: isNewWeb }] : []),
      ];

      return Page(h, {
        props: { title: parts.forwarding, headTitle: pageOf(parts.forwarding, host), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                Array.isReadonlyArrayNonEmpty(views) &&
                  LinkButton(h, { label: common.new, icon: "add", href: views[0].href, look: "main" }),
              ],
            }),
            Tabs(h, words, texts, rights, domain, "forwarding"),
            !isServed && OwnServers(h, { props: { id, name } }),
            rights.can("records") &&
              Loaded(h, words, h.queries.zone, () =>
                h.div.children(
                  (canWeb || Array.isReadonlyArrayNonEmpty(web)) &&
                    Part(
                      h,
                      { title: own.web },
                      Table(h, words, {
                        rows: web,
                        key: recordKey,
                        empty: { add: null },
                        columns: [
                          { name: own.source, cell: (record) => Breaking(h, below(record.host, host)) },
                          { name: own.target, cell: ({ url }) => Breaking(h, url.href) },
                          { name: own.kind, cell: (record) => wayOf(record, own.frame) },
                          { name: null, cell: (record) => link(below(record.host, host), recordKey(record)) },
                        ],
                      }),
                    ),
                ),
              ),
            rights.can("forwards") &&
              Loaded(h, words, h.queries.mail, ({ forwards: all }) =>
                h.div.children(
                  all !== null &&
                    Part(
                      h,
                      { title: own.mail },
                      Table(h, words, {
                        rows: byAddress(all, awaited),
                        key: ({ mailbox }) => mailbox,
                        empty: { add: null },
                        columns: [
                          { name: own.address, cell: ({ mailbox }) => Breaking(h, `${mailbox}@${host}`) },
                          { name: own.target, cell: (same) => Targets(h, same) },
                          { name: common.payMethods.state, cell: (same) => States(h, words, same) },
                          { name: null, cell: ({ mailbox }) => link(`${mailbox}@${host}`, `${mailbox}@`) },
                        ],
                      }),
                    ),
                ),
              ),
            Trial(h, { props: { name, web, mail: forwards ?? [] } }),
            Front(h, {
              key: "form",
              props: { title: isNewWeb || isNewMail ? own.new : null, name: "form" },
              slots: {
                form: h.div
                  .class("stack")
                  .children(
                    views.length > 1 && Views(h, own.new, views),
                    isNewMail && ForwardForm(h, { props: { id, name, familiar, replaced: [] } }),
                    isNewWeb &&
                      RecordForm(h, { props: { id, name, kinds: ways, records, replaced: null, part: "forwarding" } }),
                  ),
              },
            }),
            Front(h, {
              key: "record",
              props: {
                title: editedWeb !== null || Array.isReadonlyArrayNonEmpty(editedMail) ? own.edit : null,
                name: "record",
              },
              slots: {
                form: h.div.children(
                  Array.isReadonlyArrayNonEmpty(editedMail) &&
                    ForwardForm(h, { props: { id, name, familiar, replaced: editedMail } }),
                  editedWeb !== null &&
                    records !== null &&
                    RecordForm(h, {
                      props: { id, name, kinds: ways, records, replaced: editedWeb, part: "forwarding" },
                    }),
                ),
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([GetRecords.layer, GetForwards.layer]));
