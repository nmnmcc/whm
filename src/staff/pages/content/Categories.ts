/** The sections that the help is divided into. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CategoryInput } from "#domain/Content";
import { CategoryId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { readersIn } from "./ArticleFields.ts";
import { choicesOf, ListCategories, placesOf } from "./Sections.ts";

class AddCategory extends UiHttpApi.CommandService<AddCategory>()("staff/AddCategory", {
  ...commands,
  group: "staffContent",
  endpoint: "addCategory",
}) {}
class EditCategory extends UiHttpApi.CommandService<EditCategory>()("staff/EditCategory", {
  ...commands,
  group: "staffContent",
  endpoint: "editCategory",
}) {}
class RemoveCategory extends UiHttpApi.CommandService<RemoveCategory>()("staff/RemoveCategory", {
  ...commands,
  group: "staffContent",
  endpoint: "removeCategory",
}) {}

const AddForm = Form.make("AddForm", {
  input: CategoryInput,
  command: AddCategory,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", CategoryId, {
  input: CategoryInput,
  command: EditCategory,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(CategoryInput);

const RemoveButton = Action.make("RemoveButton", CategoryId, {
  command: RemoveCategory,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Categories: address } = Router.navigable(StaffRoute);

export const Categories = Html.component({
  name: "Categories",
  props: Schema.Struct({ route: StaffRoute.subset(["Categories"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { categories: { query: ListCategories, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { articles, categories: own } = texts.content;

      const add = {
        label: own.add,
        href: StaffRoute.Categories.href({ search: { edit: "new" } }),
      };
      return Page(h, {
        props: { title: texts.titles.Categories },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), add),
            Loaded(h, words, h.queries.categories, (categories) => {
              const inputs = (
                fields: Fields.Fields<typeof Message.Type, typeof CategoryInput.Encoded>,
                edited: CategoryId | null,
              ) =>
                fields.form(
                  fields.translated(fields.cell("name"), { label: own.name }),
                  fields.optionalSelect(fields.cell("parentId"), {
                    label: own.parent,
                    none: own.top,
                    // Nothing can be put into itself, nor into what is in it.
                    options: choicesOf(
                      placesOf(
                        words,
                        Array.filter(categories, ({ id }) => id !== edited),
                      ),
                    ),
                  }),
                  fields.integer(fields.cell("position"), { label: own.position, hint: own.positionHint }),
                  fields.select(fields.cell("readers"), {
                    label: own.readers,
                    hint: own.readersHint,
                    options: readersIn(words),
                  }),
                  fields.finish(common.save, StaffRoute.Categories.href()),
                );

              return h.div.class("stack").children(
                Editing(h, h.props.route.search.edit, categories, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: { name: {}, parentId: null, readers: "everyone", position: 0 },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form), null),
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (category) =>
                      EditForm(h, {
                        props: { subject: category.id, initial: filled(category) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: (form) => inputs(Fields.of(h, words, form), category.id),
                      }),
                  },
                }),
                Table(h, words, {
                  rows: placesOf(words, categories),
                  key: ({ category }) => category.id,
                  empty: { add },
                  columns: [
                    {
                      name: own.name,
                      cell: ({ category: { id, readers }, path }) =>
                        h.div
                          .class("row")
                          .children(
                            h.a.attr("href", StaffRoute.Categories.href({ search: { edit: id } })).children(path),
                            readers !== "everyone" && Status(h, "quiet", words.messages.vocabulary.readers[readers]),
                          ),
                    },
                    {
                      name: null,
                      cell: ({ category: { id } }) =>
                        h.a
                          .attr("href", StaffRoute.Articles.href({ search: { categoryId: id } }))
                          .children(own.articles),
                    },
                    {
                      name: null,
                      cell: ({ category: { id, name } }) =>
                        RemoveButton(h, {
                          key: id,
                          props: {
                            subject: id,
                            label: common.remove,
                            look: "text",
                            doubt: {
                              question: articles.question(words.translate(name)),
                              consequence: own.consequence,
                            },
                          },
                        }),
                    },
                  ],
                }),
              );
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCategories.layer, AddCategory.layer, EditCategory.layer, RemoveCategory.layer]));
