import { Schema } from "effect";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { anyCustomer } from "#domain/Conditions";
import { CampaignId } from "#domain/Ids";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { blankDraft, draftLayers } from "../setup/Drafts.ts";
import { AddCampaign, AddForm, CampaignInputs } from "./CampaignForm.ts";
import { conditionLayers, GetChoices } from "./Conditions.ts";

const { Campaign: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Added: { id: CampaignId } });

export const NewCampaign = Html.component({
  name: "NewCampaign",
  props: Schema.Struct({ route: StaffRoute.subset(["NewCampaign"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { choices: { query: GetChoices, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      // That is where it begins.
      Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewCampaign },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            h.p(texts.campaigns.intro),
            Loaded(h, words, h.queries.choices, (choices) =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    name: "",
                    conditions: anyCustomer,
                    draft: { [words.house]: blankDraft },
                    isMarketing: false,
                    portion: 50,
                    minutes: 5,
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) => CampaignInputs(h, words, texts, form, choices, words.messages.common.save),
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([AddCampaign.layer, ...conditionLayers, ...draftLayers]));
