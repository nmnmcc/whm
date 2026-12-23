/** Where pictures are added that texts can show. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { enclosing, Enclosures, Files } from "#components/Files";
import * as Form from "#components/Form";
import { type Wording, Words } from "#components/Words";
import type { Ready } from "#components/Writing";
import type { Page } from "#domain/Page";
import { markOf, type PictureView } from "#domain/Pictures";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

export class ListPictures extends UiHttpApi.QueryService<ListPictures>()("staff/ListPictures", {
  ...queries,
  group: "staffContent",
  endpoint: "pictures",
}) {}
class AddPictures extends UiHttpApi.CommandService<AddPictures>()("staff/AddPictures", {
  ...commands,
  group: "staffContent",
  endpoint: "addPictures",
  args: { files: Files },
  request: ({ files }) => ({ payload: enclosing(files) }),
}) {}

/** The pictures that were added last. A text can do without them until they are there. */
export const newestOf = <E>(found: AsyncResult.AsyncResult<Page<PictureView>, E>): ReadonlyArray<PictureView> =>
  Option.match(AsyncResult.value(found), { onNone: Array.empty, onSome: ({ entries }) => entries });

/** Pictures such that they can be put into a text. */
export const picturesIn = (
  { titles }: StaffTexts,
  { format }: Wording,
  pictures: ReadonlyArray<PictureView>,
): ReadonlyArray<Ready> => [
  {
    title: titles.Pictures,
    texts: Array.map(pictures, (picture) => ({
      id: picture.id,
      name: picture.name,
      glimpse: format.instant(picture.createdAt),
      text: markOf(picture),
    })),
  },
];

const AddForm = Form.make("AddForm", {
  input: Schema.Struct({ enclosures: Enclosures }),
  command: AddPictures,
  args: ({ enclosures: { files } }) => ({ files }),
  isOnceOnly: true,
});

export const PictureForm = Html.component({
  name: "PictureForm",
  props: Schema.Struct({
    /** Whether the page is there for it, and not for something that has pictures. */
    isMain: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { pictures: own } = texts.content;
      return AddForm(h, {
        props: { subject: null, initial: { enclosures: { files: [], limits: visit.site.files.pictures } } },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.files(fields.cell("enclosures"), { label: texts.titles.Pictures }),
            fields.submit(own.add, h.props.isMain ? "main" : "side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(AddPictures.layer));
