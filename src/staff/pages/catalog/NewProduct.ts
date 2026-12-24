/** The short form in front of a list that begins with a product or an add-on. Its own pages have everything else about it. */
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
import type { PackageServer } from "#domain/Packages";
import { PaidCycle } from "#domain/Prices";
import { noNumber } from "#domain/Problem";
import { ProductStart } from "#domain/Products";
import { ProductKind } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { brought, ModuleFields } from "../../ModuleFields.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { blankPlan } from "./DeliveryInputs.ts";
import {
  GetCatalogChoices,
  ListProductGroups,
  ListProducts,
  newShelf,
  ProductChecks,
  ShelfFields,
  type Shelves,
} from "./Parts.ts";
import { choosingPackage, ListPackageServers, serversOf } from "./ServerPackages.ts";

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

const Beginning = Schema.Struct({
  isAddon: Schema.Boolean,
  /** Whether it is for sale as soon as the form is sent. */
  status: ProductStart.fields.status,
  /** Where the page is without this form. */
  back: Schema.String,
});
type Beginning = typeof Beginning.Type;

/** An add-on, or a product in the first group if there is one, that nobody has said anything about yet. */
const blankStart = ({ groups }: Shelves, { isAddon, status }: Pick<Beginning, "isAddon" | "status">): Values => ({
  name: {},
  kind: isAddon ? "other" : "hosting",
  plan: null,
  place: isAddon ? { _tag: "Addon", parents: [] } : newShelf(groups),
  price: noNumber,
  cycle: "monthly",
  status,
});

const StartInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    back,
    currencies: [currency, ...others],
    panels: known,
    servers,
    shelves,
  }: {
    readonly servers: ReadonlyArray<PackageServer>;
    readonly shelves: Shelves;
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
  const { groups } = shelves;
  const { place, plan, status } = form.whole.value;

  /** What the plan is called at the panel. A panel without plans asks for all that it has to know. */
  const planOf = (chosen: NonNullable<Values["plan"]>) => {
    const inputs = Array.flatMap(known, (panel) => {
      const { fields: all, name, plan: named } = panel;
      const asked = named === null ? all : Array.filter(all, (field) => field.name === named);
      return name === chosen.name
        ? choosingPackage(brought(words, asked), panel, chosen, serversOf(servers, { plan: chosen, serverGroup: "" }))
        : [];
    });
    return ModuleFields(h, fields, Form.at({ ...cell("plan"), value: chosen }, "settings"), { inputs });
  };

  return fields.form(
    fields.translated(cell("name"), { label: common.name }),
    place._tag === "Addon" &&
      ProductChecks(
        h,
        words,
        texts,
        fields,
        {
          path: "place.parents",
          value: place.parents,
          set: (parents) => ({ ...form.whole.value, place: { ...place, parents } }),
        },
        { groups, products: Array.filter(shelves.products, (one) => one.place !== null) },
        { label: common.forProducts },
      ),
    place._tag !== "Addon" &&
      fields.select(cell("kind"), {
        label: own.kind,
        options: Array.map(ProductKind.literals, (value) => ({ value, label: productKind[value] })),
      }),
    place._tag !== "Addon" &&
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
          none: own.noPanel,
          options: Array.map(known, ({ label, name }) => ({ value: name, label: words.translate(label) })),
        },
      ),
    plan !== null && planOf(plan),
    ...(place._tag === "Addon"
      ? []
      : ShelfFields(
          fields,
          { path: "place", value: place, set: (next) => ({ ...form.whole.value, place: next }) },
          groups,
          words,
          texts,
        )),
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
    fields.finish(status === "draft" ? own.start : own.list, back),
  );
};

const Message = UiSchema.TaggedEnum({ Started: { id: ProductId } });

export const NewProduct = Html.component({
  name: "NewProduct",
  props: Beginning,
  model: Schema.Null,
  message: Message,
  events: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListProductGroups, args: () => ({}) },
    products: { query: ListProducts, args: () => ({}) },
    others: { query: GetCatalogChoices, args: () => ({}) },
    servers: { query: ListPackageServers, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { currencies } = visit.site;
      const { catalog } = texts;
      const { back, status } = h.props;
      const { groups, others, products, servers } = h.queries;
      return h.div.children(
        Array.isReadonlyArrayNonEmpty(currencies) &&
          Loaded(
            h,
            words,
            AsyncResult.all({ shelves: AsyncResult.all({ groups, products }), others, servers }),
            ({ others: { panels, served }, servers: all, shelves }) =>
              StartForm(h, {
                props: {
                  subject: null,
                  initial: blankStart(shelves, h.props),
                  success: status === "draft" ? catalog.products.started : catalog.status.listed,
                },
                onEmit: { Sent: ({ result }) => Message.Started({ id: result }) },
                view: (form) =>
                  StartInputs(h, words, texts, form, {
                    shelves,
                    panels: Array.filter(panels, ({ enabled, name }) => enabled && Array.contains(served, name)),
                    servers: all,
                    currencies,
                    back,
                  }),
              }),
          ),
      );
    },
  })
  .pipe(
    Component.provide([
      ListProductGroups.layer,
      ListProducts.layer,
      GetCatalogChoices.layer,
      ListPackageServers.layer,
      StartProduct.layer,
    ]),
  );
