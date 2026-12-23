/** The short form in front of a page that puts a product on sale. The page of the product has everything else about it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { type Wording, Words } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { ProductId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { PaidCycle } from "#domain/Prices";
import { noNumber } from "#domain/Problem";
import type { ProductGroupView } from "#domain/ProductGroups";
import { ProductStart } from "#domain/Products";
import { ProductKind } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { brought, ModuleFields } from "../../ModuleFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCatalogChoices, ListProductGroups } from "./Parts.ts";
import { blankPlan } from "./ProductForm.ts";

class StartProduct extends UiHttpApi.CommandService<StartProduct>()("staff/StartProduct", {
  ...commands,
  group: "catalog",
  endpoint: "startProduct",
}) {}

type Values = typeof ProductStart.Encoded;

const StartForm = Form.make("StartForm", {
  input: ProductStart,
  command: StartProduct,
  args: (payload) => ({ payload }),
  needs: "catalog.change",
});

type Groups = ReadonlyArray<ProductGroupView>;

const newGroup = { _tag: "New", name: {} } as const;

/** A product that nobody has said anything about yet, in the first group if there is one. */
const blankStart = (groups: Groups): Values => ({
  name: {},
  kind: "hosting",
  plan: null,
  group: Array.isReadonlyArrayNonEmpty(groups) ? { _tag: "Existing", id: groups[0].id } : newGroup,
  price: noNumber,
  cycle: "monthly",
});

const StartInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    back,
    currencies: [currency, ...others],
    groups,
    panels: known,
  }: {
    readonly groups: Groups;
    readonly panels: CatalogChoices["panels"];
    /** The default one first. */
    readonly currencies: Array.NonEmptyReadonlyArray<Currency>;
    /** Where the page is without this form. */
    readonly back: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  const { cell } = fields;
  const { catalog: common } = texts;
  const own = common.products;
  const { cycle, productKind } = words.messages.vocabulary;
  const { group, plan } = form.whole.value;

  /** What the plan is called at the panel. A panel without plans asks for all that it has to know. */
  const planOf = (chosen: NonNullable<Values["plan"]>) => {
    const inputs = Array.flatMap(known, ({ fields: all, name, plan: named }) =>
      name === chosen.name
        ? brought(words, named === null ? all : Array.filter(all, (field) => field.name === named))
        : [],
    );
    return ModuleFields(h, fields, Form.at({ ...cell("plan"), value: chosen }, "settings"), { inputs });
  };

  return fields.form(
    h.p(own.begin),
    fields.translated(cell("name"), { label: common.name }),
    fields.select(cell("kind"), {
      label: own.kind,
      options: Array.map(ProductKind.literals, (value) => ({ value, label: productKind[value] })),
    }),
    Array.isReadonlyArrayNonEmpty(known) &&
      fields.optionalSelect(
        {
          path: "plan",
          value: plan?.name ?? null,
          set: (chosen) => ({
            ...form.whole.value,
            plan: Option.getOrNull(
              Option.map(
                Array.findFirst(known, ({ name }) => name === chosen),
                blankPlan,
              ),
            ),
          }),
        },
        {
          label: own.panel,
          hint: own.panelHint,
          none: own.noPanel,
          options: Array.map(known, ({ label, name }) => ({ value: name, label: words.translate(label) })),
        },
      ),
    plan !== null && planOf(plan),
    Array.isReadonlyArrayNonEmpty(groups) &&
      fields.select(
        {
          path: "group",
          value: group._tag === "New" ? "new" : group.id,
          set: (id) => ({ ...form.whole.value, group: id === "new" ? newGroup : { _tag: "Existing", id } }),
        },
        {
          label: own.group,
          options: [
            ...Array.map(groups, ({ id, name }) => ({ value: id, label: words.translate(name) })),
            { value: "new", label: own.newGroup },
          ],
        },
      ),
    group._tag === "New" &&
      fields.translated(
        {
          path: "group.name",
          value: group.name,
          set: (name) => ({ ...form.whole.value, group: { ...group, name } }),
        },
        { label: own.groupName, hint: own.groupHint },
      ),
    h.div.class("columns").children(
      fields.amount(cell("price"), currency, {
        label: common.prices.price,
        hint: Array.isReadonlyArrayNonEmpty(others) ? own.priceHint : undefined,
      }),
      fields.select(cell("cycle"), {
        label: own.payType,
        options: Array.map(PaidCycle.literals, (value) => ({ value, label: cycle[value] })),
      }),
    ),
    fields.finish(own.sell, back),
  );
};

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId } });

export const NewProduct = Html.component({
  name: "NewProduct",
  props: Schema.Struct({
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { currencies } = visit.site;
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(currencies) &&
          Loaded(
            h,
            words,
            AsyncResult.all({ groups: h.queries.groups, others: h.queries.others }),
            ({ groups, others: { panels, served } }) =>
              StartForm(h, {
                props: { subject: null, initial: blankStart(groups), success: texts.catalog.products.sold },
                onEmit: { Sent: ({ result }) => Message.Started({ id: result }) },
                view: (form) =>
                  StartInputs(h, words, texts, form, {
                    groups,
                    panels: Array.filter(panels, ({ enabled, name }) => enabled && Array.contains(served, name)),
                    currencies,
                    back: h.props.back,
                  }),
              }),
          ),
      );
    },
  })
  .pipe(Component.provide([ListProductGroups.layer, GetCatalogChoices.layer, StartProduct.layer]));
