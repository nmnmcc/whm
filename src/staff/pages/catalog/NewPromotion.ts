/** Adds a promotion, or many that are alike, each with a code of its own that nobody can guess. */
import { Array, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Choices } from "#components/Views";
import { Words } from "#components/Words";
import { PromotionId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import { PromotionBatch, PromotionCode, PromotionInput, type PromotionView } from "#domain/Promotions";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCatalogChoices, ListProductGroups, ListProducts } from "./Parts.ts";
import { blank, filled, GetPromotion, type Offered, PromotionInputs, termsOf } from "./PromotionForm.ts";

class AddPromotion extends UiHttpApi.CommandService<AddPromotion>()("staff/AddPromotion", {
  ...commands,
  group: "catalog",
  endpoint: "addPromotion",
}) {}
class AddPromotions extends UiHttpApi.CommandService<AddPromotions>()("staff/AddPromotions", {
  ...commands,
  group: "catalog",
  endpoint: "addPromotions",
}) {}

const AddForm = Form.make("AddForm", {
  input: PromotionInput,
  command: AddPromotion,
  args: (payload) => ({ payload }),
});
const BatchForm = Form.make("BatchForm", {
  input: PromotionBatch,
  command: AddPromotions,
  args: (payload) => ({ payload }),
});

const { Promotion: page } = Router.navigable(StaffRoute);

const Codes = Schema.Struct({ prefix: Schema.String, codes: Schema.Array(PromotionCode) });

const Message = UiSchema.TaggedEnum({
  Added: { id: PromotionId },
  /** Many were made. Nobody sees all of their codes together again. */
  Made: { made: Codes },
});

/** What a new one takes over from the one that it is a copy of: everything but its code. */
const copied = (from: PromotionView | undefined): Omit<typeof PromotionInput.Encoded, "code"> =>
  from === undefined ? { ...blank, maxUses: null } : Struct.omit(filled(from), ["code"]);

export const NewPromotion = Html.component({
  name: "NewPromotion",
  props: Schema.Struct({ route: StaffRoute.subset(["NewPromotion"]) }),
  model: Schema.Struct({ made: Schema.NullOr(Codes) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    from: {
      query: GetPromotion,
      args: ({ props: { route } }) =>
        route.search.from === undefined ? undefined : { params: { id: route.search.from } },
    },
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    choices: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => ({ made: null }),
    update: {
      Added: ($, { id }) => $.run(page.push({ params: { id } }).pipe(Command.asNoop)),
      Made: (_, { made }) => ({ made }),
    },
    view: (h, { made }) => {
      const { texts, visit, words } = h.reads;
      const own = texts.catalog.promotions;
      const { search } = h.props.route;
      const { choices, from, groups, products } = h.queries;
      const isSeveral = search.codes === "several";

      const One = (offered: Offered, initial: ReturnType<typeof copied>) =>
        AddForm(h, {
          key: "one",
          props: { subject: null, initial: { ...initial, code: "" }, success: null },
          onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const maxUses = fields.cell("maxUses");
            return fields.sections(
              PromotionInputs(h, words, texts, fields, termsOf(form.whole), offered, {
                code: fields.text(fields.cell("code"), { label: own.code, hint: own.codeHint }),
                uses: fields.optionalInteger(maxUses, { label: own.maxUses, none: own.unlimited }),
                maxUses: maxUses.value,
              }),
              fields.save(),
            );
          },
        });

      const Several = (offered: Offered, initial: ReturnType<typeof copied>) =>
        BatchForm(h, {
          key: "several",
          props: {
            subject: null,
            initial: { prefix: "", count: noNumber, promotion: Struct.omit(initial, ["maxUses"]) },
            success: null,
          },
          onEmit: { Sent: ({ result: codes, values }) => Message.Made({ made: { prefix: values.prefix, codes } }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const count = fields.cell("count");
            return fields.sections(
              PromotionInputs(h, words, texts, fields, fields.cell("promotion"), offered, {
                code: fields.text(fields.cell("prefix"), { label: own.batch.prefix, hint: own.batch.prefixHint }),
                uses: fields.integer(count, { label: own.batch.count }),
                maxUses: Number.isInteger(count.value) ? count.value : null,
              }),
              fields.save(),
            );
          },
        });

      const Made = ({ codes, prefix }: typeof Codes.Type) =>
        h.section.class("form").children(
          h.p.attr("role", "status").children(own.batch.made(words.format.count(codes.length))),
          h.textarea
            .attrs({ readonly: "", rows: "12", "aria-label": own.batch.several })
            .prop("value", Array.join(codes, "\n")),
          h.div.class("row").children(
            Copyable(h, { props: { text: Array.join(codes, "\n"), label: own.batch.copy } }),
            LinkButton(h, {
              label: own.batch.show,
              href: StaffRoute.Promotions.href({ search: { search: prefix } }),
            }),
          ),
        );

      const known = AsyncResult.all({
        // Without one to copy there is nothing to wait for.
        from: search.from === undefined ? AsyncResult.success(undefined) : from,
        data: AsyncResult.all({ choices, groups, products }),
      });
      return LoadedPage(h, words, known, ({ data, from: original }) => {
        const offered: Offered = {
          shelves: { groups: data.groups, products: data.products },
          customerGroups: data.choices.customerGroups,
          currencies: visit.site.currencies,
        };
        const initial = copied(original);
        return Page(h, {
          props: { title: texts.titles.NewPromotion },
          view: (heading) =>
            h.section.class("stack stack-l").children(
              Head(h, { title: heading.title(h.h1) }),
              ...(made === null
                ? [
                    Choices(
                      h,
                      own.code,
                      Array.map(["one", "several"] as const, (which) => ({
                        label: own.batch[which],
                        isCurrent: isSeveral === (which === "several"),
                        href: StaffRoute.NewPromotion.href({
                          search: {
                            ...Struct.omit(search, ["codes"]),
                            ...(which === "several" ? { codes: which } : {}),
                          },
                        }),
                      })),
                    ),
                    isSeveral ? Several(offered, initial) : One(offered, initial),
                  ]
                : [Made(made)]),
            ),
        });
      });
    },
  })
  .pipe(
    Component.provide([
      GetPromotion.layer,
      ListProductGroups.layer,
      ListProducts.layer,
      GetCatalogChoices.layer,
      AddPromotion.layer,
      AddPromotions.layer,
    ]),
  );
