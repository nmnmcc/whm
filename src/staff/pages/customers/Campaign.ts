/** A campaign: whom it is for, what it says, and how far it has got. */
import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { Filter, FilterChoice } from "#components/Filter";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Facts, Moment, Pager } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Words } from "#components/Words";
import { CampaignStart, CampaignStep, ReceiptState, stepsFrom } from "#domain/Campaigns";
import { CampaignId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { GetCampaign } from "./CampaignForm.ts";
import { conditionLayers, CustomerFacts, Fit, GetChoices } from "./Conditions.ts";
import { CampaignBadge, ReceiptBadge } from "./Progress.ts";

const group = "campaigns";

class ListReceipts extends UiHttpApi.QueryService<ListReceipts>()("staff/ListReceipts", {
  ...queries,
  group,
  endpoint: "receipts",
  refetchInterval: "15 seconds",
}) {}
class StartCampaign extends UiHttpApi.CommandService<StartCampaign>()("staff/StartCampaign", {
  ...commands,
  group,
  endpoint: "start",
}) {}
class TakeStep extends UiHttpApi.CommandService<TakeStep>()("staff/TakeStep", {
  ...commands,
  group,
  endpoint: "step",
}) {}
class CopyCampaign extends UiHttpApi.CommandService<CopyCampaign>()("staff/CopyCampaign", {
  ...commands,
  group,
  endpoint: "copy",
}) {}
class RemoveCampaign extends UiHttpApi.CommandService<RemoveCampaign>()("staff/RemoveCampaign", {
  ...commands,
  group,
  endpoint: "remove",
}) {}

const StartForm = Form.about("StartForm", CampaignId, {
  input: CampaignStart,
  command: StartCampaign,
  args: (payload, id) => ({ params: { id }, payload }),
});
const Taken = Schema.Struct({ id: CampaignId, step: CampaignStep });
const StepButton = Action.make("StepButton", Taken, {
  command: TakeStep,
  args: ({ id, step }) => ({ params: { id }, payload: { step } }),
});
const CopyButton = Action.make("CopyButton", CampaignId, { command: CopyCampaign, args: (id) => ({ params: { id } }) });
const RemoveButton = Action.make("RemoveButton", CampaignId, {
  command: RemoveCampaign,
  args: (id) => ({ params: { id } }),
});

const { Campaign: address, Campaigns: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Copied: { id: CampaignId }, Removed: {} });

export const Campaign = Html.component({
  name: "Campaign",
  props: Schema.Struct({ route: StaffRoute.subset(["Campaign"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    campaign: { query: GetCampaign, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
    receipts: {
      query: ListReceipts,
      args: ({ props: { route } }) => ({ params: route.params, query: route.search }),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Copied: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
      Removed: ($) => $.run(list.push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns: own, customers } = texts;
      const { common } = words.messages;
      const { format } = words;
      const { before, state } = h.props.route.search;

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ campaign: h.queries.campaign, choices: h.queries.choices }),
        ({ campaign, choices }) => {
          const { id, progress, status } = campaign;
          const steps = Array.filter(
            CampaignStep.literals,
            (step) => Array.contains(stepsFrom[step], status) && (step !== "retry" || progress.failed > 0),
          );
          const isResting = status === "draft" || status === "sent" || status === "cancelled";
          const isChangeable = status === "draft" || status === "scheduled";

          const actions = h.div.class("row").children(
            ...Array.map(steps, (step) =>
              StepButton(h, {
                key: step,
                props: {
                  subject: { id, step },
                  label: own.steps[step],
                  ...(step === "cancel"
                    ? { doubt: { question: own.cancelQuestion, consequence: own.cancelConsequence } }
                    : {}),
                },
              }),
            ),
            isChangeable &&
              h.a
                .class("button")
                .attr("href", StaffRoute.EditCampaign.href({ params: { id } }))
                .children(common.edit),
            CopyButton(h, {
              props: { subject: id, label: own.copy },
              onEmit: { Done: ({ result }) => Message.Copied({ id: result }) },
            }),
            isResting &&
              RemoveButton(h, {
                props: {
                  subject: id,
                  label: common.remove,
                  look: "bad",
                  doubt: { question: own.question(campaign.name), consequence: own.consequence },
                },
                onEmit: { Done: () => Message.Removed() },
              }),
          );

          const starting = h.section.class("card stack").children(
            h.h2(own.start),
            Fit(h, { props: Struct.pick(campaign, ["conditions", "isMarketing"]) }),
            h.p(own.startHint),
            StartForm(h, {
              props: { subject: id, initial: { at: null } },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(
                  fields.optionalMoment(fields.cell("at"), { label: own.at, hint: own.atHint }),
                  fields.submit(own.begin),
                );
              },
            }),
          );

          const sum = progress.waiting + progress.ordered + progress.sent + progress.failed + progress.skipped;
          const receipts = h.section.class("stack").children(
            h.h2(own.progress),
            h.progress.attrs({
              max: `${sum}`,
              value: `${sum - progress.waiting}`,
              "aria-label": own.progress,
            }),
            Facts(
              h,
              // Only what there is, so that the counts are seen at a glance.
              Array.map(
                ReceiptState.literals,
                (each) => [own.receipts[each], progress[each] === 0 ? "" : format.number(progress[each])] as const,
              ),
            ),
            Filter(
              h,
              words,
              StaffRoute.Campaign.href({ params: { id } }),
              FilterChoice(h, words, {
                label: own.state,
                name: "state",
                value: state,
                options: Array.map(ReceiptState.literals, (value) => ({ value, label: own.receipts[value] })),
              }),
            ),
            Loaded(h, words, h.queries.receipts, (page) =>
              h.div.class("stack").children(
                Table(h, words, {
                  rows: page.entries,
                  key: (receipt) => receipt.id,
                  empty: own.nobody,
                  columns: [
                    {
                      name: own.customer,
                      cell: (receipt) =>
                        h.a
                          .attr("href", StaffRoute.Customer.href({ params: { id: receipt.id } }))
                          .children(receipt.customer.name),
                    },
                    {
                      name: own.state,
                      cell: (receipt) =>
                        receipt.mailId === null
                          ? ReceiptBadge(h, texts, receipt.state)
                          : h.a
                              .attr(
                                "href",
                                StaffRoute.CustomerMail.href({ params: { id: receipt.id, mail: receipt.mailId } }),
                              )
                              .children(ReceiptBadge(h, texts, receipt.state)),
                    },
                    { name: own.error, cell: (receipt) => receipt.error, needsName: true },
                  ],
                }),
                Pager(h, words, before, nextOf(page), (more) =>
                  StaffRoute.Campaign.href({
                    params: { id },
                    search: { ...(state === undefined ? {} : { state }), ...more },
                  }),
                ),
              ),
            ),
          );

          return Page(h, {
            props: { title: campaign.name },
            view: (page) =>
              h.section
                .key(id)
                .class("stack-l stack")
                .children(
                  h.div.class("stack").children(
                    h.div.class("row").children(page.title(h.h1), CampaignBadge(h, words, status)),
                    Facts(h, [
                      [own.starts, campaign.startsAt === null ? null : Moment(h, words, campaign.startsAt)],
                      [own.ends, campaign.endedAt === null ? null : Moment(h, words, campaign.endedAt)],
                      [
                        own.recipients,
                        status === "draft" || status === "scheduled" ? null : format.number(campaign.recipients),
                      ],
                      [own.portion, format.number(campaign.portion)],
                      [own.minutes, format.number(campaign.minutes)],
                    ]),
                    actions,
                  ),
                  status === "draft" && starting,
                  status !== "draft" && status !== "scheduled" && receipts,
                  h.section
                    .class("stack")
                    .children(
                      h.h2(own.conditions),
                      CustomerFacts(h, words, texts, campaign.conditions, choices),
                      campaign.isMarketing && h.p(customers.mailing.marketingHint),
                    ),
                  h.section.class("stack").children(
                    h.h2(own.mail),
                    ...Array.flatMap(Language.literals, (language) => {
                      const draft = campaign.draft[language];
                      return draft === undefined
                        ? []
                        : [
                            h.article
                              .key(language)
                              .class("card stack")
                              .attr("lang", language)
                              .children(
                                h.p.class("faint small").children(endonyms[language]),
                                h.strong(draft.subject),
                                h.div.class("written").children(draft.body),
                              ),
                          ];
                    }),
                  ),
                ),
          });
        },
      );
    },
  })
  .pipe(
    Component.provide([
      GetCampaign.layer,
      ListReceipts.layer,
      StartCampaign.layer,
      TakeStep.layer,
      CopyCampaign.layer,
      RemoveCampaign.layer,
      ...conditionLayers,
    ]),
  );
