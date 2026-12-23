import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Connection } from "./Connection.ts";
import { PanelEntrance } from "./PanelEntrance.ts";
import { AnswerBadge, EditForm, EditServer, filled, ListPanels, ServerInputs, ServerState } from "./ServerForm.ts";

class GetServer extends UiHttpApi.QueryService<GetServer>()("staff/GetServer", {
  ...queries,
  group: "setup",
  endpoint: "server",
}) {}
class RemoveServer extends UiHttpApi.CommandService<RemoveServer>()("staff/RemoveServer", {
  ...commands,
  group: "setup",
  endpoint: "removeServer",
}) {}

const Menu = More.make("Menu", ServerId, {
  remove: More.doing({ command: RemoveServer, needs: "settings.delete", args: (id: ServerId) => ({ params: { id } }) }),
});

const { Servers: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Server = Html.component({
  name: "Server",
  props: Schema.Struct({ route: StaffRoute.subset(["Server"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    server: { query: GetServer, args: ({ props: { route } }) => ({ params: route.params }) },
    panels: { query: ListPanels, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup } = texts;
      const own = setup.servers;
      const { instant, number } = words.format;
      const { vocabulary } = words.messages;
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ server: h.queries.server, panels: h.queries.panels }),
        ({ panels, server }) => {
          const { accounts, answers, hostname, id, location, maxAccounts, module, name, vitals } = server;
          const does = (what: "lists" | "signsIn") =>
            Array.some(panels, (panel) => panel.name === module && panel[what]);
          const used =
            maxAccounts === null
              ? own.used(words.format.count(accounts))
              : own.usedOf(number(accounts), words.format.count(maxAccounts));
          return Page(h, {
            props: { title: name },
            view: (page) =>
              h.section.class("stack stack-l").children(
                Head(h, {
                  title: page.title(h.h1),
                  state: ServerState(h, texts, server),
                  about: h.span(
                    `${Array.join(Array.filter([moduleName(module, words.naming), hostname, location], String.isNonEmpty), " · ")} · `,
                    visit.sees("Services")
                      ? h.a.attr("href", StaffRoute.Services.href({ search: { serverId: id } })).children(used)
                      : used,
                  ),
                  actions: [
                    does("signsIn") && PanelEntrance(h, { props: { id } }),
                    does("lists") &&
                      visit.sees("ServerAccounts") &&
                      LinkButton(h, {
                        label: texts.comparison.open,
                        icon: "compare_arrows",
                        color: "tonal",
                        href: StaffRoute.ServerAccounts.href({ params: { id } }),
                      }),
                    Menu(h, {
                      props: {
                        subject: id,
                        entries: [
                          {
                            name: "remove",
                            label: words.messages.common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: catalog.question(name), consequence: catalog.consequence },
                          },
                        ],
                      },
                      onEmit: { Done: () => Message.Removed() },
                    }),
                  ],
                }),
                Connection(h, { key: id, props: { id, hostname, fingerprint: server.fingerprint } }),
                (Array.isReadonlyArrayNonEmpty(answers) || vitals !== null) &&
                  Part(
                    h,
                    { title: own.network },
                    Facts(h, [
                      ...Array.map(
                        answers,
                        (answer) =>
                          [
                            vocabulary.serverCheck[answer.check],
                            h.div(
                              AnswerBadge(h, texts, answer),
                              h.span.class("faint small").children(` ${own.since(instant(answer.since))}`),
                            ),
                          ] as const,
                      ),
                      [own.load, vitals === null ? null : number(vitals.load)],
                      [own.running, vitals === null ? null : Moment(h, words, vitals.startedAt)],
                    ]),
                  ),
                EditForm(h, {
                  props: { subject: id, initial: filled(server) },
                  // The first currency is the default one, in which the operator thinks.
                  view: (form) => ServerInputs(h, words, texts, form, panels, false, Array.head(visit.site.currencies)),
                }),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([GetServer.layer, ListPanels.layer, RemoveServer.layer, EditServer.layer]));
