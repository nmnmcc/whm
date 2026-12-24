/** Where an article of the help begins. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { ArticleInput } from "#domain/Content";
import { ArticleId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { articleFields } from "./ArticleFields.ts";
import { ListPictures, newestOf, PictureForm } from "./PictureForm.ts";
import { ListCategories, ListDownloads } from "./Sections.ts";

class AddArticle extends UiHttpApi.CommandService<AddArticle>()("staff/AddArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "addArticle",
}) {}

const AddForm = Form.make("AddForm", {
  input: ArticleInput,
  command: AddArticle,
  args: (payload) => ({ payload }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: ArticleId } });

const { Article: address } = Router.navigable(StaffRoute);

export const NewArticle = Html.component({
  name: "NewArticle",
  props: Schema.Struct({ route: StaffRoute.subset(["NewArticle"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    categories: { query: ListCategories, args: () => ({}) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    downloads: { query: ListDownloads, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { articles: own, categories: sections } = texts.content;
      return Page(h, {
        props: { title: texts.titles.NewArticle },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.categories, (categories) =>
              Array.isReadonlyArrayEmpty(categories)
                ? h.p
                    .class("notice row")
                    .children(
                      own.noCategories,
                      h.a.attr("href", StaffRoute.Categories.href({ search: { edit: "new" } })).children(sections.add),
                    )
                : h.div.class("beside").children(
                    AddForm(h, {
                      props: {
                        subject: null,
                        initial: {
                          title: {},
                          body: {},
                          categoryId: categories.length === 1 ? (categories[0]?.id ?? "") : "",
                          readers: "everyone",
                          position: 0,
                          tags: [],
                        },
                      },
                      onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                      view: (form) =>
                        articleFields(Fields.of(h, words, form), h.reads, {
                          categories,
                          pictures: newestOf(h.queries.pictures),
                          downloads: newestOf(h.queries.downloads),
                          back: StaffRoute.Articles.href(),
                        }),
                    }),
                    h.aside.class("card").children(PictureForm(h, { props: { isMain: false } })),
                  ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListCategories.layer, ListPictures.layer, ListDownloads.layer, AddArticle.layer]));
