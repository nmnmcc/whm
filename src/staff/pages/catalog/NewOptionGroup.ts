/** The form for a new group of options. The options themselves come on its own page. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { OptionGroupId } from "#domain/Ids";
import { OptionGroupInput } from "#domain/Options";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { ListProductGroups, ListProducts, ProductChecks } from "./Parts.ts";

class AddOptionGroup extends UiHttpApi.CommandService<AddOptionGroup>()("staff/AddOptionGroup", {
  ...commands,
  group: "catalog",
  endpoint: "addOptionGroup",
}) {}

const AddForm = Form.make("NewOptionGroupForm", {
  input: OptionGroupInput,
  command: AddOptionGroup,
  args: (payload) => ({ payload }),
});

const blank: typeof OptionGroupInput.Encoded = { name: {}, description: {}, products: [], options: [] };

const Added = UiSchema.TaggedEnum({ Added: { id: OptionGroupId } });

export const NewOptionGroup = Html.component({
  name: "NewOptionGroup",
  props: Schema.Struct({ back: Schema.String }),
  model: Schema.Null,
  message: Added,
  events: Added,
  reads: { words: Words, texts: Texts },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog, titles } = texts;
      const { groups, products } = h.queries;
      return Loaded(h, words, AsyncResult.all({ groups, products }), (shelves) =>
        AddForm(h, {
          props: { subject: null, initial: blank },
          onEmit: { Sent: ({ result }) => Added.Added({ id: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.translated(fields.cell("name"), { label: catalog.options.name }),
              ProductChecks(h, words, texts, fields, fields.cell("products"), shelves, { label: catalog.forProducts }),
              fields.finish(titles.NewOptionGroup, h.props.back),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([AddOptionGroup.layer, ListProductGroups.layer, ListProducts.layer]));
