/** Who sends the mails of a template, who gets them besides, and which files go along. */
import { Array, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import type { FileLimits } from "#domain/Files";
import { type Delivery, DeliveryInput, type TemplateFile, TemplateKey } from "#domain/Templates";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";

const pack = packing(DeliveryInput);

class DeliverTemplate extends UiHttpApi.CommandService<DeliverTemplate>()("staff/DeliverTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "deliver",
  args: { params: Schema.Struct({ template: TemplateKey }), input: DeliveryInput, added: Files },
  request: ({ added, input, params }) => ({ params, payload: pack(input, added) }),
}) {}

/** Pages with this part provide it. */
export const deliveryLayer = DeliverTemplate.layer;

const DeliveryForm = Form.about("DeliveryForm", TemplateKey, {
  input: Schema.Struct({ ...DeliveryInput.fields, enclosures: Enclosures }),
  command: DeliverTemplate,
  args: ({ enclosures, ...input }, template) => ({ params: { template }, input, added: enclosures.files }),
});

export const DeliveryPart = <M>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  words: Wording,
  {
    delivery,
    files,
    isOpen,
    limits,
    template,
  }: {
    readonly template: TemplateKey;
    readonly delivery: Delivery;
    readonly files: ReadonlyArray<TemplateFile>;
    readonly limits: FileLimits;
    /** Most mails need nothing of this. */
    readonly isOpen: boolean;
  },
) => {
  const own = setup.delivery;
  const kept = Array.map(files, Struct.get("id"));
  return h.div.class("card").children(
    Unfold(
      h,
      h.h2(own.title),
      h.p.class("faint small").children(own.about),
      DeliveryForm(h, {
        // Once files have been added, the form begins anew with them.
        key: Array.join(kept, " "),
        props: { subject: template, initial: { ...delivery, files: kept, enclosures: { files: [], limits } } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.optionalText(fields.cell("senderName"), { label: own.senderName, hint: own.senderNameHint }),
            fields.optionalText(fields.cell("senderAddress"), {
              label: own.senderAddress,
              hint: own.senderAddressHint,
              type: "email",
            }),
            fields.lines(fields.cell("copies"), { label: own.copies, hint: own.copiesHint, type: "email" }),
            fields.lines(fields.cell("blindCopies"), {
              label: own.blindCopies,
              hint: own.blindCopiesHint,
              type: "email",
            }),
            files.length > 0 &&
              fields.checks(fields.cell("files"), {
                label: own.files,
                hint: own.filesHint,
                options: Array.map(files, ({ id, name }) => ({ value: id, label: name })),
              }),
            fields.files(fields.cell("enclosures")),
            fields.submit(words.messages.common.save),
          );
        },
      }),
    ).attr("open", isOpen ? "" : undefined),
  );
};
