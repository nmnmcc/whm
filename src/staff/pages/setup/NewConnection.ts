/** All services that wsctl can be connected with, what each of them asks for, and the way to its form. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { finding } from "#components/Directory";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ConnectionKind, type ConnectionView } from "#domain/Connections";
import type { Channel } from "#domain/Hooks";
import { MailServiceName } from "#domain/MailAccounts";
import type { AccountKind, Field, ModuleView } from "#domain/Modules";
import { ProviderKind } from "#domain/Vocabulary";

import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { serviceLabel } from "./MailAccountForm.ts";
import { ListAccessPoints, ListAuthorities, ListConnections, ListGateways, ListRegistrars } from "./Parts.ts";

/** Something that can be connected. */
interface Offer {
  readonly kind: ConnectionKind;
  readonly name: string;
  /** What one has to have for it. */
  readonly needed: ReadonlyArray<string>;
  readonly existing: number;
  readonly href: string;
}

/** What is only chosen or switched in a form nobody has to look up before. */
const isLookedUp = ({ input, occasion }: Field) =>
  occasion === null && input._tag !== "Flag" && input._tag !== "Choice" && input._tag !== "Number";

/** Channels that are asked for the same things. */
const chats: ReadonlyArray<Channel> = ["Slack", "Discord", "Teams"];

export const NewConnection = Html.component({
  name: "NewConnection",
  props: Schema.Struct({ route: StaffRoute.subset(["NewConnection"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    connections: { query: ListConnections, args: () => ({}) },
    gateway: { query: ListGateways, args: () => ({}) },
    registrar: { query: ListRegistrars, args: () => ({}) },
    accessPoint: { query: ListAccessPoints, args: () => ({}) },
    authority: { query: ListAuthorities, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { connections: own, hooks, setup, titles } = texts;
      const { format, messages, translate } = words;
      const { find, kind } = h.props.route.search;
      const { accessPoint, authority, connections: all, gateway, registrar } = h.queries;

      const modules = (of: AccountKind, views: ReadonlyArray<ModuleView>): ReadonlyArray<Offer> =>
        Array.map(views, ({ fields, label, name, settings }) => ({
          kind: of,
          name: translate(label),
          needed: Array.map(Array.filter(fields, isLookedUp), (field) => translate(field.label)),
          existing: settings === null ? 0 : 1,
          href: modulePlace[of](name).href,
        }));

      const offers = (
        views: Readonly<Record<AccountKind, ReadonlyArray<ModuleView>>>,
        connections: ReadonlyArray<ConnectionView>,
      ): ReadonlyArray<Offer> => {
        const countOf = (isOne: (what: ConnectionView["what"]) => boolean) =>
          Array.countBy(connections, ({ what }) => isOne(what));
        const hook = (channels: ReadonlyArray<Channel>, needed: ReadonlyArray<string>): Offer => ({
          kind: "hook",
          name: format.list(Array.map(channels, (channel) => hooks.channels[channel])),
          needed,
          existing: countOf((what) => what._tag === "Hook" && Array.contains(channels, what.channel)),
          href: StaffRoute.NewHook.href(),
        });
        return [
          ...modules("gateway", views.gateway),
          ...modules("registrar", views.registrar),
          {
            kind: "mail",
            name: format.list(Array.map(MailServiceName.literals, (name) => serviceLabel(texts, name))),
            needed: [own.mailAccess],
            existing: countOf(({ _tag }) => _tag === "Mail"),
            href: StaffRoute.NewMailAccount.href(),
          },
          hook(["Program"], [own.address]),
          hook(chats, [own.address]),
          hook(["Telegram"], [hooks.token, hooks.chat]),
          hook(["Mail"], [hooks.addresses]),
          ...Array.map(ProviderKind.literals, (service): Offer => ({
            kind: "signIn",
            name: messages.vocabulary.providerKind[service],
            needed: [setup.identityProviders.clientId, setup.identityProviders.secret],
            existing: countOf((what) => what._tag === "SignIn" && what.kind === service),
            href: StaffRoute.NewIdentityProvider.href({ params: { kind: service } }),
          })),
          {
            kind: "signIn",
            name: own.application,
            needed: [setup.applications.address, setup.applications.returnAddresses],
            existing: countOf(({ _tag }) => _tag === "Application"),
            href: StaffRoute.NewApplication.href(),
          },
          ...modules("accessPoint", views.accessPoint),
          ...modules("authority", views.authority),
        ];
      };

      const isFound = finding(find ?? "");
      return Page(h, {
        props: { title: titles.NewConnection },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            h.div.class("stack").children(
              Filter(
                h,
                FilterText({ label: own.find, name: "find", value: find }),
                FilterChoice({
                  label: own.type,
                  name: "kind",
                  value: kind,
                  options: Array.map(ConnectionKind.literals, (value) => ({ value, label: own.kinds[value] })),
                }),
              ),
              Loaded(
                h,
                words,
                AsyncResult.all({ connections: all, gateway, registrar, accessPoint, authority }),
                ({ connections, ...views }) => {
                  const shown = Array.filter(
                    offers(views, connections),
                    (offer) => (kind === undefined || offer.kind === kind) && isFound(offer.name),
                  );
                  return Table(h, words, {
                    rows: shown,
                    key: ({ kind: of, name }) => `${of}:${name}`,
                    empty: { add: null },
                    columns: [
                      { name: setup.name, cell: ({ name }) => name },
                      { name: own.type, isShort: true, cell: ({ kind: of }) => own.kinds[of] },
                      { name: own.required, cell: ({ needed }) => format.list(needed) || "–" },
                      { name: own.existing, isNumber: true, cell: ({ existing }) => format.number(existing) },
                      {
                        name: null,
                        isShort: true,
                        cell: ({ href, name }) =>
                          h.a.attrs({ href, "aria-label": `${own.add}: ${name}` }).children(own.add),
                      },
                    ],
                  });
                },
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListConnections.layer,
      ListGateways.layer,
      ListRegistrars.layer,
      ListAccessPoints.layer,
      ListAuthorities.layer,
    ]),
  );
