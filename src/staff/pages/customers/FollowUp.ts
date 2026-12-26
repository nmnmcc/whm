/** A mail that goes out by itself: when and to whom, who gets it next, and what became of those that went out. */
import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Loaded, LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { daysAhead, type FollowUpMail, FollowUpState, type PlannedMail, topics } from "#domain/FollowUps";
import { FollowUpId, MailId } from "#domain/Ids";
import { Line } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { CustomerLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { conditionLayers, CustomerFacts, GetChoices, serviceFacts } from "./Conditions.ts";
import { GetFollowUp } from "./FollowUpForm.ts";
import { ReceiptBadge } from "./Progress.ts";
import { Written } from "./Writing.ts";

const group = "followUps";

class GetPlan extends UiHttpApi.QueryService<GetPlan>()("staff/GetFollowUpPlan", {
  ...queries,
  group,
  endpoint: "plan",
}) {}
class ListMails extends UiHttpApi.QueryService<ListMails>()("staff/ListFollowUpMails", {
  ...queries,
  group,
  endpoint: "mails",
}) {}
class TurnFollowUp extends UiHttpApi.CommandService<TurnFollowUp>()("staff/TurnFollowUp", {
  ...commands,
  group,
  endpoint: "turn",
}) {}
class SkipMail extends UiHttpApi.CommandService<SkipMail>()("staff/SkipFollowUpMail", {
  ...commands,
  group,
  endpoint: "skip",
}) {}
class RestoreMail extends UiHttpApi.CommandService<RestoreMail>()("staff/RestoreFollowUpMail", {
  ...commands,
  group,
  endpoint: "restore",
}) {}
class RemoveFollowUp extends UiHttpApi.CommandService<RemoveFollowUp>()("staff/RemoveFollowUp", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

const TurnButton = Action.make("TurnButton", Schema.Struct({ id: FollowUpId, enabled: Schema.Boolean }), {
  command: TurnFollowUp,
  args: ({ enabled, id }) => ({ params: { id }, payload: { enabled } }),
});
const SkipButton = Action.make("SkipButton", Schema.Struct({ id: FollowUpId, event: Line }), {
  command: SkipMail,
  args: ({ event, id }) => ({ params: { id }, payload: { event } }),
});
const RestoreButton = Action.make("RestoreButton", Schema.Struct({ id: FollowUpId, mail: MailId }), {
  command: RestoreMail,
  args: (params) => ({ params }),
});
const Menu = More.make("FollowUpMenu", FollowUpId, {
  remove: More.doing({
    command: RemoveFollowUp,
    args: (id: FollowUpId) => ({ params: { id } }),
    backTo: () => StaffRoute.Mailings.href(),
    needs: "customers.delete",
  }),
});

type Row =
  | { readonly _tag: "Planned"; readonly mail: PlannedMail }
  | { readonly _tag: "Past"; readonly mail: FollowUpMail };

const noPlan = { mails: [], number: 0 } as const;
const noMails = { entries: [], isLast: true } as const;

export const FollowUp = Html.component({
  name: "FollowUp",
  props: Schema.Struct({ route: StaffRoute.subset(["FollowUp"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    followUp: { query: GetFollowUp, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
    plan: { query: GetPlan, args: ({ props: { route } }) => ({ params: route.params }) },
    mails: {
      query: ListMails,
      args: ({ props: { route } }) => {
        const { state, ...search } = route.search;
        return state === "planned"
          ? undefined
          : { params: route.params, query: { ...search, ...(state === undefined ? {} : { state }) } };
      },
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { campaigns, customers, setup, titles } = texts;
      const own = campaigns.followUps;
      const { format } = words;
      const { route } = h.props;
      const { before, only, state } = route.search;
      const { id } = route.params;
      const mayChange = visit.may("customers.change");
      const today = format.dayOf(words.openedAt);
      const at = (search: typeof route.search) => StaffRoute.FollowUp.href({ params: { id }, search });
      const some = (number: number) => (number === 0 ? null : format.number(number));

      const view = (label: string, number: number, search: typeof route.search, isCurrent: boolean) => ({
        label,
        count: format.number(number),
        href: at(search),
        isCurrent,
      });

      const stateOf = (row: Row) => {
        if (row._tag === "Planned") return Status(h, "quiet", own.planned);
        const { customer, mailId, passedOver, state: became } = row.mail;
        const badge = ReceiptBadge(h, texts, became);
        return mailId === null
          ? h.div(
              badge,
              passedOver !== null &&
                h.div
                  .class("faint small")
                  .children(passedOver === "staff" ? campaigns.excluded : campaigns.skips.quarter),
            )
          : h.a
              .attr("href", StaffRoute.CustomerMail.href({ params: { id: customer.id, mail: mailId } }))
              .children(badge);
      };
      /** What can be done about a mail whose day has not passed. */
      const actionOf = (row: Row) =>
        row._tag === "Planned"
          ? SkipButton(h, {
              key: row.mail.event,
              props: { subject: { id, event: row.mail.event }, label: own.skip, look: "text" },
            })
          : row.mail.passedOver === "staff" && row.mail.on >= today
            ? RestoreButton(h, {
                key: row.mail.id,
                props: { subject: { id, mail: row.mail.id }, label: campaigns.takeIn, look: "text" },
              })
            : null;

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ followUp: h.queries.followUp, choices: h.queries.choices, plan: h.queries.plan }),
        ({ choices, followUp, plan }) => {
          const { answered, conditions, enabled, progress } = followUp;
          const { moment } = conditions;
          const past = Array.reduce(FollowUpState.literals, 0, (sum, each) => sum + progress[each]);
          const [next] = plan.mails;
          const isAboutService = topics[moment._tag] === "Service";
          // What is planned stands before all that was, which goes on for many pages.
          const planned = (state === undefined && only === undefined && before === undefined) || state === "planned";
          const shown = planned ? plan : noPlan;

          const mails = Part(
            h,
            { title: campaigns.recipients },
            Views(h, campaigns.recipients, [
              view(campaigns.views.all, plan.number + past, {}, state === undefined && only === undefined),
              view(own.planned, plan.number, { state: "planned" }, state === "planned"),
              ...(answered === 0 && only === undefined
                ? []
                : [view(campaigns.reactions.answered, answered, { only: "answered" }, only === "answered")]),
              // Only what there is, and what one has come for.
              ...Array.flatMap(FollowUpState.literals, (each) =>
                progress[each] === 0 && each !== state
                  ? []
                  : [view(campaigns.receipts[each], progress[each], { state: each }, state === each)],
              ),
            ]),
            Loaded(h, words, state === "planned" ? AsyncResult.success(noMails) : h.queries.mails, (page) => {
              const rows: ReadonlyArray<Row> = [
                ...Array.map(shown.mails, (mail): Row => ({ _tag: "Planned", mail })),
                ...Array.map(page.entries, (mail): Row => ({ _tag: "Past", mail })),
              ];
              return h.div.class("stack").children(
                Table(h, words, {
                  rows,
                  key: (row) => (row._tag === "Planned" ? row.mail.event : row.mail.id),
                  empty: { text: campaigns.nobody, add: null },
                  columns: [
                    {
                      name: campaigns.customer,
                      cell: ({ mail }) => CustomerLink(h, words, visit, mail.customer),
                    },
                    { name: own.day, isShort: true, cell: ({ mail }) => Day(h, words, mail.on) },
                    ...(isAboutService
                      ? [
                          {
                            name: titles.Service,
                            cell: ({ mail }: Row) =>
                              mail.service === null ? null : ServiceLink(h, words, visit, mail.service),
                          },
                        ]
                      : []),
                    { name: campaigns.state, isShort: true, cell: stateOf },
                    {
                      name: campaigns.answer,
                      isShort: true,
                      cell: (row) =>
                        row._tag === "Planned" || row.mail.answer === null
                          ? null
                          : h.a
                              .attr("href", StaffRoute.Ticket.href({ params: { id: row.mail.answer.id } }))
                              .children(row.mail.answer.number),
                    },
                    {
                      name: campaigns.error,
                      cell: (row) => (row._tag === "Planned" ? null : row.mail.error),
                    },
                    ...(mayChange ? [{ name: null, cell: actionOf }] : []),
                  ],
                }),
                shown.number > shown.mails.length &&
                  h.p.class("faint").children(own.further(format.count(shown.number - shown.mails.length))),
                Pager(h, words, before, nextOf(page), (more) =>
                  at({
                    ...(state === undefined ? {} : { state }),
                    ...(only === undefined ? {} : { only }),
                    ...more,
                  }),
                ),
              );
            }),
          );

          return Page(h, {
            props: { title: followUp.name },
            view: (page) =>
              Detail(
                h,
                {
                  title: page.title(h.h1),
                  state: enabled ? Status(h, "good", own.enabled) : Status(h, "quiet", own.off),
                  about: own.when[moment._tag](format.count(moment.days)),
                  actions: [
                    mayChange &&
                      LinkButton(h, {
                        label: words.messages.common.edit,
                        look: "main",
                        href: StaffRoute.EditFollowUp.href({ params: { id } }),
                      }),
                    mayChange &&
                      TurnButton(h, {
                        key: `${enabled}`,
                        props: {
                          subject: { id, enabled: !enabled },
                          label: enabled ? setup.mails.switchOff : setup.mails.switchOn,
                          look: "side",
                        },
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
                            doubt: { question: campaigns.question(followUp.name), consequence: own.consequence },
                          },
                        ],
                      },
                    }),
                  ],
                  figures: Figures(h, [
                    [own.next, next === undefined ? null : Day(h, words, next.on)],
                    [own.ahead(format.count(daysAhead)), enabled ? format.number(plan.number) : null],
                    [campaigns.receipts.sent, format.number(progress.sent)],
                    [campaigns.reactions.answered, some(answered)],
                    [campaigns.receipts.failed, some(progress.failed)],
                    [campaigns.receipts.returned, some(progress.returned)],
                    [own.since, enabled ? Day(h, words, followUp.since) : null],
                  ]),
                  across: mails,
                  aside: [
                    Part(
                      h,
                      { title: campaigns.conditions },
                      "of" in moment && Facts(h, serviceFacts(words, texts, moment.of, choices)),
                      CustomerFacts(h, words, texts, conditions.customers, choices),
                      followUp.isMarketing && h.p(customers.mailing.marketingHint),
                    ),
                  ],
                },
                Part(h, { title: campaigns.mail }, ...Written(h, followUp.draft)),
              ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      GetFollowUp.layer,
      GetPlan.layer,
      ListMails.layer,
      TurnFollowUp.layer,
      SkipMail.layer,
      RestoreMail.layer,
      RemoveFollowUp.layer,
      ...conditionLayers,
    ]),
  );
