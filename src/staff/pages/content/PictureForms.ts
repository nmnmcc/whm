/** The forms for new pictures, for the name of one, and for another file in its place. They stand in front of the list. */
import { Array, Option, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import { enclosing, Files, SomeEnclosures } from "#components/Files";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Words } from "#components/Words";
import { PictureId } from "#domain/Ids";
import { PictureInput, PictureView } from "#domain/Pictures";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddPictures } from "./PictureForm.ts";

class EditPicture extends UiHttpApi.CommandService<EditPicture>()("staff/EditPicture", {
  ...commands,
  group: "staffContent",
  endpoint: "editPicture",
}) {}
class ReplacePicture extends UiHttpApi.CommandService<ReplacePicture>()("staff/ReplacePicture", {
  ...commands,
  group: "staffContent",
  endpoint: "replacePicture",
  args: { params: Schema.Struct({ id: PictureId }), files: Files },
  request: ({ files, params }) => ({ params, payload: enclosing(files) }),
}) {}

const Upload = Schema.Struct({ enclosures: SomeEnclosures });

const AddForm = Form.make("AddForm", {
  input: Upload,
  command: AddPictures,
  args: ({ enclosures: { files } }) => ({ files }),
});
const EditForm = Form.about("EditForm", PictureId, {
  input: PictureInput,
  command: EditPicture,
  args: (payload, id) => ({ params: { id }, payload }),
});
const ReplaceForm = Form.about("ReplaceForm", PictureId, {
  input: Upload,
  command: ReplacePicture,
  args: ({ enclosures: { files } }, id) => ({ params: { id }, files }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Pictures: address } = Router.navigable(StaffRoute);

export const PictureForms = Html.component({
  name: "PictureForms",
  props: Schema.Struct({
    route: StaffRoute.subset(["Pictures"]),
    /** Those in the list, one of which the form can be about. */
    pictures: Schema.Array(Schema.toType(PictureView)),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) =>
        $.run(address.push({ search: Struct.omit($.props.route.search, ["edit", "replace"]) }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { titles } = texts;
      const own = texts.content.pictures;
      const { pictures, route } = h.props;
      const { edit, replace, ...search } = route.search;
      const back = StaffRoute.Pictures.href({ search });
      const limits = visit.site.files.pictures;
      const onEmit = { Sent: () => Message.Saved() };
      const replaced = Option.getOrUndefined(Array.findFirst(pictures, ({ id }) => id === replace));

      return h.div.class("as-is").children(
        Editing(h, edit, pictures, {
          adding: {
            title: own.add,
            form: () =>
              AddForm(h, {
                props: { subject: null, initial: { enclosures: { files: [], limits } } },
                onEmit,
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.files(fields.cell("enclosures"), { label: titles.Pictures }),
                    fields.finish(own.add, back),
                  );
                },
              }),
          },
          changing: {
            title: own.edit,
            form: ({ id, name }) =>
              EditForm(h, {
                props: { subject: id, initial: { name } },
                onEmit,
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("name"), { label: own.name, hint: own.nameHint }),
                    fields.finish(common.save, back),
                  );
                },
              }),
          },
        }),
        Front(h, {
          props: { title: replaced === undefined ? null : own.replaceTitle, name: "replace" },
          slots: {
            form: h.div.key(replace ?? "none").children(
              replaced === undefined
                ? null
                : ReplaceForm(h, {
                    props: {
                      subject: replaced.id,
                      initial: { enclosures: { files: [], limits: { ...limits, most: 1 } } },
                    },
                    onEmit,
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      return fields.form(
                        fields.files(fields.cell("enclosures"), { label: texts.content.downloads.file }),
                        fields.finish(own.replace, back),
                      );
                    },
                  }),
            ),
          },
        }),
      );
    },
  })
  .pipe(Component.provide([AddPictures.layer, EditPicture.layer, ReplacePicture.layer]));
