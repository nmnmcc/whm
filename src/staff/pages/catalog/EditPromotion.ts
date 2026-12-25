/** Changes a promotion. The prices that were agreed with it before stay as they are. */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { PromotionId } from "#domain/Ids";
import { PromotionInput } from "#domain/Promotions";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCatalogChoices, ListProductGroups, ListProducts } from "./Parts.ts";
import { filled, GetPromotion, PromotionInputs, termsOf } from "./PromotionForm.ts";

class ChangePromotion extends UiHttpApi.CommandService<ChangePromotion>()("staff/ChangePromotion", {
  ...commands,
  group: "catalog",
  endpoint: "editPromotion",
}) {}

const EditForm = Form.about("EditForm", PromotionId, {
  input: PromotionInput,
  command: ChangePromotion,
  args: (payload, id) => ({ params: { id }, payload }),
});

const { Promotion: page } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const EditPromotion = Html.component({
  name: "EditPromotion",
  props: Schema.Struct({ route: StaffRoute.subset(["EditPromotion"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    promotion: { query: GetPromotion, args: ({ props: { route } }) => ({ params: route.params }) },
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(page.push({ params: $.props.route.params }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.catalog.promotions;
      const { choices: others, groups: shelves, products: all, promotion: wanted } = h.queries;
      const known = AsyncResult.all({ choices: others, groups: shelves, products: all, promotion: wanted });
      return LoadedPage(h, words, known, ({ choices, groups, products, promotion }) =>
        Page(h, {
          props: { title: texts.titles.EditPromotion },
          view: (heading) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: heading.title(h.h1), about: promotion.code }),
              EditForm(h, {
                props: { subject: promotion.id, initial: filled(promotion) },
                onEmit: { Sent: () => Message.Saved() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const maxUses = fields.cell("maxUses");
                  return fields.sections(
                    PromotionInputs(
                      h,
                      words,
                      texts,
                      fields,
                      termsOf(form.whole),
                      {
                        shelves: { groups, products },
                        customerGroups: choices.customerGroups,
                        currencies: visit.site.currencies,
                      },
                      {
                        code: fields.text(fields.cell("code"), { label: own.code, hint: own.codeHint }),
                        uses: fields.optionalInteger(maxUses, { label: own.maxUses, none: own.unlimited }),
                        maxUses: maxUses.value,
                      },
                    ),
                    fields.save(),
                  );
                },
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
      GetCatalogChoices.layer,
      ChangePromotion.layer,
    ]),
  );
