/** Who sends the mails of a template, who gets them besides, and which files go along. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { Delivery, DeliveryInput, TemplateFile, TemplateKey } from "#domain/Templates";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

const pack = packing(DeliveryInput);

class DeliverTemplate extends UiHttpApi.CommandService<DeliverTemplate>()("staff/DeliverTemplate", {
  ...commands,
  group: "mailTemplates",
  endpoint: "deliver",
  args: { params: Schema.Struct({ template: TemplateKey }), input: DeliveryInput, added: Files },
  request: ({ added, input, params }) => ({ params, payload: pack(input, added) }),
}) {}

const DeliveryForm = Form.about("DeliveryForm", TemplateKey, {
  input: Schema.Struct({ ...DeliveryInput.fields, enclosures: Enclosures }),
  command: DeliverTemplate,
  args: ({ enclosures, ...input }, template) => ({ params: { template }, input, added: enclosures.files }),
});

const Message = UiSchema.TaggedEnum({ Sent: {} });

export const DeliveryPart = Html.component({
  name: "DeliveryPart",
  props: Schema.Struct({
    template: TemplateKey,
    delivery: Delivery,
    files: Schema.Array(TemplateFile),
    /** Where the form for it is open, and whether that is here. */
    edit: Schema.String,
    isOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.run(Close.make({ name: "form" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { delivery: own } = texts.setup;
      const { common } = words.messages;
      const { delivery, edit, files, isOpen, template } = h.props;
      const list = (all: ReadonlyArray<string>) => (Array.isReadonlyArrayEmpty(all) ? "–" : words.format.list(all));
      const kept = Array.map(files, Struct.get("id"));
      const mayChange = visit.may("settings.change");
      return h.div.children(
        Part(
          h,
          { title: own.title, more: mayChange && h.a.attr("href", edit).children(common.edit) },
          Facts(h, [
            [own.senderName, delivery.senderName ?? visit.site.companyName],
            [own.senderAddress, delivery.senderAddress ?? own.usualAddress],
            [own.copies, list(delivery.copies)],
            [own.blindCopies, list(delivery.blindCopies)],
            [own.files, list(Array.map(files, Struct.get("name")))],
          ]),
        ),
        Front(h, {
          props: { title: isOpen && mayChange ? own.title : null, name: "form" },
          slots: {
            form:
              isOpen && mayChange
                ? DeliveryForm(h, {
                    props: {
                      subject: template,
                      initial: {
                        ...delivery,
                        files: kept,
                        enclosures: { files: [], limits: visit.site.files.messages },
                      },
                    },
                    onEmit: { Sent: () => Message.Sent() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.optionalText(fields.cell("senderName"), {
                          label: own.senderName,
                          hint: own.senderNameHint,
                        }),
                        fields.optionalText(fields.cell("senderAddress"), {
                          label: own.senderAddress,
                          hint: own.senderAddressHint,
                          type: "email",
                        }),
                        fields.lines(fields.cell("copies"), {
                          label: own.copies,
                          hint: own.copiesHint,
                          type: "email",
                        }),
                        fields.lines(fields.cell("blindCopies"), {
                          label: own.blindCopies,
                          hint: own.copiesHint,
                          type: "email",
                        }),
                        files.length > 0 &&
                          fields.checks(fields.cell("files"), {
                            label: own.files,
                            hint: own.filesHint,
                            options: Array.map(files, ({ id, name }) => ({ value: id, label: name })),
                          }),
                        fields.files(fields.cell("enclosures")),
                        fields.submit(common.save),
                      );
                    },
                  })
                : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([DeliverTemplate.layer, Close.layer]));
