/** The form for a product, whether it is new or there already. */
import { Array, Match, Option, pipe, Record, Result, Schema, SchemaTransformation, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { ProductId, type TraitId } from "#domain/Ids";
import { fieldsOf, PanelName, PanelPlan, panels } from "#domain/Modules";
import type { OptionGroupEntry } from "#domain/Options";
import { Delivery, type Payment, ProductInput, type ProductView } from "#domain/Products";
import { type DaysAhead, earliest } from "#domain/Renewals";
import { ProductKind, Quantities, Setup } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { blankSettings, type Inputs, ModuleFields, ModuleSettings } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";
import { searchFields } from "../../SearchFields.ts";
import { DaysAheadFields } from "../DaysAheadFields.ts";
import {
  followingSlug,
  GetCatalogChoices,
  ListCurrencies,
  ListOptionGroups,
  ListProductGroups,
  ListProducts,
  ProductChecks,
  type Shelves,
} from "./Parts.ts";
import { OnetimeFields, RecurringFields } from "./PriceFields.ts";

export class AddProduct extends UiHttpApi.CommandService<AddProduct>()("staff/AddProduct", {
  ...commands,
  group: "catalog",
  endpoint: "addProduct",
}) {}
export class EditProduct extends UiHttpApi.CommandService<EditProduct>()("staff/EditProduct", {
  ...commands,
  group: "catalog",
  endpoint: "editProduct",
}) {}

const all = { args: () => ({}) };

/** What can be chosen in the form. */
export const choices = {
  groups: { query: ListProductGroups, ...all },
  products: { query: ListProducts, ...all },
  optionGroups: { query: ListOptionGroups, ...all },
  currencies: { query: ListCurrencies, ...all },
  others: { query: GetCatalogChoices, ...all },
};
/** What was found of it. A component gives its queries only by their names. */
export const choicesIn = ({ currencies, groups, optionGroups, others, products }: ChoicesFound) =>
  AsyncResult.all({ currencies, groups, optionGroups, others, products });
export const choiceLayers = [
  ListProductGroups.layer,
  ListProducts.layer,
  ListOptionGroups.layer,
  ListCurrencies.layer,
  GetCatalogChoices.layer,
] as const;

interface Choices extends Shelves {
  readonly optionGroups: ReadonlyArray<OptionGroupEntry>;
  readonly currencies: ReadonlyArray<CurrencyView>;
  readonly others: CatalogChoices;
}

type Found<A> = AsyncResult.AsyncResult<A, Failure>;
type ChoicesFound = { readonly [Key in keyof Choices]: Found<Choices[Key]> };

/** The form can hold the settings of any panel. What is wrong with them is said by the one that is chosen. */
const Plan = Schema.Struct({ name: PanelName, settings: ModuleSettings }).pipe(
  Schema.decodeTo(PanelPlan, SchemaTransformation.passthrough({ strict: false })),
);
const { Account, Feature } = Delivery.cases;
const InputDelivery = Schema.TaggedUnion({
  Staff: {},
  Account: { plan: Plan, serverGroup: Account.fields.serverGroup },
  Feature: { feature: Feature.fields.feature },
});
const Input = ProductInput.mapFields(Struct.assign({ delivery: InputDelivery }));
type Values = typeof Input.Encoded;

export const AddForm = Form.make("AddForm", {
  input: Input,
  command: AddProduct,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", ProductId, {
  input: Input,
  command: EditProduct,
  args: (payload, id) => ({ params: { id }, payload }),
  // The stock goes on changing with the orders, and only what someone types now replaces it.
  forget: Struct.omit(["stock"]),
});

const filled = Form.filled(Input);
export const filledWith = (product: ProductView): Values => filled(Struct.omit(product, ["stock"]));

/** A new product in a group of the store, or a new add-on if there is no group. */
export const blank = (groupId: string | null): Values => ({
  place: groupId === null ? null : { groupId, slug: "", traits: {} },
  name: {},
  description: {},
  kind: groupId === null ? "other" : "hosting",
  delivery: { _tag: "Staff" },
  suspendsParent: false,
  payment: blankPayments.Recurring,
  quantities: "one",
  setup: "payment",
  requireDomain: groupId !== null,
  stock: null,
  taxable: true,
  hidden: false,
  retired: false,
  welcomeTemplateId: null,
  termDays: null,
  farewellTemplateId: null,
  upgrades: [],
  addons: [],
  parents: [],
  optionGroups: [],
});

const blankPayments = {
  Free: { _tag: "Free" },
  Onetime: { _tag: "Onetime", prices: [] },
  Recurring: { _tag: "Recurring", prices: [], billingDay: null, chargeNextDays: 0, periods: null, renewAhead: null },
} as const satisfies { readonly [Tag in Payment["_tag"]]: typeof Payment.Encoded & { readonly _tag: Tag } };

const inputs: Readonly<Record<PanelName, Inputs>> = {
  cpanel: fieldsOf(panels.cpanel.settings),
  directadmin: fieldsOf(panels.directadmin.settings),
  enhance: fieldsOf(panels.enhance.settings),
  hestiacp: fieldsOf(panels.hestiacp.settings),
  interworx: fieldsOf(panels.interworx.settings),
  plesk: fieldsOf(panels.plesk.settings),
  proxmox: fieldsOf(panels.proxmox.settings),
  virtualizor: fieldsOf(panels.virtualizor.settings),
  solusvm1: fieldsOf(panels.solusvm1.settings),
  solusvm2: fieldsOf(panels.solusvm2.settings),
  hetzner: fieldsOf(panels.hetzner.settings),
  pterodactyl: fieldsOf(panels.pterodactyl.settings),
  virtualmin: fieldsOf(panels.virtualmin.settings),
};

const named = <A extends string>(names: Readonly<Record<A, string>>, values: ReadonlyArray<A>) =>
  Array.map(values, (value) => ({ value, label: names[value] }));

export const ProductInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  { currencies, groups, optionGroups, others, products }: Choices,
  /** The product as it is now, unless it is a new one. */
  product?: ProductView,
) => {
  const fields = Fields.of(h, words, form);
  const { vocabulary } = words.messages;
  const { catalog: common } = texts;
  const own = common.products;
  const { whole } = form;
  const { delivery, payment, place, stock } = whole.value;
  const called = fields.cell("name");
  const rest = Array.filter(products, ({ id }) => id !== product?.id);
  const [inStore, addons] = Array.partition(rest, (other) =>
    other.place === null ? Result.fail(other) : Result.succeed(other),
  );
  const exchanges = place === null ? addons : inStore;
  const listed = <Id extends string>(
    entries: ReadonlyArray<{ readonly id: Id; readonly name: Parameters<Wording["translate"]>[0] }>,
  ) => Array.map(entries, ({ id, name }) => ({ value: id, label: words.translate(name) }));

  /** The prices of the kind of payment that is chosen. */
  const prices = Match.valueTags(payment, {
    Free: () => null,
    Onetime: (onetime) =>
      OnetimeFields(
        h,
        words,
        texts,
        form,
        {
          path: "payment.prices",
          value: onetime.prices,
          set: (next) => ({ ...whole.value, payment: { ...onetime, prices: next } }),
        },
        currencies,
      ),
    Recurring: (recurring) =>
      RecurringFields(
        h,
        words,
        texts,
        form,
        {
          path: "payment.prices",
          value: recurring.prices,
          set: (next) => ({ ...whole.value, payment: { ...recurring, prices: next } }),
        },
        currencies,
      ),
  });

  /** A product whose customers can renew it as early as it says, or else as the settings say. */
  const renewing = (
    recurring: Extract<Values["payment"], { readonly _tag: "Recurring" }>,
    renewAhead: DaysAhead | null,
  ): Values => ({ ...whole.value, payment: { ...recurring, renewAhead } });

  /** What can be said about the account of its own that a service gets. */
  const account = (chosen: Extract<Values["delivery"], { readonly _tag: "Account" }>) => {
    const { plan, serverGroup } = chosen;
    const set = (next: Partial<typeof chosen>): Values => ({ ...whole.value, delivery: { ...chosen, ...next } });
    const serverGroups = pipe(
      others.serverGroups,
      Array.filter(({ module }) => module === plan.name),
      Array.map(({ name: group }) => group),
      // One that has no server any more stays what it is until someone chooses another.
      (names) => (serverGroup === "" || Array.contains(names, serverGroup) ? names : [serverGroup, ...names]),
    );
    return [
      ModuleFields(
        h,
        texts,
        fields,
        {
          path: "delivery.plan.settings",
          value: plan.settings,
          set: (settings) => set({ plan: { ...plan, settings } }),
        },
        { name: plan.name, inputs: inputs[plan.name] },
      ),
      serverGroups.length > 0 &&
        fields.optionalSelect(
          {
            path: "delivery.serverGroup",
            value: serverGroup === "" ? null : serverGroup,
            set: (group) => set({ serverGroup: group ?? "" }),
          },
          {
            label: own.serverGroup,
            none: own.anyServer,
            options: Array.map(serverGroups, (group) => ({ value: group, label: group })),
          },
        ),
    ];
  };

  /** What an add-on changes at the account of its service. */
  const feature = (chosen: Extract<Values["delivery"], { readonly _tag: "Feature" }>) => {
    const cell = (key: "key" | "value") => ({
      path: `delivery.feature.${key}`,
      value: chosen.feature[key],
      set: (text: string): Values => ({
        ...whole.value,
        delivery: { ...chosen, feature: { ...chosen.feature, [key]: text } },
      }),
    });
    return [
      fields.text(cell("key"), { label: own.featureKey, hint: own.featureKeyHint }),
      fields.text(cell("value"), { label: own.featureValue, hint: own.featureValueHint }),
    ];
  };

  /** What a product has of all that its group compares. */
  const traitsIn = (chosen: NonNullable<Values["place"]>) => {
    const cellOf = (id: TraitId) => ({
      path: `place.traits.${id}`,
      value: chosen.traits[id] ?? null,
      set: (had: (typeof chosen.traits)[string] | null): Values => ({
        ...whole.value,
        place: {
          ...chosen,
          traits: had === null ? Record.remove(chosen.traits, id) : Record.set(chosen.traits, id, had),
        },
      }),
    });
    return pipe(
      groups,
      Array.findFirst(({ id }) => id === chosen.groupId),
      Option.map(({ id: edit, traits }) =>
        Array.isReadonlyArrayEmpty(traits)
          ? h.p
              .class("group-hint")
              .children(
                own.notCompared,
                " ",
                h.a.attr("href", StaffRoute.ProductGroups.href({ search: { edit } })).children(own.toTraits),
              )
          : fields.group(
              "place.traits",
              { label: own.traits, hint: own.traitsHint },
              ...Array.map(traits, ({ id, name }) =>
                h.div
                  .key(id)
                  .children(
                    fields.switched(cellOf(id), { label: words.translate(name), start: {} }, (had) =>
                      fields.translated(had, { label: own.traitValue }),
                    ),
                  ),
              ),
            ),
      ),
      Option.getOrNull,
    );
  };

  const mails = Array.map(others.welcomeTemplates, ({ id, name }) => ({ value: id, label: name }));

  const deliveries = {
    Staff: { _tag: "Staff" },
    Feature: { _tag: "Feature", feature: { key: "", value: "" } },
  } as const;
  const ways: ReadonlyArray<{ readonly value: PanelName | keyof typeof deliveries; readonly label: string }> = [
    { value: "Staff", label: own.noPanel },
    ...(place === null ? [{ value: "Feature" as const, label: own.feature }] : []),
    ...Array.map(PanelName.literals, (value) => ({ value, label: panels[value].label })),
  ];

  return fields.sections(
    h.section.class("form").children(
      fields.translated(
        // The address follows the name of a new product.
        product === undefined && place !== null
          ? {
              ...called,
              set: (next) => ({
                ...whole.value,
                name: next,
                place: { ...place, slug: followingSlug(place.slug, { from: called.value, to: next }, words) },
              }),
            }
          : called,
        { label: common.name },
      ),
      place !== null &&
        fields.select(
          {
            path: "place.groupId",
            value: place.groupId,
            // Each group compares its products by something else.
            set: (groupId) => ({
              ...whole.value,
              place: { ...place, groupId, traits: product?.place?.groupId === groupId ? product.place.traits : {} },
            }),
          },
          { label: own.group, options: listed(groups) },
        ),
      fields.translated(fields.cell("description"), { label: common.description, rows: 4 }),
      place !== null && traitsIn(place),
      place !== null &&
        fields.text(
          { path: "place.slug", value: place.slug, set: (slug) => ({ ...whole.value, place: { ...place, slug } }) },
          { label: common.address, hint: common.addressHint },
        ),
      place !== null && searchFields(fields, common, fields.cell("searchTexts")),
    ),
    place === null &&
      ProductChecks(
        h,
        words,
        texts,
        fields,
        fields.cell("parents"),
        { groups, products: inStore },
        {
          label: common.forProducts,
        },
      ),
    h.section.class("stack").children(
      h.h2(own.payment),
      h.div.class("form").children(
        fields.select(
          {
            path: "payment",
            value: payment._tag,
            set: (tag) => ({ ...whole.value, payment: blankPayments[tag] }),
          },
          {
            label: own.payType,
            hint: place === null ? common.addons.pricesHint : undefined,
            options: [
              { value: "Recurring", label: vocabulary.payType.recurring },
              { value: "Onetime", label: vocabulary.payType.onetime },
              { value: "Free", label: vocabulary.payType.free },
            ],
          },
        ),
      ),
      prices,
      payment._tag === "Recurring" &&
        h.div.class("form").children(
          fields.optionalInteger(
            {
              path: "payment.periods",
              value: payment.periods,
              set: (periods) => ({ ...whole.value, payment: { ...payment, periods } }),
            },
            { label: own.periods, hint: own.periodsHint, none: own.endless },
          ),
          place !== null &&
            fields.optionalInteger(
              {
                path: "payment.billingDay",
                value: payment.billingDay,
                set: (billingDay) => ({ ...whole.value, payment: { ...payment, billingDay } }),
              },
              { label: own.billingDay, hint: own.billingDayHint, none: own.dayOfOrder },
            ),
          place !== null &&
            payment.billingDay !== null &&
            fields.integer(
              {
                path: "payment.chargeNextDays",
                value: payment.chargeNextDays,
                set: (chargeNextDays) => ({ ...whole.value, payment: { ...payment, chargeNextDays } }),
              },
              { label: own.chargeNextDays, hint: own.chargeNextDaysHint, unit: own.days },
            ),
          fields.checkbox(
            {
              path: "payment.renewAhead",
              value: payment.renewAhead !== null,
              set: (isOwn) => renewing(payment, isOwn ? earliest : null),
            },
            { label: own.renewAhead, hint: own.renewAheadHint },
          ),
          payment.renewAhead !== null &&
            DaysAheadFields(
              words,
              fields,
              {
                path: "payment.renewAhead",
                value: payment.renewAhead,
                set: (days) => renewing(payment, days),
              },
              {
                label: own.renewAheadDays,
                hint: own.renewAheadDaysHint,
                unit: (days) => texts.setup.settings.units.beforeDue(words.format.count(days)),
              },
            ),
        ),
      h.div.class("form").children(
        fields.checkbox(fields.cell("taxable"), { label: common.taxable, hint: common.taxableHint }),
        fields.select(fields.cell("quantities"), {
          label: own.quantities,
          hint: own.quantitiesHint,
          options: named(vocabulary.quantities, Quantities.literals),
        }),
      ),
    ),
    h.section.class("form").children(
      h.h2(own.setup),
      fields.select(
        {
          path: "delivery",
          value: delivery._tag === "Account" ? delivery.plan.name : delivery._tag,
          set: (way): Values => ({
            ...whole.value,
            delivery:
              way === "Staff" || way === "Feature"
                ? deliveries[way]
                : { _tag: "Account", plan: { name: way, settings: blankSettings(inputs[way]) }, serverGroup: "" },
          }),
        },
        { label: own.panel, hint: own.panelHint, options: ways },
      ),
      ...(delivery._tag === "Account" ? account(delivery) : []),
      ...(delivery._tag === "Feature" ? feature(delivery) : []),
      fields.select(fields.cell("setup"), { label: own.when, options: named(vocabulary.setup, Setup.literals) }),
      fields.select(fields.cell("kind"), {
        label: own.kind,
        options: named(vocabulary.productKind, ProductKind.literals),
      }),
      place === null
        ? fields.checkbox(fields.cell("suspendsParent"), { label: own.suspendsParent, hint: own.suspendsParentHint })
        : fields.checkbox(
            fields.cell("requireDomain"),
            fields.cell("kind").value === "server"
              ? { label: own.requireHostname, hint: own.requireHostnameHint }
              : { label: own.requireDomain, hint: own.requireDomainHint },
          ),
      fields.optionalInteger(fields.cell("termDays"), {
        label: own.termDays,
        hint: own.termDaysHint,
        none: own.noTerm,
      }),
      ...(mails.length > 0
        ? [
            fields.optionalSelect(fields.cell("welcomeTemplateId"), {
              label: own.welcome,
              none: own.usualWelcome,
              options: mails,
            }),
            fields.optionalSelect(fields.cell("farewellTemplateId"), {
              label: own.farewell,
              none: own.usualWelcome,
              options: mails,
            }),
          ]
        : []),
    ),
    (exchanges.length > 0 || (place !== null && rest.length > 0) || optionGroups.length > 0) &&
      h.section.class("stack").children(
        h.h2(own.extras),
        exchanges.length > 0 &&
          ProductChecks(
            h,
            words,
            texts,
            fields,
            fields.cell("upgrades"),
            { groups, products: exchanges },
            { label: own.upgrades, hint: own.upgradesHint },
          ),
        place !== null &&
          rest.length > 0 &&
          ProductChecks(
            h,
            words,
            texts,
            fields,
            fields.cell("addons"),
            { groups, products: rest },
            { label: own.addons, hint: own.addonsHint },
          ),
        optionGroups.length > 0 &&
          fields.checks(fields.cell("optionGroups"), {
            label: texts.titles.OptionGroups,
            options: listed(optionGroups),
          }),
      ),
    h.section.class("form").children(
      h.h2(own.sale),
      fields.optionalInteger(
        {
          path: "stock",
          value: stock === undefined ? (product?.stock ?? null) : stock,
          set: (left) => ({ ...whole.value, stock: left }),
        },
        { label: own.stock, hint: own.stockHint, none: own.unlimited },
      ),
      fields.checkbox(fields.cell("hidden"), {
        label: common.hidden,
        hint: place === null ? common.addons.hiddenHint : own.hiddenHint,
      }),
      fields.checkbox(fields.cell("retired"), { label: common.retired, hint: common.retiredHint }),
    ),
    fields.submit(words.messages.common.save),
  );
};
