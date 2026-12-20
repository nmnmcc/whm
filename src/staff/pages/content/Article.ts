/** An article of the help, for those who write it. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded, LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Badge, Facts, Moment } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { ArticleInput } from "#domain/Content";
import { ArticleId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { articleFields } from "./ArticleFields.ts";
import { ListCategories } from "./Sections.ts";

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

const EditForm = Form.about("EditForm", ArticleId, {
  input: ArticleInput,
  command: EditArticle,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ArticleInput);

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
  reads: { words: Words, texts: Texts },
  queries: {
    article: { query: GetArticle, args: ({ props }) => ({ params: props.route.params }) },
    categories: { query: ListCategories, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { articles: own } = texts.content;
      return LoadedPage(h, words, h.queries.article, (article) => {
        const { hidden, id, title, updatedAt, useful, views } = article;
        const name = words.translate(title);
        return Page(h, {
          props: { title: name },
          view: (page) =>
            h.section.class("stack").children(
              h.div
                .class("row-apart")
                .children(
                  page.title(h.h1),
                  hidden
                    ? Badge(h, "quiet", own.hidden)
                    : h.a
                        .attrs({ href: CustomerRoute.Article.href({ params: { id } }), rel: "external" })
                        .children(own.look),
                ),
              h.div.class("beside").children(
                Loaded(h, words, h.queries.categories, (categories) =>
                  EditForm(h, {
                    props: { subject: id, initial: filled(article) },
                    view: (form) =>
                      articleFields(Fields.of(h, words, form), h.reads, categories, StaffRoute.Articles.href()),
                  }),
                ),
                h.aside.class("stack").children(
                  h.div.class("card").children(
                    Facts(h, [
                      [own.changed, Moment(h, words, updatedAt)],
                      [own.views, words.format.number(views)],
                      [own.useful, words.format.number(useful)],
                    ]),
                  ),
                  RemoveButton(h, {
                    props: {
                      subject: id,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: { question: own.question(name), consequence: own.consequence },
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
  .pipe(Component.provide([GetArticle.layer, ListCategories.layer, EditArticle.layer, RemoveArticle.layer]));
