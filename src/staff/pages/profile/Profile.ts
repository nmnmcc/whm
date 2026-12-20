/** What an administrator says about themselves. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages, ZoneField } from "#components/Profile";
import { Words } from "#components/Words";
import { Writing } from "#components/Writing";
import { OwnProfile } from "#domain/Staff";
import { AfterAnswer } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { placeholdersIn } from "../support/Desk.ts";
import { noticesIn } from "./Notices.ts";

class GetSelf extends UiHttpApi.QueryService<GetSelf>()("staff/GetSelf", {
  ...queries,
  group: "staffSelf",
  endpoint: "get",
}) {}
class EditSelf extends UiHttpApi.CommandService<EditSelf>()("staff/EditSelf", {
  ...commands,
  group: "staffSelf",
  endpoint: "edit",
}) {}

const ProfileForm = Form.make("ProfileForm", {
  input: OwnProfile,
  command: EditSelf,
  args: (payload) => ({ payload }),
});
const filled = Form.filled(OwnProfile);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Profile = Html.component({
  name: "Profile",
  props: Schema.Struct({ route: StaffRoute.subset(["Profile"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { self: { query: GetSelf, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      // The name, the language and the clock of every page came with the first one.
      Saved: ($) => $.run(Leave.make({ to: StaffRoute.Profile.href() }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { own } = texts.profile;
      return Page(h, {
        props: { title: texts.titles.Profile },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.self, (self) =>
              ProfileForm(h, {
                props: { subject: null, initial: filled(self) },
                onEmit: { Sent: () => Message.Saved() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const signature = fields.cell("signature");
                  return fields.form(
                    fields.text(fields.cell("name"), {
                      label: own.name,
                      hint: own.nameHint,
                      autocomplete: "name",
                    }),
                    fields.select(fields.cell("language"), {
                      label: own.language,
                      hint: own.languageHint,
                      options: languages,
                    }),
                    ZoneField(h, words, fields, fields.cell("timeZone"), {
                      label: own.timeZone,
                      none: own.timeZoneNone,
                    }),
                    fields.checks(fields.cell("notices"), noticesIn(texts)),
                    visit.may("support") &&
                      Writing(h, words, form, signature, {
                        isOwn: true,
                        ready: [placeholdersIn(texts)],
                        field: (control) =>
                          fields.area(signature, { label: own.signature, hint: own.signatureHint, rows: 3, control }),
                      }),
                    visit.may("support") &&
                      fields.select(fields.cell("afterAnswer"), {
                        label: own.afterAnswer,
                        options: Array.map(AfterAnswer.literals, (value) => ({
                          value,
                          label: own.afterAnswers[value],
                        })),
                      }),
                    fields.submit(words.messages.common.save),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetSelf.layer, EditSelf.layer]));
