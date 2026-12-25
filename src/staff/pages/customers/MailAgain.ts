/** The form in front of a mail that sends it once more, to whoever of the account is to have it. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerId, EmailLogId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import { StaffMailView } from "#domain/Mail";
import { MailAgain as Input } from "#domain/Mailings";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { MailText } from "../logs/MailParts.ts";
import { GetBelongings, keyOf, peopleIn } from "./Belongings.ts";

class SendAgain extends UiHttpApi.CommandService<SendAgain>()("staff/SendMailAgain", {
  ...commands,
  group: "mailings",
  endpoint: "again",
}) {}
class PreviewAgain extends UiHttpApi.QueryService<PreviewAgain>()("staff/PreviewMailAgain", {
  ...queries,
  group: "mailings",
  endpoint: "previewAgain",
}) {}

const Mail = Schema.Struct({ customerId: CustomerId, id: EmailLogId });

const AgainForm = Form.about("AgainForm", Mail, {
  input: Input,
  command: SendAgain,
  args: (payload, params) => ({ params, payload }),
  isOnceOnly: true,
});

const read = Schema.decodeUnknownOption(Input);

/** What whoever is chosen would read. */
const Preview = Html.component({
  name: "MailAgainPreview",
  props: Schema.Struct({ mail: Mail, again: Input }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: { query: PreviewAgain, args: ({ props: { again, mail } }) => ({ params: mail, payload: again }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return Part(
        h,
        { title: texts.setup.mails.preview },
        Loaded(h, words, h.queries.found, ({ body, files, language, subject }) =>
          h.div.class("stack").children(
            Facts(h, [
              [texts.setup.mails.subject, h.span.attr("lang", language).children(subject)],
              [texts.setup.delivery.files, Array.isReadonlyArrayEmpty(files) ? null : words.format.list(files)],
            ]),
            MailText(h, { body, language }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(PreviewAgain.layer));

const Message = UiSchema.TaggedEnum({ Sent: {} });

export const MailAgain = Html.component({
  name: "MailAgain",
  props: Schema.Struct({
    customerId: CustomerId,
    mail: Schema.Struct(Struct.pick(StaffMailView.fields, ["id", "language", "languages", "recipient"])),
    isOpen: Schema.Boolean,
    /** Where the page is without the form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    belongings: {
      query: GetBelongings,
      args: ({ props: { customerId, isOpen } }) =>
        isOpen ? { payload: { _tag: "Customer", id: customerId } as const } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Message.Sent()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { mails: own } = texts.logs;
      const { back, customerId, isOpen, mail } = h.props;
      const subject = { customerId, id: mail.id };
      return Front(h, {
        props: { name: "do", title: isOpen ? own.again : null },
        slots: {
          form: isOpen
            ? Loaded(h, words, h.queries.belongings, ({ people }) => {
                const before = Array.findFirst(people, ({ email }) => email === mail.recipient);
                return AgainForm(h, {
                  props: {
                    subject,
                    success: own.sentAgain,
                    initial: {
                      to: Option.match(before, { onNone: () => ({ _tag: "Owner" }), onSome: Struct.get("addressee") }),
                      language: mail.language,
                    },
                  },
                  onEmit: { Sent: () => Message.Sent() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const { to } = form.whole.value;
                    return fields.sections(
                      h.div.class("form").children(
                        fields.select(
                          {
                            path: "to",
                            value: keyOf(to),
                            set: (key) => ({
                              ...form.whole.value,
                              to: Option.match(
                                Array.findFirst(people, ({ addressee }) => keyOf(addressee) === key),
                                { onNone: () => to, onSome: Struct.get("addressee") },
                              ),
                            }),
                          },
                          { label: own.to, options: peopleIn(texts, people) },
                        ),
                        mail.languages.length > 1 &&
                          fields.select(fields.cell("language"), {
                            label: words.messages.common.language,
                            options: Array.map(mail.languages, (value) => ({ value, label: endonyms[value] })),
                          }),
                      ),
                      Option.match(read(form.whole.value), {
                        onNone: () => null,
                        onSome: (again) => Preview(h, { props: { mail: subject, again } }),
                      }),
                      fields.finish(own.again, back),
                    );
                  },
                });
              })
            : null,
        },
      });
    },
  })
  .pipe(Component.provide([GetBelongings.layer, SendAgain.layer]));
