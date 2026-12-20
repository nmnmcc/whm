import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { panels } from "#domain/Modules";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AnswerBadge, EditForm, EditServer, filled, ServerInputs, ServerState } from "./ServerForm.ts";

class GetServer extends UiHttpApi.QueryService<GetServer>()("staff/GetServer", {
  ...queries,
  group: "setup",
  endpoint: "server",
}) {}
class TestServer extends UiHttpApi.CommandService<TestServer>()("staff/TestServer", {
  ...commands,
  group: "setup",
  endpoint: "testServer",
  invalidates: () => [],
}) {}
class RemoveServer extends UiHttpApi.CommandService<RemoveServer>()("staff/RemoveServer", {
  ...commands,
  group: "setup",
  endpoint: "removeServer",
}) {}

const args = (id: ServerId) => ({ params: { id } });
const TestButton = Action.make("TestButton", ServerId, { command: TestServer, args });
const RemoveButton = Action.make("RemoveButton", ServerId, { command: RemoveServer, args });

const { Servers: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Server = Html.component({
  name: "Server",
  props: Schema.Struct({ route: StaffRoute.subset(["Server"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { server: { query: GetServer, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.servers;
      const { instant, number } = words.format;
      const { vocabulary } = words.messages;
      return LoadedPage(h, words, h.queries.server, (server) => {
        const { accounts, answers, id, maxAccounts, module, name, vitals } = server;
        const used = maxAccounts === null ? number(accounts) : own.ofAll(number(accounts), number(maxAccounts));
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              h.div.class("row").children(page.title(h.h1), ServerState(h, texts, server)),
              Facts(h, [
                [own.panel, panels[module].label],
                [
                  titles.Services,
                  visit.sees("Services")
                    ? h.a.attr("href", StaffRoute.Services.href({ search: { serverId: id } })).children(used)
                    : used,
                ],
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
              h.div.class("row").children(
                TestButton(h, { props: { subject: id, label: own.test, success: own.works } }),
                RemoveButton(h, {
                  props: {
                    subject: id,
                    label: words.messages.common.remove,
                    look: "bad",
                    doubt: { question: catalog.question(name), consequence: catalog.consequence },
                  },
                  onEmit: { Done: () => Message.Removed() },
                }),
              ),
              EditForm(h, {
                props: { subject: id, initial: filled(server) },
                view: (form) => ServerInputs(h, words, texts, form, false),
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetServer.layer, TestServer.layer, RemoveServer.layer, EditServer.layer]));
