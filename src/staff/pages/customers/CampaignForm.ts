/** What the pages for writing a campaign share. */
import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import { CampaignInput, type CampaignPace, Reach } from "#domain/Campaigns";
import type { Choices } from "#domain/Conditions";
import { CampaignId } from "#domain/Ids";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { CustomerInputs, Fit } from "./Conditions.ts";
import { Writing, type Writes } from "./Writing.ts";

const group = "campaigns";

export class GetCampaign extends UiHttpApi.QueryService<GetCampaign>()("staff/GetCampaign", {
  ...queries,
  group,
  endpoint: "get",
  // What is on its way is seen to go on.
  refetchInterval: "15 seconds",
}) {}
export class AddCampaign extends UiHttpApi.CommandService<AddCampaign>()("staff/AddCampaign", {
  ...commands,
  group,
  endpoint: "add",
}) {}
export class EditCampaign extends UiHttpApi.CommandService<EditCampaign>()("staff/EditCampaign", {
  ...commands,
  group,
  endpoint: "edit",
}) {}

export const AddForm = Form.make("AddForm", {
  input: CampaignInput,
  command: AddCampaign,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", CampaignId, {
  input: CampaignInput,
  command: EditCampaign,
  args: (payload, id) => ({ params: { id }, payload }),
});

export const filled = Form.filled(CampaignInput);

const readReach = Schema.decodeOption(Reach);

/** How fast a campaign goes out, and when it stops by itself. */
export const PaceInputs = <M, Whole extends typeof CampaignPace.Encoded>(
  h: Html.H<M>,
  { campaigns: own }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
) =>
  h.div.class("columns columns-s").children(
    fields.integer(fields.cell("portion"), { label: own.portion }),
    fields.integer(fields.cell("minutes"), { label: own.minutes }),
    fields.optionalInteger(fields.cell("failureLimit"), {
      label: own.failureLimit,
      hint: own.failureHint,
      unit: "%",
      none: own.noLimit,
    }),
  );

/** Everything about a campaign but when it goes out. */
export const CampaignInputs = <M, Whole extends typeof CampaignInput.Encoded>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  choices: Choices,
  writing: Writes<M>,
  isNew: boolean,
) => {
  const { campaigns: own, customers } = texts;
  const fields = Fields.of(h, words, form);
  const conditions = fields.cell("conditions");
  const isMarketing = fields.cell("isMarketing");
  return fields.sections(
    h.div.class("columns columns-l").children(
      h.div
        .class("stack")
        .children(
          fields.text(fields.cell("name"), { label: own.name }),
          fields.checkbox(isMarketing, { label: customers.mailing.marketing, hint: customers.mailing.marketingHint }),
          Part(h, { title: own.portions }, PaceInputs(h, texts, fields)),
        ),
      h.div.class("stack").children(
        CustomerInputs(h, words, texts, fields, conditions, choices),
        Option.match(readReach({ conditions: conditions.value, isMarketing: isMarketing.value }), {
          onNone: () => null,
          onSome: (reach) => Fit(h, { props: reach }),
        }),
      ),
    ),
    Part(
      h,
      { title: own.mail },
      Writing(h, texts, words, form, fields, fields.cell("draft"), { ...writing, purpose: "Customer" }),
    ),
    isNew ? fields.submit(words.messages.common.save) : form.unsaved > 0 && fields.save(),
  );
};
