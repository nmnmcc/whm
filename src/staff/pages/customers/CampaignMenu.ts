/** What can be done with a campaign besides what its state asks for: another one like it, an early end, or none at all. */
import { Array, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import * as More from "#components/More";
import { Words } from "#components/Words";
import { CampaignStep, CampaignView, restingStatus, stepsFrom } from "#domain/Campaigns";
import { CampaignId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "campaigns";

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
/** Has a campaign rest, end early, be a draft again, or send again what has failed. */
export class TakeStep extends UiHttpApi.CommandService<TakeStep>()("staff/TakeStep", {
  ...commands,
  group,
  endpoint: "step",
}) {}

export const Taken = Schema.Struct({ id: CampaignId, step: CampaignStep });

const Menu = More.make("CampaignMenu", CampaignId, {
  copy: More.doing({
    command: CopyCampaign,
    args: (id: CampaignId) => ({ params: { id } }),
    leadsTo: (_, id) => StaffRoute.Campaign.href({ params: { id } }),
  }),
  cancel: More.doing({
    command: TakeStep,
    args: (id: CampaignId) => ({ params: { id }, payload: { step: "cancel" } as const }),
  }),
  remove: More.doing({
    command: RemoveCampaign,
    args: (id: CampaignId) => ({ params: { id } }),
    backTo: () => StaffRoute.Mailings.href(),
    needs: "customers.delete",
  }),
});

export const CampaignMenu = Html.component({
  name: "CampaignChoices",
  props: Schema.Struct({ campaign: CampaignView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { campaigns: own } = texts;
      const { id, name, status } = h.props.campaign;
      return Menu(h, {
        props: {
          subject: id,
          entries: More.possible([
            { name: "copy", label: own.copy, icon: "copy" },
            Array.contains(stepsFrom.cancel, status) && {
              name: "cancel",
              label: own.steps.cancel,
              icon: "close",
              isBad: true,
              doubt: { question: own.cancelQuestion, consequence: own.cancelConsequence },
            },
            Array.contains<string>(restingStatus.literals, status) && {
              name: "remove",
              label: words.messages.common.remove,
              icon: "delete",
              isBad: true,
              doubt: { question: own.question(name), consequence: own.consequence },
            },
          ]),
        },
      });
    },
  })
  .pipe(Component.provide([CopyCampaign.layer, TakeStep.layer, RemoveCampaign.layer]));
