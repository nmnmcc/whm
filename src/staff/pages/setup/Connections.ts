/** Every connection with another system: whether it works, how the last days were, and a test. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { finding } from "#components/Directory";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Icon } from "#components/Icon";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { ConnectionKind, type ConnectionView, daysShown, keyOf, kindOf, needsSomebody } from "#domain/Connections";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { At, Days, nameOf, placeOf, serviceOf, State, usesOf } from "./ConnectionParts.ts";
import { ConnectionTest } from "./ConnectionTest.ts";
import { ListConnections } from "./Parts.ts";

class TestConnections extends UiHttpApi.CommandService<TestConnections>()("staff/TestConnections", {
  ...commands,
  group: "connections",
  endpoint: "testAll",
}) {}

const TestAll = Action.make("TestConnections", Schema.Null, { command: TestConnections, args: () => ({}) });

const Message = UiSchema.TaggedEnum({
  TestedAll: { count: Schema.Int },
});

const isOff = ({ state }: ConnectionView) => state === "off";

export const Connections = Html.component({
  name: "Connections",
  props: Schema.Struct({ route: StaffRoute.subset(["Connections"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { connections: { query: ListConnections, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      TestedAll: ($, { count }) => {
        const { texts, words } = $.reads;
        return $.set($.model).send(ToastProvider, told(texts.connections.tested(words.format.count(count))));
      },
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { connections: own, titles } = texts;
      const { format, messages } = words;
      const { find, kind, only } = h.props.route.search;
      const add = { label: titles.NewConnection, href: StaffRoute.NewConnection.href() };

      const isFound = finding(find ?? "");
      const isWanted = (one: ConnectionView) =>
        (only === undefined || (only === "off" ? isOff(one) : needsSomebody(one))) &&
        (kind === undefined || kindOf(one.what) === kind) &&
        isFound(`${nameOf(words, one.what)} ${serviceOf(words, texts, one.what)}`);

      return Page(h, {
        props: { title: titles.Connections },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                TestAll(h, {
                  props: { subject: null, label: own.testAll },
                  onEmit: { Done: ({ result }) => Message.TestedAll({ count: result }) },
                }),
                Opening(h, { props: { ...add, look: "main", icon: "add" } }),
              ],
            }),
            Loaded(h, words, h.queries.connections, (all) => {
              const shown = Array.filter(all, isWanted);
              const view = (label: string, value: typeof only, count: number) => ({
                label,
                count: format.number(count),
                href: StaffRoute.Connections.href({ search: value === undefined ? {} : { only: value } }),
                isCurrent: only === value,
              });
              const mails = Array.filter(all, ({ what }) => what._tag === "Mail");
              return h.div.class("stack").children(
                kind === "mail" &&
                  !Array.some(mails, ({ what }) => what._tag === "Mail" && what.sends) &&
                  h.p
                    .class("notice notice-warn")
                    .children(Icon(h, "info"), h.span(texts.setup.mailAccounts.sendsNowhere)),
                Views(h, titles.Connections, [
                  view(messages.common.all, undefined, all.length),
                  view(own.problems, "problems", Array.countBy(all, needsSomebody)),
                  view(own.allOff, "off", Array.countBy(all, isOff)),
                ]),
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
                Table(h, words, {
                  rows: shown,
                  key: ({ what }) => keyOf(what),
                  empty: Array.isReadonlyArrayEmpty(all) ? { text: own.none, add } : { add: null },
                  columns: [
                    {
                      name: texts.setup.name,
                      cell: ({ what }) => {
                        const name = nameOf(words, what);
                        const service = serviceOf(words, texts, what);
                        return h.div(
                          h.a.attr("href", placeOf(what)).children(name),
                          ...Array.map([...(name === service ? [] : [service]), ...usesOf(texts, what)], (text) =>
                            h.div.key(text).class("faint small").children(text),
                          ),
                        );
                      },
                    },
                    { name: own.type, cell: ({ what }) => own.kinds[kindOf(what)] },
                    {
                      name: own.lastDays(format.count(daysShown.inList)),
                      isShort: true,
                      cell: ({ days }) => Days(h, words, texts, days),
                    },
                    {
                      name: own.succeededAt,
                      cell: ({ succeededAt }) => (succeededAt === null ? "–" : At(h, words, succeededAt)),
                    },
                    { name: texts.setup.state, cell: (one) => State(h, words, texts, one) },
                    {
                      name: null,
                      isShort: true,
                      cell: ({ what }) =>
                        ConnectionTest(h, {
                          key: keyOf(what),
                          props: { connection: what, name: nameOf(words, what), look: "text" },
                        }),
                    },
                  ],
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListConnections.layer, TestConnections.layer]));
