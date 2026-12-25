/** A campaign. Until it is sent its page is the form for it, and from then on it says how far it has got. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Words } from "#components/Words";

import { StaffRoute } from "../../routes.ts";
import { CampaignCourse } from "./CampaignCourse.ts";
import { CampaignDraft } from "./CampaignDraft.ts";
import { GetCampaign } from "./CampaignForm.ts";
import { conditionLayers, GetChoices } from "./Conditions.ts";

export const Campaign = Html.component({
  name: "Campaign",
  props: Schema.Struct({ route: StaffRoute.subset(["Campaign"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    campaign: { query: GetCampaign, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(
        h,
        h.reads.words,
        AsyncResult.all({ campaign: h.queries.campaign, choices: h.queries.choices }),
        ({ campaign, choices }) => {
          const props = { campaign, choices, route: h.props.route };
          return campaign.status === "draft"
            ? CampaignDraft(h, { key: campaign.id, props })
            : CampaignCourse(h, { key: campaign.id, props });
        },
      ),
  })
  .pipe(Component.provide([GetCampaign.layer, ...conditionLayers]));
