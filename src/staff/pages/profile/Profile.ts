/** What an administrator says about themselves. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import { enclosing, Enclosures, Files } from "#components/Files";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Icon } from "#components/Icon";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { languages, ZoneField } from "#components/Profile";
import { Head, Part } from "#components/Record";
import { Words } from "#components/Words";
import { OwnProfile } from "#domain/Staff";
import { AfterAnswer, type DigestHour } from "#domain/Vocabulary";

import { commands, portraitAt, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPlaceholders, placeholdersIn } from "../support/Desk.ts";
import { NoticeFields } from "./Notices.ts";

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
class RemoveOwnPicture extends UiHttpApi.CommandService<RemoveOwnPicture>()("staff/RemoveOwnPicture", {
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
const RemoveButton = Action.make("RemovePicture", Schema.Null, { command: RemoveOwnPicture, args: () => ({}) });
const filled = Form.filled(OwnProfile);

/** The hours of a digest by what stands for them in the markup. */
const hours = { "7": 7, "18": 18 } as const satisfies Record<string, DigestHour>;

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
      const { profile, titles } = texts;
      const { own } = profile;
      const { format, messages } = words;
      const picture = visit.session?.picture ?? null;

      const pictures = h.div.class("stack stack-l").children(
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
              fields.finish(messages.common.save, StaffRoute.Profile.href()),
            );
          },
        }),
        picture !== null &&
          RemoveButton(h, {
            props: { subject: null, label: own.pictureRemove, look: "text" },
            onEmit: { Done: () => Message.Saved() },
          }),
      );

      return Page(h, {
        props: { title: titles.Profile },
        view: (page) =>
          h.div.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: visit.session?.email ?? null }),
            Loaded(h, words, h.queries.self, (self) =>
              ProfileForm(h, {
                props: { subject: null, initial: filled(self) },
                onEmit: { Sent: () => Message.Saved() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const digestHour = fields.cell("digestHour");
                  return fields.sections(
                    h.div.class("columns columns-l").children(
                      h.div.class("stack stack-l").children(
                        Part(
                          h,
                          { title: own.data },
                          h.div.class("row").children(
                            picture === null
                              ? h.span.class("portrait").children(Icon(h, "customer"))
                              : h.img.class("portrait").attrs({ src: portraitAt(visit.site, picture), alt: "" }),
                            Opening(h, {
                              props: {
                                label: own.pictureChange,
                                href: StaffRoute.Profile.href({ search: { form: "picture" } }),
                                look: "side",
                              },
                            }),
                          ),
                          fields.text(fields.cell("name"), {
                            label: own.name,
                            hint: own.nameHint,
                            autocomplete: "name",
                          }),
                          h.div.class("columns columns-s").children(
                            fields.select(fields.cell("language"), {
                              label: own.language,
                              hint: own.languageHint,
                              options: languages,
                            }),
                            ZoneField(h, words, fields, fields.cell("timeZone"), {
                              label: own.timeZone,
                              none: own.timeZoneNone,
                            }),
                          ),
                        ),
                        visit.may("support") &&
                          Part(
                            h,
                            { title: titles.Tickets },
                            fields.writing(fields.cell("signature"), {
                              label: own.signature,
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
                            fields.segments(fields.cell("afterAnswer"), {
                              label: own.afterAnswer,
                              options: Array.map(AfterAnswer.literals, (value) => ({
                                value,
                                label: own.afterAnswers[value],
                              })),
                            }),
                          ),
                      ),
                      Part(
                        h,
                        { title: own.notices },
                        fields.segments(
                          { ...digestHour, value: `${digestHour.value}`, set: (hour) => digestHour.set(hours[hour]) },
                          {
                            label: own.digestHour,
                            options: Array.map(Struct.keys(hours), (value) => ({
                              value,
                              label: format.hour(hours[value]),
                            })),
                          },
                        ),
                        NoticeFields(h, fields, texts, fields.cell("notices"), visit.may),
                      ),
                    ),
                    fields.save(),
                  );
                },
              }),
            ),
            Front(h, {
              props: { title: h.props.route.search.form === undefined ? null : own.pictureChange, name: "form" },
              slots: { form: h.props.route.search.form === undefined ? null : pictures },
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetSelf.layer,
      EditSelf.layer,
      SavePicture.layer,
      RemoveOwnPicture.layer,
      ListPlaceholders.layer,
    ]),
  );
