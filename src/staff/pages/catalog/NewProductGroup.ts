/** The form for a new group of products. What they are compared by comes once it has some. */
import { Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ProductGroupId } from "#domain/Ids";
import { ProductGroupInput } from "#domain/ProductGroups";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { followingSlug } from "./Parts.ts";

class AddGroup extends UiHttpApi.CommandService<AddGroup>()("staff/AddProductGroup", {
  ...commands,
  group: "catalog",
  endpoint: "addGroup",
}) {}

const AddForm = Form.make("NewProductGroupForm", {
  input: ProductGroupInput,
  command: AddGroup,
  args: (payload) => ({ payload }),
});

const blank: typeof ProductGroupInput.Encoded = { name: {}, slug: "", headline: {}, hidden: false, traits: [] };

const Added = UiSchema.TaggedEnum({ Added: { id: ProductGroupId } });

export const NewProductGroup = Html.component({
  name: "NewProductGroup",
  props: Schema.Struct({ back: Schema.String }),
  model: Schema.Null,
  message: Added,
  events: Added,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog: common } = texts;
      return AddForm(h, {
        props: { subject: null, initial: blank },
        onEmit: { Sent: ({ result }) => Added.Added({ id: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { value } = form.whole;
          return fields.form(
            fields.translated(
              {
                ...fields.cell("name"),
                set: (name) => ({
                  ...value,
                  name,
                  slug: followingSlug(value.slug, { from: value.name, to: name }, words),
                }),
              },
              { label: common.name },
            ),
            fields.text(fields.cell("slug"), { label: common.address }),
            fields.checkbox(fields.cell("hidden"), { label: common.status.unlisted }),
            fields.finish(common.groups.add, h.props.back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(AddGroup.layer));
