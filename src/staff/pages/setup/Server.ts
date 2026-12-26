import { Array, DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Close, Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Beside, Figures, Head, Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { ServerId } from "#domain/Ids";
import { inDefault } from "#domain/OwnAmount";
import { ServerEdit } from "#domain/Servers";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { PanelEntrance } from "./PanelEntrance.ts";
import { ConnectionState, ServerConnection } from "./ServerConnection.ts";
import { ServerDay } from "./ServerDay.ts";
import { ServerIncome, ServerStorage } from "./ServerFigures.ts";
import {
  EditForm,
  EditInputs,
  EditServer,
  filled,
  GetServer,
  ListPanels,
  panelIn,
  secretOf,
  ServerState,
  unchanged,
  silentAt,
} from "./ServerForm.ts";

/** The servers are looked at every minute. */
class GetServerState extends UiHttpApi.QueryService<GetServerState>()("staff/GetServerState", {
  ...queries,
  group: "setup",
  endpoint: "serverState",
  refetchInterval: "1 minute",
}) {}

class RemoveServer extends UiHttpApi.CommandService<RemoveServer>()("staff/RemoveServer", {
  ...commands,
  group: "setup",
  endpoint: "removeServer",
}) {}

const Menu = More.make("Menu", ServerId, {
  remove: More.doing({
    command: RemoveServer,
    needs: "settings.delete",
    args: (id: ServerId) => ({ params: { id } }),
    backTo: () => StaffRoute.Servers.href(),
  }),
});

/** Whether new services are set up there. Those that it has stay in any case. */
const AcceptSwitch = Toggle.make(
  "AcceptSwitch",
  Schema.Struct({ id: ServerId, server: ServerEdit }),
  ({ id, server }, accepts) => EditServer.make({ params: { id }, payload: { ...server, disabled: !accepts } }),
);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Server = Html.component({
  name: "Server",
  props: Schema.Struct({ route: StaffRoute.subset(["Server"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    server: { query: GetServer, args: ({ props: { route } }) => ({ params: route.params }) },
    state: { query: GetServerState, args: ({ props: { route } }) => ({ params: route.params }) },
    panels: { query: ListPanels, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "form" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { params, search } = h.props.route;
      const { catalog, setup, titles } = texts;
      const own = setup.servers;
      const { format, messages, translate } = words;
      const { number } = format;
      const size = (megabytes: number) => format.fileSize(megabytes * 2 ** 20);
      const back = StaffRoute.Server.href({ params });
      const telling = StaffRoute.NewNetworkIssue.href({ search: { server: params.id } });
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ server: h.queries.server, state: h.queries.state, panels: h.queries.panels }),
        ({ panels, server, state }) => {
          const { accounts, fingerprint, hostname, id, ip, maxAccounts, module, name, nameservers, vitals } = server;
          const panel = panelIn(panels, module);
          const { failures, issues, systems } = state;
          const does = (what: "lists" | "signsIn") => Option.exists(panel, (known) => known[what]);
          const secret = Option.getOrUndefined(Option.map(panel, (known) => secretOf(known, server.username)));
          // The first currency is the default one, in which the operator thinks.
          const currency = Array.head(visit.site.currencies);
          const planned = Array.findLast(issues, ({ kind, phase }) => kind === "maintenance" && phase === "planned");
          return Page(h, {
            props: { title: name },
            view: (page) =>
              h.section.class("stack stack-l").children(
                Head(h, {
                  title: page.title(h.h1),
                  state: ServerState(h, texts, server),
                  actions: [
                    does("signsIn") && PanelEntrance(h, { props: { id } }),
                    does("lists") &&
                      visit.sees("ServerAccounts") &&
                      LinkButton(h, {
                        label: texts.comparison.open,
                        href: StaffRoute.ServerAccounts.href({ params }),
                      }),
                    // What does not answer is told to customers from here, with what is known of it.
                    Array.isReadonlyArrayNonEmpty(silentAt(server)) &&
                      Opening(h, {
                        key: "issue",
                        props: { label: titles.NewNetworkIssue, href: telling, look: "side" },
                      }),
                    Opening(h, {
                      key: "edit",
                      props: {
                        label: own.edit,
                        href: StaffRoute.Server.href({ params, search: { form: "edit" } }),
                        look: "side",
                      },
                    }),
                    Menu(h, {
                      props: {
                        subject: id,
                        entries: More.possible([
                          visit.sees("NewNetworkIssue") && {
                            label: titles.NewNetworkIssue,
                            icon: "add",
                            href: telling,
                          },
                          {
                            name: "remove",
                            label: messages.common.remove,
                            icon: "delete",
                            isBad: true,
                            doubt: { question: catalog.question(name), consequence: catalog.consequence },
                          },
                        ]),
                      },
                    }),
                  ],
                }),
                ServerConnection(h, { key: id, props: { id, hostname, isBrief: true } }),
                Figures(h, [
                  [
                    titles.Services,
                    maxAccounts === null ? number(accounts) : own.ofAll(number(accounts), number(maxAccounts)),
                  ],
                  [
                    own.storage,
                    vitals === null || vitals.storage === null
                      ? null
                      : own.ofAll(size(vitals.storage.used), size(vitals.storage.size)),
                  ],
                  [own.load, vitals === null ? null : number(vitals.load)],
                  [own.running, vitals === null ? null : Moment(h, words, vitals.startedAt)],
                  [
                    own.failures,
                    failures > 0 && visit.sees("Health")
                      ? h.a.attr("href", StaffRoute.Health.href()).children(number(failures))
                      : number(failures),
                  ],
                  [own.maintenance, Option.isNone(planned) ? null : Moment(h, words, planned.value.startsAt)],
                ]),
                Beside(
                  h,
                  [
                    Part(
                      h,
                      { title: own.allocation },
                      AcceptSwitch(h, {
                        props: {
                          subject: { id, server: unchanged(server) },
                          id: `accepts-${id}`,
                          isOn: !server.disabled,
                          isOff: !visit.may("settings.change"),
                          label: own.accepts,
                          told: { on: own.accepting, off: own.refusing },
                        },
                      }),
                      Facts(h, [
                        [own.group, server.groupName],
                        [own.limit, maxAccounts === null ? own.noLimit : number(maxAccounts)],
                        [
                          own.monthlyCost,
                          server.monthlyCost === null || Option.isNone(currency)
                            ? null
                            : format.money({ amount: inDefault(server.monthlyCost), currency: currency.value }),
                        ],
                        [own.location, server.location],
                        [
                          texts.comparison.differences,
                          server.comparison === null ? null : number(server.comparison.differences),
                        ],
                      ]),
                    ),
                    Part(
                      h,
                      { title: own.access, more: ConnectionState(h, { props: { id } }) },
                      Facts(h, [
                        [own.panel, moduleName(module, words.naming)],
                        [own.hostname, hostname],
                        [
                          own.port,
                          server.port === null
                            ? Option.getOrNull(Option.map(panel, ({ port }) => `${port}`))
                            : `${server.port}`,
                        ],
                        [own.username, server.username],
                        [secret === undefined ? own.access : translate(secret.label), own.stored],
                        [
                          own.certificate,
                          server.verified ? own.valid : fingerprint === null ? own.unproven : h.code(fingerprint),
                        ],
                      ]),
                    ),
                    Part(
                      h,
                      { title: own.forCustomers },
                      Facts(h, [
                        [setup.name, server.publicName],
                        [own.ip, ip],
                        [
                          own.nameservers,
                          Array.isReadonlyArrayEmpty(nameservers)
                            ? null
                            : h.div.children(...Array.map(nameservers, (host) => h.div.key(host).children(host))),
                        ],
                      ]),
                    ),
                    NotesAbout(h, { props: { about: { _tag: "Server", id } } }),
                  ],
                  ServerDay(h, words, texts, systems),
                  visit.may("reports.servers") && ServerIncome(h, { key: "income", props: { id } }),
                  visit.may("reports.usage") && ServerStorage(h, { key: "storage", props: { id } }),
                ),
                Array.isReadonlyArrayNonEmpty(issues) &&
                  Part(
                    h,
                    { title: titles.NetworkIssues },
                    Table(h, words, {
                      rows: issues,
                      key: (issue) => issue.id,
                      columns: [
                        {
                          name: own.issue,
                          cell: (issue) =>
                            visit.sees("NetworkIssue")
                              ? h.a
                                  .attr("href", StaffRoute.NetworkIssue.href({ params: { id: issue.id } }))
                                  .children(translate(issue.title))
                              : translate(issue.title),
                        },
                        {
                          name: texts.connections.type,
                          isShort: true,
                          cell: ({ kind }) => messages.vocabulary.issueKind[kind],
                        },
                        { name: own.begin, cell: ({ startsAt }) => Moment(h, words, startsAt) },
                        {
                          name: own.lasted,
                          isNumber: true,
                          cell: ({ endsAt, phase, startsAt }) =>
                            phase === "current"
                              ? own.ongoing
                              : endsAt === null
                                ? "–"
                                : format.duration(DateTime.distance(startsAt, endsAt)),
                        },
                      ],
                    }),
                  ),
                Front(h, {
                  props: { name: "form", title: search.form === undefined ? null : own.edit },
                  slots: {
                    form:
                      search.form === undefined
                        ? null
                        : EditForm(h, {
                            props: { subject: id, initial: filled(server) },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) => EditInputs(h, words, texts, form, panel, currency, back),
                          }),
                  },
                }),
              ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      Close.layer,
      GetServer.layer,
      GetServerState.layer,
      ListPanels.layer,
      RemoveServer.layer,
      EditServer.layer,
    ]),
  );
