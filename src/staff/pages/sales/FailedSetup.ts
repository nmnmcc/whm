/** A service that its panel could not set up: how that went, another try, and what else has failed at the same server. */
import { Array, Duration, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Check } from "#components/Control";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Figures, Part } from "#components/Record";
import { Facts, Moment } from "#components/Show";
import { InvoiceBadge, OrderBadge } from "#components/Status";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { FailureId, ServerId, ServiceId } from "#domain/Ids";
import { ByHandInput, type FailedSetup, SetupInput, StaffServiceView } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, OrderLink, type Reader } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RetrySomeButton } from "../logs/Retry.ts";
import { workName } from "../logs/TroubleText.ts";
import { ServerConnection } from "../setup/ServerConnection.ts";
import { AnswerBadge, GetServer } from "../setup/ServerForm.ts";
import { mailTo } from "./EndingService.ts";
import { GetCourse } from "./GetService.ts";
import { AccountPlaceFields, ListPlaces } from "./ServiceFields.ts";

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
/** The order as it is when somebody looks, and not as another page has read it. */
class GetOrderNow extends UiHttpApi.QueryService<GetOrderNow>()("staff/GetOrderNow", {
  ...queries,
  group: "staffOrders",
  endpoint: "get",
}) {}
class ListFailuresAt extends UiHttpApi.QueryService<ListFailuresAt>()("staff/ListFailuresAt", {
  ...queries,
  group: "logs",
  endpoint: "failures",
}) {}

/** The failure is gone after either of them, and whoever has begun at its page goes on at the service. */
const backTo = (id: ServiceId) => StaffRoute.Service.href({ params: { id } });

const ByHandForm = Form.about("ByHandForm", ServiceId, {
  input: ByHandInput,
  command: CreatedByHand,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo,
});
const filledByHand = Form.filled(ByHandInput);

const AgainForm = Form.about("SetupAgainForm", ServiceId, {
  input: SetupInput,
  command: CreateAgain,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo,
});

const filledAgain = Form.filled(SetupInput);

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

/** Who gets the mail once it is set up. */
const Welcomed = Html.component({
  name: "Welcomed",
  props: Schema.Struct({ id: ServiceId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { course: { query: GetCourse, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return Loaded(h, words, h.queries.course, ({ readers }) =>
        Effects(h, words, [mailTo(words, texts.frame.consequences.mails, readers?.all ?? [])]),
      );
    },
  })
  .pipe(Component.provide([GetCourse.layer]));

/** How everything stands now that has to be right before it is tried again. */
const SetupStates = Html.component({
  name: "SetupStates",
  props: Schema.Struct({ service: StaffServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    order: {
      query: GetOrderNow,
      args: ({ props: { service }, reads: { visit } }) =>
        service.order !== null && visit.sees("Order") ? { params: { id: service.order.id } } : undefined,
    },
    server: {
      query: GetServer,
      args: ({ props: { service }, reads: { visit } }) =>
        service.serverId !== null && visit.sees("Server") ? { params: { id: service.serverId } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { serverPart } = words.messages.vocabulary;
      const order = Option.getOrNull(AsyncResult.value(h.queries.order));
      const server = Option.getOrNull(AsyncResult.value(h.queries.server));
      return h.section
        .class("stack")
        .children(
          h.h3(texts.setup.state),
          Facts(h, [
            ...(order === null
              ? []
              : [
                  ...(order.invoice === null
                    ? []
                    : [[texts.titles.Invoice, InvoiceBadge(h, words, order.invoice.status)] as const]),
                  [texts.titles.Order, OrderBadge(h, words, order.status)] as const,
                ]),
            ...(server === null
              ? []
              : Array.map(
                  server.answers,
                  (answer) =>
                    [
                      texts.health.health.at(server.name, serverPart[answer.check]),
                      AnswerBadge(h, texts, answer),
                    ] as const,
                )),
          ]),
        );
    },
  })
  .pipe(Component.provide([GetOrderNow.layer, GetServer.layer]));

/** Whoever ordered it without a mail does not have to think of that again. */
const isWelcomed = ({ failedSetup }: StaffServiceView) => failedSetup?.isWelcomed ?? true;

/** Tries it once more, with what staff correct. */
export const SetupAgain = Html.component({
  name: "SetupAgain",
  props: Schema.Struct({ service: StaffServiceView, back: Schema.String }),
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
      const { billing, sales, titles } = texts;
      const own = sales.service;
      const { back, service } = h.props;
      const { account, domain, id, panel, parent, serverId, username } = service;
      return Loaded(h, words, h.queries.places, ({ servers }) =>
        AgainForm(h, {
          props: {
            subject: id,
            initial: filledAgain({
              serverId,
              packageName: account?.packageName ?? null,
              username,
              domain,
              isMailed: isWelcomed(service),
            }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const mayName = visit.may("services.passwords");
            const named = fields.cell("domain");
            const isMailed = fields.cell("isMailed");
            const { value: whole } = form.whole;
            const place = AccountPlaceFields(texts, fields, {
              cell: {
                ...form.whole,
                value: { serverId: whole.serverId, packageName: whole.packageName ?? null },
                set: (chosen) => form.whole.set({ ...whole, ...chosen }),
              },
              servers: Array.filter(servers, ({ module }) => module === panel),
              account,
              next: null,
              none: own.failed.next,
            });
            const short = [
              place.server,
              place.packageName,
              // An add-on has the domain of its service.
              parent === null &&
                fields.optionalText({ ...named, value: named.value ?? null }, { label: titles.Domain }),
              mayName && fields.text(fields.cell("username"), { label: sales.username, hint: own.failed.usernameHint }),
              mayName &&
                fields.secret(fields.cell("password"), { label: own.storedPassword, isStored: service.hasPassword }),
            ];
            return fields.form(
              h.div.class("form-pairs").children(h.div.class("stack").children(...short)),
              SetupStates(h, { props: { service } }),
              fields.checkbox({ ...isMailed, value: isMailed.value === true }, { label: billing.refunding.notify }),
              isMailed.value === true && Welcomed(h, { props: { id } }),
              fields.finish(words.messages.common.retry, back),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ListPlaces.layer, CreateAgain.layer]));

/** Takes it as set up, as somebody has made its account at the panel. */
export const ByHand = Html.component({
  name: "ByHand",
  props: Schema.Struct({ service: StaffServiceView, back: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billing, sales, titles } = texts;
      const own = sales.service;
      const { back, service } = h.props;
      const { domain, id, nextDue, parent, username } = service;
      return ByHandForm(h, {
        props: {
          subject: id,
          initial: filledByHand({
            username,
            domain,
            note: "",
            isMailed: isWelcomed(service),
            ...(nextDue === null ? {} : { nextDue }),
          }),
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const due = fields.cell("nextDue");
          const isMailed = fields.cell("isMailed");
          const short = [
            visit.may("services.passwords") && fields.text(fields.cell("username"), { label: sales.username }),
            parent === null && fields.optionalText(fields.cell("domain"), { label: titles.Domain }),
            nextDue !== null && fields.day({ ...due, value: due.value ?? "" }, { label: sales.nextDue }),
            fields.text(fields.cell("note"), { label: texts.logs.failures.note }),
          ];
          return fields.form(
            h.p.class("faint small").children(own.failed.byHandConsequence),
            h.div.class("form-pairs").children(h.div.class("stack").children(...short)),
            fields.checkbox(isMailed, { label: billing.refunding.notify }),
            isMailed.value && Welcomed(h, { props: { id } }),
            fields.finish(own.failed.byHand, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([CreatedByHand.layer]));

/** The attempts so far, and a form for the next one. */
export const Attempts = Html.component({
  name: "SetupAttempts",
  props: Schema.Struct({ service: StaffServiceView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, visit, words } = h.reads;
    const { sales, titles } = texts;
    const own = sales.service;
    const { service } = h.props;
    const { failedSetup, id, panel } = service;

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

    return h.div
      .class("stack stack-l")
      .children(
        failedSetup !== null && Array.isReadonlyArrayNonEmpty(failedSetup.latest) && attempted(failedSetup),
        visit.may("services.commands") &&
          panel !== null &&
          Part(
            h,
            { title: own.create },
            SetupAgain(h, { props: { service, back: StaffRoute.Service.href({ params: { id } }) } }),
          ),
      );
  },
});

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
      args: ({ props: { id }, reads: { visit } }) => (visit.sees("Failure") ? { query: { serverId: id } } : undefined),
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
      const { serverPart } = words.messages.vocabulary;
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
                      (answer) => [serverPart[answer.check], AnswerBadge(h, texts, answer)] as const,
                    ),
                  ]),
                  isTested && ServerConnection(h, { props: { id, hostname, fingerprint } }),
                ),
            ),
          ),
        visit.sees("Failure") &&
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
  .pipe(Component.provide([GetServer.layer, ListFailuresAt.layer]));
