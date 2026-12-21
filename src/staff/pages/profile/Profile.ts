import { Icon } from "@nmnmcc/material/Icon";
/** What an administrator says about themselves. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { enclosing, Enclosures, Files } from "#components/Files";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages, ZoneField } from "#components/Profile";
import { Words } from "#components/Words";
import { OwnProfile } from "#domain/Staff";
import { AfterAnswer } from "#domain/Vocabulary";

import { commands, portraitAt, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPlaceholders, placeholdersIn } from "../support/Desk.ts";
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

class SavePicture extends UiHttpApi.CommandService<SavePicture>()("staff/SavePicture", {
  ...commands,
  group: "staffSelf",
  endpoint: "savePicture",
  args: { files: Files },
  request: ({ files }) => ({ payload: enclosing(files) }),
}) {}
class RemovePicture extends UiHttpApi.CommandService<RemovePicture>()("staff/RemovePicture", {
  ...commands,
  group: "staffSelf",
  endpoint: "removePicture",
}) {}

const ProfileForm = Form.make("ProfileForm", {
  input: OwnProfile,
  command: EditSelf,
  args: (payload) => ({ payload }),
});
const PictureForm = Form.make("PictureForm", {
  input: Schema.Struct({ enclosures: Enclosures }),
  command: SavePicture,
  args: ({ enclosures: { files } }) => ({ files }),
  isOnceOnly: true,
});
const RemoveButton = Action.make("RemovePicture", Schema.Null, { command: RemovePicture, args: () => ({}) });
const filled = Form.filled(OwnProfile);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Profile = Html.component({
  name: "Profile",
  props: Schema.Struct({ route: StaffRoute.subset(["Profile"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    self: { query: GetSelf, args: () => ({}) },
    placeholders: {
      query: ListPlaceholders,
      args: ({ reads: { visit } }) => (visit.may("support") ? {} : undefined),
    },
  },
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
          h.section.class("narrow stack stack-l").children(
            page.title(h.h1),
            visit.session !== null &&
              h.section.class("stack").children(
                h.div.class("row").children(
                  visit.session.picture === null
                    ? h.span.class("portrait").children(Icon(h, "account_circle"))
                    : h.img.class("portrait").attrs({ src: portraitAt(visit.site, visit.session.picture), alt: "" }),
                  visit.session.picture !== null &&
                    RemoveButton(h, {
                      props: { subject: null, label: own.pictureRemove, look: "plain" },
                      onEmit: { Done: () => Message.Saved() },
                    }),
                ),
                PictureForm(h, {
                  props: {
                    subject: null,
                    initial: { enclosures: { files: [], limits: { ...visit.site.files.pictures, most: 1 } } },
                  },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.files(fields.cell("enclosures"), { label: own.picture, hint: own.pictureHint }),
                      fields.submit(own.pictureSave),
                    );
                  },
                }),
              ),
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
                      fields.writing(signature, {
                        label: own.signature,
                        hint: own.signatureHint,
                        rows: 3,
                        isOwn: true,
                        ready: [
                          placeholdersIn(
                            words,
                            texts,
                            Option.getOrElse(AsyncResult.value(h.queries.placeholders), Array.empty),
                          ),
                        ],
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
  .pipe(
    Component.provide([GetSelf.layer, EditSelf.layer, SavePicture.layer, RemovePicture.layer, ListPlaceholders.layer]),
  );
