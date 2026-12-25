/** One account at a payment provider, a registrar, a tax authority or an access point: how it does, and what it is told. */
import { Array, Duration, Option, Predicate, Redacted, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head } from "#components/Record";
import { Day, Facts, Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { gathered } from "#domain/Completed";
import type { AccountStanding, Connection as Which } from "#domain/Connections";
import { TimelineEntry } from "#domain/Logs";
import {
  AccountKind,
  type AccountView,
  type Field,
  FormerFor,
  ModuleName,
  type ModuleSettings,
  notificationsPath,
  Secret,
  SecretInput,
} from "#domain/Modules";
import { addressIn } from "#domain/Site";

import { commands, queries } from "../../Client.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListTimeline } from "../logs/LogParts.ts";
import { AccountForm } from "./AccountForm.ts";
import { LastDays, State } from "./ConnectionParts.ts";
import { ConnectionTest } from "./ConnectionTest.ts";

class GetAccount extends UiHttpApi.QueryService<GetAccount>()("staff/GetAccount", {
  ...queries,
  group: "connections",
  endpoint: "account",
}) {}
class ReplaceSecret extends UiHttpApi.CommandService<ReplaceSecret>()("staff/ReplaceSecret", {
  ...commands,
  group: "connections",
  endpoint: "replaceSecret",
}) {}

const SecretForm = Form.about(
  "SecretForm",
  Schema.Struct({ kind: AccountKind, name: ModuleName, setting: Schema.String }),
  {
    input: gathered(Schema.Struct({ ...SecretInput.fields, value: Schema.optionalKey(Secret) }), SecretInput),
    command: ReplaceSecret,
    args: (payload, params) => ({ params, payload }),
  },
);

/** How many of the last calls the page shows. */
const callsShown = 10;

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Connection: address } = Router.navigable(StaffRoute);

/** What a setting is, as somebody reads it. A secret is among the credentials. */
const settingText = (
  { format, messages: { common }, translate }: Wording,
  { choices, input }: Field,
  value: ModuleSettings[string],
): string | null => {
  if (value === null || Redacted.isRedacted(value) || input._tag === "Secret") return null;
  if (Predicate.isBoolean(value)) return value ? common.yes : common.no;
  if (Predicate.isNumber(value)) return format.number(value);
  if (!Predicate.isString(value)) return translate(value);
  const choice = choices[value];
  return choice === undefined ? value : translate(choice);
};

export const Connection = Html.component({
  name: "Connection",
  props: Schema.Struct({ route: StaffRoute.subset(["Connection"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    account: { query: GetAccount, args: ({ props: { route } }) => ({ params: route.params }) },
    calls: {
      query: ListTimeline,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Log") ? { query: { kind: "Call" as const, module: route.params.name } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { connections: own, logs, setup } = texts;
      const { format, messages, translate } = words;
      const { params, search } = h.props.route;
      const { kind, name } = params;
      const here = StaffRoute.Connection.href({ params });
      const which: Which = { _tag: "Module", kind, name };
      const took = (millis: number) => format.duration(Duration.millis(millis));

      const form = (account: AccountView) =>
        AccountForm(h, {
          props: {
            kind,
            account,
            notifications: account.notifications,
            back: account.settings === null ? StaffRoute.NewConnection.href() : here,
          },
          onEmit: { Saved: () => Message.Saved() },
        });

      const figures = ({ isTest }: AccountView, { succeededAt, today, took: average }: AccountStanding) =>
        Figures(h, [
          [own.succeededAt, succeededAt === null ? "–" : Moment(h, words, succeededAt)],
          [own.callsToday, format.number(today.calls)],
          [own.unanswered, format.number(today.unanswered)],
          [own.averageTime, average === null ? "–" : took(average)],
          [own.mode, isTest === null ? null : isTest ? own.modes.test : own.modes.live],
        ]);

      const lastTest = ({ test }: AccountStanding) =>
        h.section
          .class("card stack")
          .children(
            h.div
              .class("row-apart")
              .children(
                h.h2(own.lastTest),
                test !== null && h.span.class("faint small").children(Moment(h, words, test.at)),
              ),
            test === null
              ? h.p.class("faint").children(own.untested)
              : h.div
                  .class("row-apart")
                  .children(
                    test.trouble === null ? Status(h, "good", own.passed) : Status(h, "bad", test.trouble),
                    h.span.class("faint small").children(took(test.took)),
                  ),
          );

      const configuration = ({ fields, notifications, settings }: AccountView) => {
        const told = Array.flatMap(fields, (field) => {
          const { label, name: setting, occasion } = field;
          const value = settings?.[setting];
          if (value === undefined || (occasion !== null && settings?.[occasion.setting] !== occasion.is)) return [];
          const text = settingText(words, field, value);
          return [[translate(label), text] as const];
        });
        return h.section.class("card stack").children(
          h.h2(own.configuration),
          Facts(h, [
            ...told,
            [
              own.noticesTo,
              notifications === null
                ? null
                : Copyable(h, {
                    key: "notices",
                    props: { text: addressIn(visit.site, notificationsPath(name)) },
                  }),
            ],
          ]),
          kind === "gateway" &&
            h.p(h.a.attr("href", StaffRoute.Ways.href({ search: { edit: name } })).children(texts.titles.Ways)),
          kind === "registrar" && h.p(h.a.attr("href", StaffRoute.Extensions.href()).children(texts.titles.Extensions)),
        );
      };

      const labelOf = ({ fields }: AccountView, setting: string): string =>
        Option.match(
          Array.findFirst(fields, (field) => field.name === setting),
          { onNone: () => setting, onSome: ({ label }) => translate(label) },
        );

      const credentials = (account: AccountView, { formerUntil, secrets }: AccountStanding) =>
        Array.isReadonlyArrayNonEmpty(secrets) &&
        h.section.class("stack").children(
          h.h2(own.secrets),
          formerUntil !== null && h.p.class("notice").children(own.formerUntil(format.instant(formerUntil))),
          Table(h, words, {
            rows: secrets,
            key: (secret) => secret.name,
            empty: { add: null },
            columns: [
              { name: setup.name, cell: (secret) => labelOf(account, secret.name) },
              {
                name: own.changedAt,
                cell: ({ changedAt }) => (changedAt === null ? "–" : Day(h, words, format.dayOf(changedAt))),
              },
              { name: own.changedBy, cell: ({ changedBy }) => changedBy ?? "–" },
              {
                name: null,
                isShort: true,
                cell: (secret) =>
                  Opening(h, {
                    key: secret.name,
                    props: {
                      label: own.replace,
                      href: StaffRoute.Connection.href({ params, search: { secret: secret.name } }),
                      look: "text",
                    },
                  }),
              },
            ],
          }),
        );

      const calls = () =>
        h.section.class("stack").children(
          h.div
            .class("row-apart")
            .children(
              h.h2(own.calls),
              h.a
                .attr("href", StaffRoute.Log.href({ search: { kind: "Call", module: name } }))
                .children(messages.common.all),
            ),
          Loaded(h, words, h.queries.calls, ({ entries }) => {
            const last = Array.take(Array.filter(entries, TimelineEntry.guards.Call), callsShown);
            return Table(h, words, {
              rows: last,
              key: ({ id }) => id,
              empty: { text: own.noCalls, add: null },
              columns: [
                { name: logs.when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
                {
                  name: logs.calls.action,
                  cell: ({ action, id }) =>
                    h.a.attr("href", StaffRoute.LogEntry.href({ params: { id } })).children(action),
                },
                {
                  name: texts.titles.Customer,
                  cell: ({ customer }) => (customer === null ? null : CustomerLink(h, words, visit, customer)),
                },
                {
                  name: logs.calls.result,
                  cell: ({ failed }) =>
                    failed ? Status(h, "bad", logs.calls.failed) : Status(h, "good", logs.calls.succeeded),
                },
                {
                  name: logs.calls.took,
                  isNumber: true,
                  cell: (call) => (call.took === null ? "–" : took(call.took)),
                },
              ],
            });
          }),
        );

      const exchange = (account: AccountView, setting: string) =>
        SecretForm(h, {
          key: setting,
          props: { subject: { ...params, setting }, initial: { former: "now" } },
          onEmit: { Sent: () => Message.Saved() },
          view: (sent) => {
            const fields = Fields.of(h, words, sent);
            const lines = Array.some(
              account.fields,
              ({ input, name: one }) => one === setting && input._tag === "Secret" && input.lines,
            );
            return fields.form(
              (lines ? fields.secretArea : fields.secret)(fields.cell("value"), {
                label: own.newSecret,
                isStored: false,
              }),
              // Only what a provider signs by itself can still be under way.
              account.notifications !== null &&
                fields.select(fields.cell("former"), {
                  label: own.former.label,
                  options: Array.map(FormerFor.literals, (span) => ({ value: span, label: own.former[span] })),
                }),
              fields.finish(own.replace, here),
            );
          },
        });

      return LoadedPage(h, words, h.queries.account, ({ account, standing }) => {
        const label = translate(account.label);
        const secret = standing === null ? undefined : search.secret;
        return Page(h, {
          props: { title: label },
          view: (page) =>
            standing === null
              ? h.section
                  .key("new")
                  .class("stack stack-l")
                  .children(Head(h, { title: page.title(h.h1), about: translate(account.about) }), form(account))
              : h.section
                  .key("set up")
                  .class("stack stack-l")
                  .children(
                    Head(h, {
                      title: page.title(h.h1),
                      state: State(h, texts, standing),
                      actions: [
                        ConnectionTest(h, { props: { connection: which, name: label, look: "main" } }),
                        Opening(h, {
                          props: {
                            label: messages.common.edit,
                            href: StaffRoute.Connection.href({ params, search: { edit: "yes" } }),
                          },
                        }),
                      ],
                    }),
                    figures(account, standing),
                    LastDays(h, words, texts, standing.days),
                    h.div.class("columns columns-l").children(lastTest(standing), configuration(account)),
                    credentials(account, standing),
                    visit.sees("Log") && calls(),
                    Front(h, {
                      props: { title: search.edit === undefined ? null : label, name: "edit" },
                      slots: { form: search.edit === undefined ? null : form(account) },
                    }),
                    Front(h, {
                      props: {
                        title: secret === undefined ? null : own.replacing(labelOf(account, secret)),
                        name: "secret",
                      },
                      slots: { form: secret === undefined ? null : exchange(account, secret) },
                    }),
                  ),
        });
      });
    },
  })
  .pipe(Component.provide([GetAccount.layer, ListTimeline.layer, ReplaceSecret.layer]));
