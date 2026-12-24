/** Every connection with another system: whether it works, how the last days were, and a test. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { finding } from "#components/Directory";
import { Filter, FilterChoice, FilterText } from "#components/Filter";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Table } from "#components/Table";
import { told } from "#components/Toasts";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import {
  Connection,
  ConnectionKind,
  ConnectionTrial,
  type ConnectionView,
  daysShown,
  keyOf,
  kindOf,
  needsSomebody,
} from "#domain/Connections";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { At, Days, nameOf, placeOf, serviceOf, State } from "./ConnectionParts.ts";
import { ListConnections } from "./Parts.ts";

const group = "connections";

class TestConnection extends UiHttpApi.CommandService<TestConnection>()("staff/TestConnection", {
  ...commands,
  group,
  endpoint: "test",
}) {}
class TestConnections extends UiHttpApi.CommandService<TestConnections>()("staff/TestConnections", {
  ...commands,
  group,
  endpoint: "testAll",
}) {}

const TestOne = Action.make("TestConnection", Connection, {
  command: TestConnection,
  args: (payload) => ({ payload }),
});
const TestAll = Action.make("TestConnections", Schema.Null, { command: TestConnections, args: () => ({}) });

const Message = UiSchema.TaggedEnum({
  Tested: { name: Schema.String, trial: ConnectionTrial },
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
      Tested: ($, { name, trial }) => {
        const own = $.reads.texts.connections;
        const text = ConnectionTrial.match(trial, {
          Works: () => own.works(name),
          Sent: () => own.sent,
          Untried: () => own.untried(name),
          Fails: () => own.fails(name),
        });
        return $.set($.model).send(ToastProvider, told(text));
      },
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
              return h.div.class("stack").children(
                Views(h, titles.Connections, [
                  view(messages.common.all, undefined, all.length),
                  view(own.problems, "problems", Array.countBy(all, needsSomebody)),
                  view(own.states.off, "off", Array.countBy(all, isOff)),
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
                          name !== service && h.div.class("faint small").children(service),
                        );
                      },
                    },
                    { name: own.type, isShort: true, cell: ({ what }) => own.kinds[kindOf(what)] },
                    {
                      name: own.lastDays(format.count(daysShown)),
                      isShort: true,
                      cell: ({ days }) => Days(h, words, texts, days),
                    },
                    {
                      name: own.succeededAt,
                      cell: ({ succeededAt }) => (succeededAt === null ? "–" : At(h, words, succeededAt)),
                    },
                    { name: texts.setup.state, cell: (one) => State(h, texts, one) },
                    {
                      name: null,
                      isShort: true,
                      cell: ({ what }) =>
                        TestOne(h, {
                          key: keyOf(what),
                          props: { subject: what, label: own.test, look: "text" },
                          onEmit: {
                            Done: ({ result }) => Message.Tested({ name: nameOf(words, what), trial: result }),
                          },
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
  .pipe(Component.provide([ListConnections.layer, TestConnection.layer, TestConnections.layer]));
