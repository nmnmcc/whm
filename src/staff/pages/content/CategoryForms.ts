/** The forms for a section of the help, which stand in front of the list of the articles. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Editing, Removing } from "#components/Editing";
import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CategoryInput, CategoryRecord } from "#domain/Content";
import { CategoryId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { readersIn } from "./ArticleFields.ts";
import { choicesOf, inside, placesOf, reachedBy } from "./Sections.ts";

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

const RemoveForm = Form.about("RemoveForm", CategoryId, {
  /** Where goes what is in it. */
  input: Schema.Struct({ into: Schema.NullOr(CategoryId) }),
  command: RemoveCategory,
  needs: "content.delete",
  args: ({ into }, id) => ({ params: { id }, query: into === null ? {} : { into } }),
});

const isEmpty = (categories: ReadonlyArray<CategoryRecord>, { articles, files, id }: CategoryRecord) =>
  Array.every([articles, files], ({ customers, everyone, nobody }) => customers + everyone + nobody === 0) &&
  !Array.some(categories, ({ parentId }) => parentId === id);

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Articles: address } = Router.navigable(StaffRoute);

export const CategoryForms = Html.component({
  name: "CategoryForms",
  props: Schema.Struct({
    route: StaffRoute.subset(["Articles"]),
    categories: Schema.Array(Schema.toType(CategoryRecord)),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => {
        const { categoryId, edit: _, remove, ...search } = $.props.route.search;
        // The list does not show a section any more that is gone.
        const shown = categoryId === undefined || categoryId === remove ? {} : { categoryId };
        return $.run(address.push({ search: { ...search, ...shown } }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { categories, route } = h.props;
      const { edit, remove, ...search } = route.search;
      const { common } = words.messages;
      const own = texts.content.categories;
      const back = StaffRoute.Articles.href({ search });
      const saved = { Sent: () => Message.Saved() };

      /** All sections but one and those in it. */
      const besides = (id: CategoryId | null) => {
        const left = id === null ? [] : inside(categories, id);
        return choicesOf(
          placesOf(
            words,
            Array.filter(categories, (one) => !Array.contains(left, one.id)),
          ),
        );
      };

      /** What others than now will see after a change. */
      const follows = (category: CategoryRecord, next: Parameters<typeof reachedBy>[2]) => {
        const reached = reachedBy(categories, category, next);
        const effects = Array.flatMap(
          [
            { icon: "book" as const, name: texts.titles.Articles, count: reached.articles },
            { icon: "file" as const, name: texts.titles.Downloads, count: reached.files },
          ],
          ({ count, ...effect }): ReadonlyArray<Effect> =>
            count === 0 ? [] : [{ ...effect, end: words.format.number(count) }],
        );
        return Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects);
      };

      const inputs = (
        fields: Fields.Fields<typeof Message.Type, typeof CategoryInput.Encoded>,
        category: CategoryRecord | null,
      ) => {
        const readers = fields.cell("readers");
        const parent = fields.cell("parentId");
        return fields.form(
          fields.translated(fields.cell("name"), { label: own.name }),
          fields.optionalSelect(parent, {
            label: own.parent,
            none: own.top,
            options: besides(category?.id ?? null),
          }),
          fields.radios(readers, { label: own.readers, options: readersIn(words) }),
          category !== null && follows(category, { parentId: parent.value, readers: readers.value }),
          fields.finish(
            common.save,
            back,
            "main",
            category !== null &&
              visit.may("content.delete") &&
              LinkButton(h, {
                label: common.remove,
                look: "text",
                href: StaffRoute.Articles.href({ search: { ...search, remove: category.id } }),
              }),
          ),
        );
      };

      return h.div.children(
        Editing(h, edit, categories, {
          adding: {
            title: own.add,
            form: () =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    name: {},
                    parentId: null,
                    readers: "everyone",
                    // It comes after those that are there.
                    position: Array.reduce(categories, 0, (most, { position }) => Math.max(most, position + 1)),
                  },
                },
                onEmit: saved,
                view: (form) => inputs(Fields.of(h, words, form), null),
              }),
          },
          changing: {
            title: own.edit,
            form: (category) =>
              EditForm(h, {
                props: { subject: category.id, initial: filled(category) },
                onEmit: saved,
                view: (form) => inputs(Fields.of(h, words, form), category),
              }),
          },
        }),
        Removing(h, remove, categories, {
          title: ({ name }) => texts.catalog.question(words.translate(name)),
          form: (category) =>
            RemoveForm(h, {
              // A section with something in it is not gone before somebody has said where that goes.
              props: { subject: category.id, initial: { into: isEmpty(categories, category) ? null : "" } },
              onEmit: saved,
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const { path, set, value } = fields.cell("into");
                return fields.form(
                  value === null
                    ? h.p.class("faint").children(own.empty)
                    : fields.select({ path, set, value }, { label: own.into, options: besides(category.id) }),
                  // As long as nothing is chosen, nothing goes anywhere.
                  value !== null && value !== "" && follows(category, { parentId: value, readers: "everyone" }),
                  fields.finish(common.remove, back, "bad"),
                );
              },
            }),
        }),
      );
    },
  })
  .pipe(Component.provide([AddCategory.layer, EditCategory.layer, RemoveCategory.layer]));
