import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { PromotionId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListProductGroups, ListProducts } from "./Parts.ts";
import { EditForm, EditPromotion, filled, PromotionInputs } from "./PromotionForm.ts";

class GetPromotion extends UiHttpApi.QueryService<GetPromotion>()("staff/GetPromotion", {
  ...queries,
  group: "catalog",
  endpoint: "promotion",
}) {}
class RemovePromotion extends UiHttpApi.CommandService<RemovePromotion>()("staff/RemovePromotion", {
  ...commands,
  group: "catalog",
  endpoint: "removePromotion",
}) {}

const RemoveButton = Action.make("RemoveButton", PromotionId, {
  command: RemovePromotion,
  needs: "catalog.delete",
  args: (id) => ({ params: { id } }),
});

const { Promotions: list } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Removed: {} });

export const Promotion = Html.component({
  name: "Promotion",
  props: Schema.Struct({ route: StaffRoute.subset(["Promotion"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    promotion: { query: GetPromotion, args: ({ props: { route } }) => ({ params: route.params }) },
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Removed: ($) => $.run(list.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { groups, products, promotion: wanted } = h.queries;
      const found = AsyncResult.all({ promotion: wanted, shelves: AsyncResult.all({ groups, products }) });
      return LoadedPage(h, words, found, ({ promotion, shelves }) =>
        Page(h, {
          props: { title: promotion.code },
          view: (page) =>
            h.section.class("stack").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  RemoveButton(h, {
                    props: {
                      subject: promotion.id,
                      label: words.messages.common.remove,
                      look: "bad",
                      doubt: {
                        question: texts.catalog.question(promotion.code),
                        consequence: texts.catalog.consequence,
                      },
                    },
                    onEmit: { Done: () => Message.Removed() },
                  }),
                ],
              }),
              EditForm(h, {
                props: { subject: promotion.id, initial: filled(promotion) },
                view: (form) => PromotionInputs(h, words, texts, form, shelves, visit.site.currencies),
              }),
            ),
        }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetPromotion.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      EditPromotion.layer,
      RemovePromotion.layer,
    ]),
  );
