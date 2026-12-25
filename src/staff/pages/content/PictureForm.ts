/** Pictures for a text, and where more of them are added beside it. */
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
export class AddPictures extends UiHttpApi.CommandService<AddPictures>()("staff/AddPictures", {
  ...commands,
  group: "staffContent",
  endpoint: "addPictures",
  args: { files: Files },
  request: ({ files }) => ({ payload: enclosing(files) }),
}) {}

/** What was added last. A text can do without it until it is there. */
export const newestOf = <A, E>(found: AsyncResult.AsyncResult<Pick<Page<A>, "entries">, E>): ReadonlyArray<A> =>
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
  props: Schema.Struct({}),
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
            fields.submit(own.add, "side"),
          );
        },
      });
    },
  })
  .pipe(Component.provide(AddPictures.layer));
