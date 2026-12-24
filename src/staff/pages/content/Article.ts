/** An article of the help, for those who write it. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Status, Facts, Moment } from "#components/Show";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ArticleCounts, ArticleInput } from "#domain/Content";
import { ArticleId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { articleFields } from "./ArticleFields.ts";
import { ListPictures, newestOf, PictureForm } from "./PictureForm.ts";
import { ListCategories, ListDownloads, shareOf } from "./Sections.ts";

class GetArticle extends UiHttpApi.QueryService<GetArticle>()("staff/GetArticle", {
  ...queries,
  group: "staffContent",
  endpoint: "article",
}) {}
class EditArticle extends UiHttpApi.CommandService<EditArticle>()("staff/EditArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "editArticle",
}) {}
class RemoveArticle extends UiHttpApi.CommandService<RemoveArticle>()("staff/RemoveArticle", {
  ...commands,
  group: "staffContent",
  endpoint: "removeArticle",
}) {}

class SetCounts extends UiHttpApi.CommandService<SetCounts>()("staff/SetArticleCounts", {
  ...commands,
  group: "staffContent",
  endpoint: "setArticleCounts",
}) {}

const EditForm = Form.about("EditForm", ArticleId, {
  input: ArticleInput,
  command: EditArticle,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ArticleInput);

const CountsForm = Form.about("CountsForm", ArticleId, {
  input: ArticleCounts,
  command: SetCounts,
  args: (payload, id) => ({ params: { id }, payload }),
});

const RemoveButton = Action.make("RemoveButton", ArticleId, {
  command: RemoveArticle,
  needs: "content.delete",
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Removed: {} });

const { Articles: address } = Router.navigable(StaffRoute);

export const Article = Html.component({
  name: "Article",
  props: Schema.Struct({ route: StaffRoute.subset(["Article"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    article: { query: GetArticle, args: ({ props }) => ({ params: props.route.params }) },
    categories: { query: ListCategories, args: () => ({}) },
    pictures: { query: ListPictures, args: () => ({ query: {} }) },
    downloads: { query: ListDownloads, args: () => ({ query: {} }) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { articles: own } = texts.content;
      return LoadedPage(h, words, h.queries.article, (article) => {
        const { id, readers, title, updatedAt, useful, useless, views } = article;
        const votes = useful + useless;
        const name = words.translate(title);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, {
                title: page.title(h.h1),
                state: readers !== "everyone" && Status(h, "quiet", words.messages.vocabulary.readers[readers]),
                actions: [
                  readers === "everyone" &&
                    h.a
                      .class("button")
                      .attrs({ href: CustomerRoute.Article.href({ params: { id } }), rel: "external" })
                      .children(own.look),
                ],
              }),
              h.div.class("beside").children(
                Loaded(h, words, h.queries.categories, (categories) =>
                  EditForm(h, {
                    props: { subject: id, initial: filled(article) },
                    view: (form) =>
                      articleFields(Fields.of(h, words, form), h.reads, {
                        categories,
                        pictures: newestOf(h.queries.pictures),
                        downloads: newestOf(h.queries.downloads),
                        back: StaffRoute.Articles.href(),
                      }),
                  }),
                ),
                h.aside.class("stack").children(
                  h.div.class("card").children(
                    Facts(h, [
                      [own.changed, Moment(h, words, updatedAt)],
                      [own.views, words.format.number(views)],
                      [own.useful, votes === 0 ? null : own.ofVotes(...shareOf(words, useful, votes))],
                    ]),
                    Unfold(
                      h,
                      own.counts,
                      CountsForm(h, {
                        props: { subject: id, initial: { views, useful, useless } },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          return fields.form(
                            fields.integer(fields.cell("views"), { label: own.views }),
                            fields.integer(fields.cell("useful"), { label: own.useful }),
                            fields.integer(fields.cell("useless"), { label: own.useless }),
                            fields.save(),
                          );
                        },
                      }),
                    ),
                  ),
                  h.div.class("card").children(PictureForm(h, { props: { isMain: false } })),
                  RemoveButton(h, {
                    props: {
                      subject: id,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: { question: texts.catalog.question(name), consequence: texts.catalog.consequence },
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetArticle.layer,
      ListCategories.layer,
      ListPictures.layer,
      ListDownloads.layer,
      EditArticle.layer,
      SetCounts.layer,
      RemoveArticle.layer,
    ]),
  );
