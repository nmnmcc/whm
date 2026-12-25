/** A campaign that is not sent yet: the form for all of it, whom it is for now, and what is asked before it goes out. */
import { Schema, Struct } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Unsaved } from "#components/Unsaved";
import { Words } from "#components/Words";
import { CampaignView } from "#domain/Campaigns";
import { Choices } from "#domain/Conditions";
import { Language } from "#domain/Language";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { draftLayers } from "../setup/Drafts.ts";
import { CampaignInputs, EditCampaign, EditForm, filled } from "./CampaignForm.ts";
import { CampaignMenu } from "./CampaignMenu.ts";
import { CampaignReaders, GetReadership } from "./CampaignReaders.ts";
import { CampaignSending } from "./CampaignSending.ts";
import { conditionLayers, CustomerFacts } from "./Conditions.ts";
import { CampaignBadge, Halted } from "./Progress.ts";
import { Opened, Written } from "./Writing.ts";

const Message = UiSchema.TaggedEnum({ Chosen: { language: Language } });

export const CampaignDraft = Html.component({
  name: "CampaignDraft",
  props: Schema.Struct({ campaign: CampaignView, choices: Choices, route: StaffRoute.subset(["Campaign"]) }),
  model: Opened,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, unsaved: Unsaved },
  queries: {
    readership: { query: GetReadership, args: ({ props: { campaign } }) => ({ params: { id: campaign.id } }) },
  },
})
  .make({
    init: () => null,
    update: { Chosen: (_, { language }) => language },
    view: (h, opened) => {
      const { texts, visit, words } = h.reads;
      const { campaigns: own, customers } = texts;
      const { format } = words;
      const { campaign, choices, route } = h.props;
      const { form: shown, kind = "readers", ...looked } = route.search;
      const { id } = campaign;
      const at = (search: typeof route.search) => StaffRoute.Campaign.href({ params: { id }, search });
      const writes = { opened, onSelect: (language: Language) => Message.Chosen({ language }) };
      const mayChange = visit.may("customers.change");

      return LoadedPage(h, words, h.queries.readership, (readership) => {
        const isReady = readership.customers > 0;
        const some = (of: "excluded" | "skipped") =>
          readership[of] === 0
            ? null
            : h.a.attr("href", at({ form: "readers", kind: of })).children(format.number(readership[of]));
        const fronts = {
          readers: {
            title: own.recipients,
            drawn: () => CampaignReaders(h, { props: { id, readership, filter: { kind, ...looked } } }),
          },
          send: {
            title: own.send(format.count(readership.customers)),
            drawn: () => CampaignSending(h, { props: { campaign, readership } }),
          },
        } as const;
        const front =
          shown === "readers" ? fronts.readers : shown === "send" && isReady && mayChange ? fronts.send : null;
        return Page(h, {
          props: { title: campaign.name },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: CampaignBadge(h, words, campaign.status),
                about: campaign.by,
                actions: [
                  // What is not saved yet would not go out.
                  isReady &&
                    mayChange &&
                    !h.reads.unsaved.isHolding &&
                    Opening(h, {
                      key: "send",
                      props: { label: fronts.send.title, href: at({ form: "send" }), look: "main" },
                    }),
                  CampaignMenu(h, { props: { campaign } }),
                ],
              }),
              campaign.halt !== null && Halted(h, words, texts, campaign.halt, campaign.failureLimit),
              Figures(h, [
                [own.matching, format.number(readership.customers + readership.skipped + readership.excluded)],
                [own.receipts.skipped, some("skipped")],
                [own.excluded, some("excluded")],
                [
                  own.recipients,
                  h.a.attr("href", at({ form: "readers" })).children(format.number(readership.customers)),
                ],
              ]),
              // Whoever may not change it reads it, as a form that nobody can use would only be in the way.
              mayChange
                ? EditForm(h, {
                    props: { subject: id, initial: filled(Struct.omit(campaign, ["id"])) },
                    view: (parts) => CampaignInputs(h, words, texts, parts, choices, writes, false),
                  })
                : h.div
                    .class("stack stack-l")
                    .children(
                      Part(
                        h,
                        { title: own.conditions },
                        CustomerFacts(h, words, texts, campaign.conditions, choices),
                        campaign.isMarketing && h.p(customers.mailing.marketingHint),
                      ),
                      Part(h, { title: own.mail }, ...Written(h, campaign.draft)),
                    ),
              Front(h, {
                props: { name: "form", title: front?.title ?? null },
                slots: { form: front === null ? null : h.div.key(shown ?? "none").children(front.drawn()) },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetReadership.layer, EditCampaign.layer, ...conditionLayers, ...draftLayers]));
