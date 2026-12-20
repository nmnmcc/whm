/** What the pages for writing a campaign share. */
import { Option, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { CampaignInput, Reach } from "#domain/Campaigns";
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

/** Everything about a campaign but when it goes out. */
export const CampaignInputs = <M, Whole extends typeof CampaignInput.Encoded>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  choices: Choices,
  writing: Writes<M>,
  finish: string,
) => {
  const { campaigns: own, customers, setup } = texts;
  const fields = Fields.of(h, words, form);
  const conditions = fields.cell("conditions");
  const isMarketing = fields.cell("isMarketing");
  return fields.form(
    fields.text(fields.cell("name"), { label: setup.name, hint: own.nameHint }),
    CustomerInputs(h, words, texts, fields, conditions, choices),
    fields.checkbox(isMarketing, { label: customers.mailing.marketing, hint: customers.mailing.marketingHint }),
    Option.match(readReach({ conditions: conditions.value, isMarketing: isMarketing.value }), {
      onNone: () => null,
      onSome: (reach) => Fit(h, { props: reach }),
    }),
    fields.group(
      "portion",
      { label: own.portions, hint: own.portionsHint },
      h.div
        .class("row")
        .children(
          fields.integer(fields.cell("portion"), { label: own.portion }),
          fields.integer(fields.cell("minutes"), { label: own.minutes }),
        ),
    ),
    h.h2(own.mail),
    Writing(h, texts, words, form, fields, fields.cell("draft"), { ...writing, purpose: "Customer" }),
    fields.submit(finish),
  );
};
