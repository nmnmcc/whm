import { Array, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { Language } from "#domain/Language";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { draftLayers } from "../setup/Drafts.ts";
import { CampaignInputs, EditCampaign as Edit, EditForm, filled, GetCampaign } from "./CampaignForm.ts";
import { conditionLayers, GetChoices } from "./Conditions.ts";
import { Opened } from "./Writing.ts";

const { Campaign: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {}, Chosen: { language: Language } });

export const EditCampaign = Html.component({
  name: "EditCampaign",
  props: Schema.Struct({ route: StaffRoute.subset(["EditCampaign"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    campaign: { query: GetCampaign, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Chosen: (_, { language }) => language,
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h, opened) => {
      const writes = { opened, onSelect: (language: Language) => Message.Chosen({ language }) };
      const { texts, words } = h.reads;
      const { params } = h.props.route;
      const back = StaffRoute.Campaign.href({ params });
      return LoadedPage(
        h,
        words,
        AsyncResult.all({ campaign: h.queries.campaign, choices: h.queries.choices }),
        ({ campaign, choices }) =>
          Page(h, {
            props: { title: texts.titles.EditCampaign },
            view: (page) =>
              h.section.class("stack").children(
                page.title(h.h1),
                Array.contains(["draft", "scheduled"], campaign.status)
                  ? EditForm(h, {
                      props: { subject: campaign.id, initial: filled(campaign) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: (form) =>
                        CampaignInputs(h, words, texts, form, choices, writes, words.messages.common.save),
                    })
                  : h.p
                      .class("notice")
                      .children(
                        words.messages.rule.campaign_not_in_state,
                        " ",
                        h.a.attr("href", back).children(campaign.name),
                      ),
              ),
          }),
      );
    },
  })
  .pipe(Component.provide([GetCampaign.layer, Edit.layer, ...conditionLayers, ...draftLayers]));
