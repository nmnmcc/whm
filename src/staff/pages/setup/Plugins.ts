/**
 * The plugins of the installation: what each brings, whether it is on, when
 * a call of it failed last, and what plugins that are gone left behind.
 */
import { Card, CardContent, CardSupportingText } from "@nmnmcc/material/Card";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Badge } from "#components/Show";
import { Words } from "#components/Words";
import type { PluginView } from "#domain/Plugins";
import { Remains } from "#domain/Plugins";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "setup";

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
      const own = texts.setup.plugins;
      const { format } = words;

      const state = ({ enabled, problems }: PluginView) =>
        Array.isReadonlyArrayNonEmpty(problems)
          ? Badge(h, "bad", own.notLoaded)
          : enabled
            ? Badge(h, "good", own.on)
            : Badge(h, "quiet", own.off);

      const modules = ({ modules: brought }: PluginView) =>
        Array.isReadonlyArrayNonEmpty(brought) &&
        h.ul.class("stack stack-s").children(
          ...Array.map(brought, ({ failedAt, kind, label, name }) =>
            h.li
              .key(`${kind}:${name}`)
              .class("row")
              .children(
                h.a
                  .attr(
                    "href",
                    kind === "gateway"
                      ? StaffRoute.Gateways.href({ search: { edit: name } })
                      : StaffRoute.Authorities.href({ search: { edit: name } }),
                  )
                  .children(words.translate(label)),
                h.span.class("faint").children(own.kind[kind]),
                failedAt !== null &&
                  h.a
                    .class("small")
                    .attr("href", StaffRoute.ModuleCalls.href({ search: { module: name, only: "failed" } }))
                    .children(own.failed(format.instant(failedAt))),
              ),
          ),
        );

      const plugin = (found: PluginView) =>
        Card(h, { variant: "outlined" })
          .key(found.name)
          .children(
            CardContent(h).children(
              h.div.class("stack").children(
                h.div
                  .class("row-apart")
                  .children(h.h2.class("with-icon").children(Icon(h, "extension"), h.span(found.name)), state(found)),
                found.about !== null && CardSupportingText(h).children(words.translate(found.about)),
                h.p
                  .class("small faint")
                  .children(`${own.source[found.source]} · ${found.origin} · ${own.version(found.version)}`),
                modules(found),
                Array.isReadonlyArrayNonEmpty(found.problems) &&
                  h.div
                    .class("notice notice-bad stack stack-s")
                    .children(
                      h.p(own.problems),
                      h.ul(...Array.map(found.problems, (problem, index) => h.li.key(String(index)).children(problem))),
                    ),
                Array.isReadonlyArrayEmpty(found.problems) &&
                  h.div.children(
                    Switch(h, {
                      props: {
                        subject: { name: found.name, enabled: !found.enabled },
                        label: found.enabled ? own.switchOff : own.switchOn,
                        look: "usual",
                        ...(found.enabled
                          ? { doubt: { question: own.offQuestion(found.name), consequence: own.offConsequence } }
                          : {}),
                      },
                    }),
                  ),
              ),
            ),
          );

      return Page(h, {
        props: { title: texts.titles.Plugins },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: texts.setup.hub.about.Plugins }),
            h.p.class("faint").children(own.intro),
            Loaded(h, words, h.queries.plugins, ({ plugins, remains }) =>
              h.div.class("stack stack-l").children(
                h.div.class("tiles tiles-l").children(...Array.map(plugins, plugin)),
                Array.isReadonlyArrayNonEmpty(remains) &&
                  Part(
                    h,
                    { title: own.remains },
                    h.p.class("faint").children(own.remainsHint),
                    h.ul.class("stack").children(
                      ...Array.map(remains, (remain) =>
                        h.li
                          .key(`${remain.kind}:${remain.name}`)
                          .class("row-apart")
                          .children(
                            h.span(h.strong(remain.name), " ", h.span.class("faint").children(own.kind[remain.kind])),
                            Forget(h, {
                              props: {
                                subject: remain,
                                label: own.forget,
                                look: "bad",
                                doubt: {
                                  question: own.forgetQuestion(remain.name),
                                  consequence: own.forgetConsequence,
                                },
                              },
                            }),
                          ),
                      ),
                    ),
                  ),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPlugins.layer, SwitchPlugin.layer, ForgetRemains.layer]));
