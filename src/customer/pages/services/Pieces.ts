/** What a website is made of, one part in each row: how each stands, until when, what it costs, and what one does there. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { CertificateBadge, DomainBadge, LeadingBadge, ServiceBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import type { CalendarDate } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import { OwnServiceView, type ServiceEntry } from "#domain/Services";
import { isLiveDomain } from "#domain/Vocabulary";
import { counted } from "#localization/Counted";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { spaceIn } from "../products/Cells.ts";
import { hrefOf } from "./Address.ts";
import { LookButton } from "./Deeds.ts";
import { planOf } from "./Frame.ts";
import { OpenPanel } from "./OpenPanel.ts";
import { GetBackups, GetMail } from "./Queries.ts";
import { partsOf, rightsOf } from "./Rights.ts";
import { sizeOf } from "./Used.ts";

/** How many mailboxes there are, as soon as the panel has said that. */
const MailboxCount = Html.component({
  name: "MailboxCount",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { mail: { query: GetMail, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return h.span.attr("aria-live", "polite").children(
        Option.match(AsyncResult.value(h.queries.mail), {
          onNone: () => "–",
          onSome: ({ mailboxes }) =>
            texts.services.pieces.mailboxes(
              words.format.count(mailboxes.length),
              sizeOf(words, Number.sumAll(Array.map(mailboxes, Struct.get("usedMegabytes")))),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide(GetMail.layer));

/** When the last backup was made, as soon as the panel has said that. */
const LastBackup = Html.component({
  name: "LastBackup",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { backups: { query: GetBackups, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      h.span.attr("aria-live", "polite").children(
        AsyncResult.value(h.queries.backups).pipe(
          Option.flatMap(({ backups }) => Array.head(backups)),
          Option.match({ onNone: () => "–", onSome: ({ madeAt }) => h.reads.words.format.moment(madeAt) }),
        ),
      ),
  })
  .pipe(Component.provide(GetBackups.layer));

const Piece = Schema.TaggedUnion({
  Domain: {},
  Hosting: {},
  Certificate: {},
  Mail: {},
  Backups: {},
  Addon: { index: Schema.Int },
});
type Piece = typeof Piece.Type;

const keyOf = (piece: Piece): string => (piece._tag === "Addon" ? `Addon ${piece.index}` : piece._tag);

export const Pieces = Html.component({
  name: "Pieces",
  props: Schema.Struct({ service: OwnServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { format, messages, translate } = words;
    const { pieces: own } = texts.services;
    const { service } = h.props;
    const { addons, domain, id, look, registration } = service;
    const rights = rightsOf(visit, service);
    const parts = partsOf(rights, service);
    const { may } = rights;
    const seen = rights.isLooked ? look : null;

    const pieces: ReadonlyArray<Piece> = [
      Piece.cases.Domain.make({}),
      Piece.cases.Hosting.make({}),
      ...(seen === null ? [] : [Piece.cases.Certificate.make({})]),
      ...(Array.contains(parts, "mail") ? [Piece.cases.Mail.make({})] : []),
      ...(rights.backups || Array.contains(rights.shortcuts, "backups") ? [Piece.cases.Backups.make({})] : []),
      ...Array.map(addons, (_, index) => Piece.cases.Addon.make({ index })),
    ];
    const addonIn = ({ index }: Extract<Piece, { readonly _tag: "Addon" }>) =>
      Option.getOrNull(Array.get(addons, index));

    const until = (day: CalendarDate | null) => day !== null && own.until(format.day(day));
    const price = ({ cycle, recurring }: Pick<ServiceEntry, "cycle" | "recurring">) =>
      recurring.amount > 0 && texts.store.price[cycle](format.money(recurring));

    const name = (piece: Piece) =>
      Piece.match(piece, {
        Domain: () => own.domain,
        Hosting: () => own.hosting,
        Certificate: () => own.certificate,
        Mail: () => own.mail,
        Backups: () => own.backups,
        Addon: () => own.addon,
      });
    const contents = (piece: Piece) =>
      Piece.match(piece, {
        Domain: () =>
          registration !== null && may("domains")
            ? h.a
                .attr("href", CustomerRoute.Domain.href({ params: { name: registration.name } }))
                .children(format.host(registration.name))
            : domain !== null && format.host(domain),
        Hosting: () => {
          const space = spaceIn(words, texts, service.space);
          const plan = planOf(words, service);
          return space === null ? plan : own.plan(plan, space);
        },
        Certificate: () => seen !== null && seen.certificate._tag === "Shown" && seen.certificate.issuer,
        Mail: () => (rights.mail ? MailboxCount(h, { props: { id } }) : null),
        Backups: () => (rights.backups ? LastBackup(h, { props: { id } }) : null),
        Addon: (which) => {
          const addon = addonIn(which);
          return (
            addon !== null &&
            h.a
              .attr("href", CustomerRoute.Service.href({ params: { id: addon.id } }))
              .children(counted(words, translate(addon.product), addon.quantity))
          );
        },
      });
    const state = (piece: Piece) =>
      Piece.match(piece, {
        // Where it leads matters more than how it stands, as long as it is there.
        Domain: () =>
          seen !== null
            ? LeadingBadge(h, words, seen.leading)
            : registration !== null && DomainBadge(h, words, registration.status),
        Hosting: () => ServiceBadge(h, words, service.status),
        Certificate: () => seen !== null && CertificateBadge(h, words, seen.certificateState),
        Mail: () => null,
        Backups: () => null,
        Addon: (which) => {
          const addon = addonIn(which);
          return addon !== null && ServiceBadge(h, words, addon.status);
        },
      });
    const day = (piece: Piece) =>
      Piece.match(piece, {
        Domain: () => registration !== null && until(registration.expiresOn ?? registration.nextDue),
        Hosting: () => until(service.nextDue),
        Certificate: () =>
          seen !== null && seen.certificate._tag === "Shown" && until(format.dayOf(seen.certificate.validUntil)),
        Mail: () => null,
        Backups: () => null,
        Addon: (which) => until(addonIn(which)?.nextDue ?? null),
      });
    const cost = (piece: Piece) =>
      Piece.match(piece, {
        Domain: () =>
          registration !== null &&
          (registration.years === 1
            ? texts.store.price.annually(format.money(registration.recurring))
            : texts.products.perYears(format.money(registration.recurring), format.number(registration.years))),
        Hosting: () => price(service),
        Certificate: () => null,
        Mail: () => null,
        Backups: () => null,
        Addon: (which) => {
          const addon = addonIn(which);
          return addon !== null && price(addon);
        },
      });
    const link = (label: string, href: string, piece: Piece) =>
      h.a.attrs({ href, "aria-label": messages.common.about(label, name(piece)) }).children(label);
    const deed = (piece: Piece) =>
      Piece.match(piece, {
        Domain: () =>
          registration !== null &&
          isLiveDomain(registration.status) &&
          may("orders") &&
          link(texts.products.renew, CustomerRoute.Renewals.href({ search: { renew: [registration.id] } }), piece),
        Hosting: () => Array.contains(parts, "plan") && link(own.changePlan, hrefOf(service, "plan"), piece),
        Certificate: () =>
          may("services.change") &&
          LookButton(h, { props: { subject: id, label: own.check, look: "text", success: own.checked } }),
        Mail: () => link(own.show, hrefOf(service, "mail"), piece),
        Backups: () =>
          rights.backups
            ? link(own.show, hrefOf(service, "backups"), piece)
            : OpenPanel(h, { props: { entrance: { id }, to: "backups", label: own.open, look: "text" } }),
        Addon: () => null,
      });

    const adds = rights.adds && Array.contains(parts, "plan");
    return Part(
      h,
      {
        title: own.title,
        more: adds && h.a.attr("href", hrefOf(service, "plan")).children(texts.services.addons.available),
      },
      Table(h, words, {
        rows: pieces,
        key: keyOf,
        empty: { add: null },
        columns: [
          { name: own.piece, cell: name },
          { name: own.contents, cell: contents },
          { name: texts.services.list.status, cell: state },
          { name: own.date, cell: day },
          { name: texts.services.list.price, cell: cost, isNumber: true },
          { name: null, cell: deed },
        ],
      }),
    );
  },
});
