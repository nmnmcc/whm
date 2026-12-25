/**
 * The plugins of the installation: what each brings, where it comes from and whether it is on, more about one of them,
 * and what plugins that are gone left behind.
 */
import { Array, Option, Order, pipe, Result, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { type PluginView, Remains } from "#domain/Plugins";

import { commands, queries } from "../../Client.ts";
import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "setup";

/** The part that tells more about one of them. */
const more = "plugin";

/** What ends when a plugin is switched off. */
const broughtBy = ({ hears, modules }: PluginView) =>
  Array.dedupe([
    ...Array.map(modules, ({ kind }) => kind),
    ...(Array.isReadonlyArrayNonEmpty(hears) ? ["listener" as const] : []),
  ]);

class ListPlugins extends UiHttpApi.QueryService<ListPlugins>()("staff/ListPlugins", {
  ...queries,
  group,
  endpoint: "plugins",
}) {}
class SwitchPlugin extends UiHttpApi.CommandService<SwitchPlugin>()("staff/SwitchPlugin", {
  ...commands,
  group,
  endpoint: "switchPlugin",
}) {}
class ForgetRemains extends UiHttpApi.CommandService<ForgetRemains>()("staff/ForgetRemains", {
  ...commands,
  group,
  endpoint: "forgetRemains",
}) {}

const Switch = Action.make("SwitchPlugin", Schema.Struct({ name: Schema.String, enabled: Schema.Boolean }), {
  command: SwitchPlugin,
  args: ({ enabled, name }) => ({ params: { name }, payload: { enabled } }),
});
const Forget = Action.make("ForgetRemains", Remains, { command: ForgetRemains, args: (params) => ({ params }) });

export const Plugins = Html.component({
  name: "Plugins",
  props: Schema.Struct({ route: StaffRoute.subset(["Plugins"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { plugins: { query: ListPlugins, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const own = texts.setup.plugins;
      const { format } = words;
      const { only, open } = h.props.route.search;

      /** What people know it by: what its modules are called, or its own name where it only listens. */
      const nameOf = ({ modules, name }: PluginView) =>
        Array.isReadonlyArrayNonEmpty(modules)
          ? format.list(Array.map(modules, ({ label }) => words.translate(label)))
          : name;
      const typeOf = (plugin: PluginView) => format.list(Array.map(broughtBy(plugin), (kind) => own.kind[kind]));

      const TurnOnOff = (plugin: PluginView) => {
        const { enabled, name } = plugin;
        const label = nameOf(plugin);
        return Switch(h, {
          key: name,
          props: {
            subject: { name, enabled: !enabled },
            label,
            isOn: enabled,
            ...(enabled
              ? { doubt: { question: own.offQuestion(label), consequence: own.offConsequence(broughtBy(plugin)) } }
              : {}),
          },
        });
      };

      const About = (plugin: PluginView) => {
        const { about, hears, modules, name, origin } = plugin;
        const failedAt = Array.filterMap(modules, ({ failedAt: at, name: module }) =>
          at === null ? Result.failVoid : Result.succeed({ at, module }),
        );
        return Part(
          h,
          { title: nameOf(plugin) },
          h.p.class("faint").children(words.translate(about)),
          Facts(h, [
            [own.packed, h.code(origin)],
            [
              own.brings,
              Array.isReadonlyArrayEmpty(modules)
                ? null
                : h.ul.children(
                    ...Array.map(modules, ({ kind, label, name: module }) =>
                      h.li
                        .key(`${kind}:${module}`)
                        .children(h.a.attr("href", modulePlace[kind](module).href).children(words.translate(label))),
                    ),
                  ),
            ],
            [own.hears, format.list(Array.map(hears, (event) => texts.hooks.name[event]))],
            [
              own.failedAt,
              Array.isReadonlyArrayEmpty(failedAt)
                ? null
                : h.ul.children(
                    ...Array.map(failedAt, ({ at, module }) =>
                      h.li
                        .key(module)
                        .children(
                          h.a
                            .attr("href", StaffRoute.Log.href({ search: { kind: "Call", module, only: "failed" } }))
                            .children(format.instant(at)),
                        ),
                    ),
                  ),
            ],
            [
              own.failures,
              Array.isReadonlyArrayEmpty(modules)
                ? null
                : format.number(Array.reduce(modules, 0, (sum, { failures }) => sum + failures)),
            ],
          ]),
        )
          .key(name)
          .id(more);
      };

      return Page(h, {
        props: { title: texts.titles.Plugins },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.plugins, ({ plugins, remains }) => {
              const on = Array.filter(plugins, ({ enabled }) => enabled);
              const chosen = Array.findFirst(plugins, ({ name }) => name === open);
              return h.div.class("stack stack-l").children(
                Views(h, texts.titles.Plugins, [
                  {
                    label: common.all,
                    count: format.number(plugins.length),
                    href: StaffRoute.Plugins.href(),
                    isCurrent: only === undefined,
                  },
                  {
                    label: own.on,
                    count: format.number(on.length),
                    href: StaffRoute.Plugins.href({ search: { only: "on" } }),
                    isCurrent: only === "on",
                  },
                ]),
                Table(h, words, {
                  rows: pipe(
                    only === "on" ? on : plugins,
                    // Those that failed lately come first.
                    Array.sortWith(
                      ({ modules }) => (Array.some(modules, ({ failures }) => failures > 0) ? 0 : 1),
                      Order.Number,
                    ),
                  ),
                  key: ({ name }) => name,
                  current: open,
                  empty: { add: null },
                  columns: [
                    {
                      name: texts.setup.name,
                      cell: (plugin) =>
                        h.a
                          .attr(
                            "href",
                            `${StaffRoute.Plugins.href({ search: { ...(only === undefined ? {} : { only }), open: plugin.name } })}#${more}`,
                          )
                          .children(nameOf(plugin)),
                    },
                    { name: own.type, isShort: true, cell: typeOf },
                    { name: own.from, isShort: true, cell: ({ source }) => own.source[source] },
                    { name: own.version, isShort: true, cell: ({ version }) => version },
                    {
                      name: texts.setup.state,
                      isShort: true,
                      cell: ({ enabled }) => (enabled ? Status(h, "good", own.on) : Status(h, "quiet", own.off)),
                    },
                    { name: null, cell: TurnOnOff },
                  ],
                }),
                Option.match(chosen, { onNone: () => null, onSome: About }),
                Array.isReadonlyArrayNonEmpty(remains) &&
                  Part(
                    h,
                    { title: own.remains },
                    Table(h, words, {
                      rows: remains,
                      key: ({ kind, name }) => `${kind}:${name}`,
                      columns: [
                        { name: texts.setup.name, cell: ({ name }) => name },
                        { name: own.type, cell: ({ kind }) => own.kind[kind] },
                        {
                          name: null,
                          cell: (remain) =>
                            Forget(h, {
                              key: `${remain.kind}:${remain.name}`,
                              props: {
                                subject: remain,
                                label: own.forget,
                                look: "text",
                                doubt: {
                                  question: own.forgetQuestion(remain.name),
                                  consequence: own.forgetConsequence,
                                },
                              },
                            }),
                        },
                      ],
                    }),
                  ),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPlugins.layer, SwitchPlugin.layer, ForgetRemains.layer]));
