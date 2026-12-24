/** A service that its panel could not set up: how that went, another try, and what else has failed at the same server. */
import { Array, Duration, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { Check } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures, Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { FailureId, ServerId, ServiceId } from "#domain/Ids";
import { RetryInput } from "#domain/Logs";
import { type FailedSetup, type ServicePlaces, SetupInput, StaffServiceView } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, OrderLink, type Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { workName } from "../logs/TroubleText.ts";
import { ServerConnection } from "../setup/ServerConnection.ts";
import { AnswerBadge, GetServer } from "../setup/ServerForm.ts";
import { ListPlaces } from "./ServiceFields.ts";

class CreateAgain extends UiHttpApi.CommandService<CreateAgain>()("staff/CreateServiceAgain", {
  ...commands,
  group: "staffServices",
  endpoint: "createAgain",
}) {}
class CreatedByHand extends UiHttpApi.CommandService<CreatedByHand>()("staff/ServiceCreatedByHand", {
  ...commands,
  group: "staffServices",
  endpoint: "createdByHand",
}) {}
class ListFailuresAt extends UiHttpApi.QueryService<ListFailuresAt>()("staff/ListFailuresAt", {
  ...queries,
  group: "logs",
  endpoint: "failures",
}) {}
class RetrySome extends UiHttpApi.CommandService<RetrySome>()("staff/RetrySomeFailures", {
  ...commands,
  group: "logs",
  endpoint: "retryAll",
}) {}

/** Takes the service as set up, as somebody has made its account. */
export const ByHandButton = Action.make("ByHandButton", ServiceId, {
  command: CreatedByHand,
  needs: "services.commands",
  args: (id) => ({ params: { id } }),
}).pipe(Component.provide(CreatedByHand.layer));

const AgainForm = Form.about("SetupAgainForm", ServiceId, {
  input: SetupInput,
  command: CreateAgain,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});

const RetrySomeButton = Action.make("RetrySomeButton", RetryInput, {
  command: RetrySome,
  needs: "settings.change",
  args: (payload) => ({ payload }),
});

/** What one wants to know first about it. */
export const FailedFigures = <M>(
  h: Html.H<M>,
  { texts, visit, words }: { readonly texts: StaffTexts; readonly visit: Reader; readonly words: Wording },
  { customer, order, server, serverId }: StaffServiceView,
  { attempts, triedAt }: FailedSetup,
) => {
  const { titles } = texts;
  const own = texts.sales.service.failed;
  const hostname = server === null ? null : words.format.host(server.hostname);
  return Figures(h, [
    [titles.Customer, CustomerLink(h, words, visit, customer)],
    [titles.Order, order === null ? null : OrderLink(h, visit, order)],
    [
      titles.Server,
      serverId !== null && visit.sees("Server")
        ? h.a.attr("href", StaffRoute.Server.href({ params: { id: serverId } })).children(hostname)
        : hostname,
    ],
    [own.attempts, attempts === 0 ? null : words.format.number(attempts)],
    [own.last, Moment(h, words, triedAt)],
  ]);
};

/** The attempts so far, and a form for the next one. */
export const Attempts = Html.component({
  name: "SetupAttempts",
  props: Schema.Struct({ service: StaffServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { places: { query: ListPlaces, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { sales, titles } = texts;
      const own = sales.service;
      const { failedSetup, id, panel, serverId, username } = h.props.service;

      const attempted = ({ attempts, latest }: FailedSetup) =>
        Part(
          h,
          {
            title: own.failed.attempts,
            more:
              attempts > latest.length && visit.sees("ModuleCalls")
                ? h.a
                    .attr("href", StaffRoute.ModuleCalls.href({ search: { about: id, only: "failed" } }))
                    .children(own.failed.all(words.format.number(attempts)))
                : null,
          },
          Table(h, words, {
            rows: latest,
            key: (attempt) => attempt.id,
            empty: { add: null },
            columns: [
              { name: texts.logs.when, cell: ({ createdAt }) => Moment(h, words, createdAt) },
              {
                name: titles.Server,
                cell: ({ server }) =>
                  server === null
                    ? null
                    : visit.sees("Server")
                      ? h.a.attr("href", StaffRoute.Server.href({ params: { id: server.id } })).children(server.name)
                      : server.name,
              },
              { name: own.failed.answer, cell: ({ detail }) => h.span.class("late").children(detail) },
              {
                name: own.failed.took,
                isNumber: true,
                cell: ({ took }) => (took === null ? null : words.format.duration(Duration.millis(took))),
              },
            ],
          }),
        );

      const trying = ({ servers }: ServicePlaces) =>
        AgainForm(h, {
          props: { subject: id, initial: { serverId, username } },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const mayName = visit.may("services.passwords");
            return fields.form(
              fields.optionalSelect(fields.cell("serverId"), {
                label: titles.Server,
                none: own.failed.next,
                options: Array.flatMap(servers, ({ id: value, module, name }) =>
                  module === panel ? [{ value, label: name }] : [],
                ),
              }),
              mayName && fields.text(fields.cell("username"), { label: sales.username, hint: own.failed.usernameHint }),
              mayName &&
                fields.secret(fields.cell("password"), {
                  label: own.storedPassword,
                  isStored: h.props.service.hasPassword,
                }),
              fields.submit(words.messages.common.retry),
            );
          },
        });

      return h.div
        .class("stack stack-l")
        .children(
          failedSetup !== null && Array.isReadonlyArrayNonEmpty(failedSetup.latest) && attempted(failedSetup),
          visit.may("services.commands") &&
            panel !== null &&
            Part(h, { title: own.create }, Loaded(h, words, h.queries.places, trying)),
        );
    },
  })
  .pipe(Component.provide([ListPlaces.layer, CreateAgain.layer]));

const Message = UiSchema.TaggedEnum({ Tested: {}, Ticked: { id: FailureId, isChosen: Schema.Boolean } });

/** How the server is that did not do it, and what else it has not done. */
export const AtServer = Html.component({
  name: "FailedAtServer",
  props: Schema.Struct({ id: ServerId }),
  model: Schema.Struct({
    isTested: Schema.Boolean,
    /** What is not to be done again. All else is, as it was one server that was away. */
    left: Schema.Array(FailureId),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    server: {
      query: GetServer,
      args: ({ props: { id }, reads: { visit } }) => (visit.sees("Server") ? { params: { id } } : undefined),
    },
    failures: {
      query: ListFailuresAt,
      args: ({ props: { id }, reads: { visit } }) => (visit.sees("Failures") ? { query: { serverId: id } } : undefined),
    },
  },
})
  .make({
    init: () => ({ isTested: false, left: [] }),
    update: {
      Tested: ({ model }) => ({ ...model, isTested: true }),
      Ticked: ({ model }, { id, isChosen }) => ({
        ...model,
        left: isChosen ? Array.filter(model.left, (each) => each !== id) : [...model.left, id],
      }),
    },
    view: (h, { isTested, left }) => {
      const { texts, visit, words } = h.reads;
      const { failed } = texts.sales.service;
      const { serverCheck } = words.messages.vocabulary;
      const { id } = h.props;
      return h.div.class("stack stack-l").children(
        visit.sees("Server") &&
          Part(
            h,
            {
              title: texts.titles.Server,
              more: isTested ? null : Button(h, { label: failed.test, onPress: Message.Tested() }),
            },
            Loaded(h, words, h.queries.server, ({ answers, fingerprint, hostname, name }) =>
              h.div
                .class("stack")
                .children(
                  Facts(h, [
                    [texts.setup.name, h.a.attr("href", StaffRoute.Server.href({ params: { id } })).children(name)],
                    [texts.setup.servers.hostname, words.format.host(hostname)],
                    ...Array.map(
                      answers,
                      (answer) => [serverCheck[answer.check], AnswerBadge(h, texts, answer)] as const,
                    ),
                  ]),
                  isTested && ServerConnection(h, { props: { id, hostname, fingerprint } }),
                ),
            ),
          ),
        visit.sees("Failures") &&
          Loaded(h, words, h.queries.failures, ({ entries }) => {
            const chosen = Array.filter(
              Array.map(entries, (entry) => entry.id),
              (each) => !Array.contains(left, each),
            );
            // One alone is the service itself.
            return h.div.children(
              entries.length > 1 &&
                Part(
                  h,
                  {
                    title: failed.work,
                    more:
                      Array.isReadonlyArrayNonEmpty(chosen) &&
                      RetrySomeButton(h, {
                        props: {
                          subject: { ids: chosen },
                          label: failed.some(words.format.number(chosen.length)),
                        },
                      }),
                  },
                  h.ul.class("lines").children(
                    ...Array.map(entries, (entry) =>
                      h.li.key(entry.id).children(
                        Check(h, {
                          label: workName({ texts, words }, entry),
                          about: words.format.instant(entry.createdAt),
                          isChecked: !Array.contains(left, entry.id),
                          isOff: !visit.may("settings.change"),
                          onToggle: (isChosen) => Message.Ticked({ id: entry.id, isChosen }),
                        }),
                      ),
                    ),
                  ),
                ),
            );
          }),
      );
    },
  })
  .pipe(Component.provide([GetServer.layer, ListFailuresAt.layer, RetrySome.layer]));
