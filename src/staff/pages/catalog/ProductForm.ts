/** The form for a product, whether it is new or there already. */
import { Array, Match, pipe, Schema, SchemaTransformation, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { AddonEntry } from "#domain/Addons";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { ProductId } from "#domain/Ids";
import { fieldsOf, PanelName, PanelPlan, panels } from "#domain/Modules";
import type { OptionGroupEntry } from "#domain/Options";
import { type Payment, ProductInput, type ProductView } from "#domain/Products";
import { ProductKind, Setup } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { blankSettings, type Inputs, ModuleFields, ModuleSettings } from "../../ModuleFields.ts";
import { searchFields } from "../../SearchFields.ts";
import {
  followedName,
  GetCatalogChoices,
  ListAddons,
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
  addons: { query: ListAddons, ...all },
  optionGroups: { query: ListOptionGroups, ...all },
  currencies: { query: ListCurrencies, ...all },
  others: { query: GetCatalogChoices, ...all },
};
/** What was found of it. A component gives its queries only by their names. */
export const choicesIn = ({ addons, currencies, groups, optionGroups, others, products }: ChoicesFound) =>
  AsyncResult.all({ addons, currencies, groups, optionGroups, others, products });
export const choiceLayers = [
  ListProductGroups.layer,
  ListProducts.layer,
  ListAddons.layer,
  ListOptionGroups.layer,
  ListCurrencies.layer,
  GetCatalogChoices.layer,
] as const;

interface Choices extends Shelves {
  readonly addons: ReadonlyArray<AddonEntry>;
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
const Input = ProductInput.mapFields(Struct.assign({ plan: Schema.NullOr(Plan) }));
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

export const blank = (groupId: string): Values => ({
  groupId,
  name: {},
  slug: "",
  description: {},
  kind: "hosting",
  plan: null,
  serverGroup: "",
  payment: blankPayments.Recurring,
  setup: "payment",
  requireDomain: true,
  stock: null,
  taxable: true,
  hidden: false,
  retired: false,
  welcomeTemplateId: null,
  upgrades: [],
  addons: [],
  optionGroups: [],
});

const blankPayments = {
  Free: { _tag: "Free" },
  Onetime: { _tag: "Onetime", prices: [] },
  Recurring: { _tag: "Recurring", prices: [], billingDay: null, chargeNextDays: 0 },
} as const satisfies { readonly [Tag in Payment["_tag"]]: typeof Payment.Encoded & { readonly _tag: Tag } };

const inputs: Readonly<Record<PanelName, Inputs>> = {
  cpanel: fieldsOf(panels.cpanel.settings),
  directadmin: fieldsOf(panels.directadmin.settings),
  hestiacp: fieldsOf(panels.hestiacp.settings),
  interworx: fieldsOf(panels.interworx.settings),
  plesk: fieldsOf(panels.plesk.settings),
  proxmox: fieldsOf(panels.proxmox.settings),
  virtualizor: fieldsOf(panels.virtualizor.settings),
  solusvm2: fieldsOf(panels.solusvm2.settings),
  hetzner: fieldsOf(panels.hetzner.settings),
  pterodactyl: fieldsOf(panels.pterodactyl.settings),
};

const named = <A extends string>(names: Readonly<Record<A, string>>, values: ReadonlyArray<A>) =>
  Array.map(values, (value) => ({ value, label: names[value] }));

export const ProductInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  { addons, currencies, groups, optionGroups, others, products }: Choices,
  /** The product as it is now, unless it is a new one. */
  product?: ProductView,
) => {
  const fields = Fields.of(h, words, form);
  const { vocabulary } = words.messages;
  const { catalog: common } = texts;
  const own = common.products;
  const { whole } = form;
  const { payment, plan, serverGroup, stock } = whole.value;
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

  const serverGroups = pipe(
    others.serverGroups,
    Array.filter(({ module }) => module === plan?.name),
    Array.map(({ name }) => name),
    // One that has no server any more stays what it is until someone chooses another.
    (names) => (serverGroup === "" || Array.contains(names, serverGroup) ? names : [serverGroup, ...names]),
  );

  return form.root(h.form.class("stack stack-l")).children(
    h.section
      .class("form")
      .children(
        fields.translated(
          product === undefined ? followedName(fields.cell("name"), whole.value, words) : fields.cell("name"),
          { label: common.name },
        ),
        fields.select(fields.cell("groupId"), { label: own.group, options: listed(groups) }),
        fields.translated(fields.cell("description"), { label: common.description, rows: 4 }),
        fields.text(fields.cell("slug"), { label: common.address, hint: common.addressHint }),
        searchFields(fields, common, fields.cell("searchTexts")),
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
              path: "payment.billingDay",
              value: payment.billingDay,
              set: (billingDay) => ({ ...whole.value, payment: { ...payment, billingDay } }),
            },
            { label: own.billingDay, hint: own.billingDayHint, none: own.dayOfOrder },
          ),
          payment.billingDay !== null &&
            fields.integer(
              {
                path: "payment.chargeNextDays",
                value: payment.chargeNextDays,
                set: (chargeNextDays) => ({ ...whole.value, payment: { ...payment, chargeNextDays } }),
              },
              { label: own.chargeNextDays, hint: own.chargeNextDaysHint, unit: own.days },
            ),
        ),
      h.div
        .class("form")
        .children(fields.checkbox(fields.cell("taxable"), { label: common.taxable, hint: common.taxableHint })),
    ),
    h.section.class("form").children(
      h.h2(own.setup),
      fields.optionalSelect<PanelName>(
        {
          path: "plan.name",
          value: plan?.name ?? null,
          set: (name) => ({
            ...whole.value,
            plan: name === null ? null : { name, settings: blankSettings(inputs[name]) },
            serverGroup: "",
          }),
        },
        {
          label: own.panel,
          hint: own.panelHint,
          none: own.noPanel,
          options: Array.map(PanelName.literals, (value) => ({ value, label: panels[value].label })),
        },
      ),
      plan !== null &&
        ModuleFields(
          h,
          texts,
          fields,
          {
            path: "plan.settings",
            value: plan.settings,
            set: (settings) => ({ ...whole.value, plan: { ...plan, settings } }),
          },
          { name: plan.name, inputs: inputs[plan.name] },
        ),
      plan !== null &&
        serverGroups.length > 0 &&
        fields.optionalSelect(
          {
            path: "serverGroup",
            value: serverGroup === "" ? null : serverGroup,
            set: (name) => ({ ...whole.value, serverGroup: name ?? "" }),
          },
          {
            label: own.serverGroup,
            none: own.anyServer,
            options: Array.map(serverGroups, (name) => ({ value: name, label: name })),
          },
        ),
      fields.select(fields.cell("setup"), { label: own.when, options: named(vocabulary.setup, Setup.literals) }),
      fields.select(fields.cell("kind"), {
        label: own.kind,
        options: named(vocabulary.productKind, ProductKind.literals),
      }),
      fields.checkbox(fields.cell("requireDomain"), { label: own.requireDomain, hint: own.requireDomainHint }),
      others.welcomeTemplates.length > 0 &&
        fields.optionalSelect(fields.cell("welcomeTemplateId"), {
          label: own.welcome,
          none: own.usualWelcome,
          options: Array.map(others.welcomeTemplates, ({ id, name }) => ({ value: id, label: name })),
        }),
    ),
    (products.length > 1 || addons.length > 0 || optionGroups.length > 0) &&
      h.section.class("stack").children(
        h.h2(own.extras),
        products.length > 1 &&
          ProductChecks(
            h,
            words,
            fields,
            fields.cell("upgrades"),
            { groups, products: Array.filter(products, ({ id }) => id !== product?.id) },
            { label: own.upgrades, hint: own.upgradesHint },
          ),
        addons.length > 0 &&
          fields.checks(fields.cell("addons"), { label: texts.titles.Addons, options: listed(addons) }),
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
      fields.checkbox(fields.cell("hidden"), { label: common.hidden, hint: own.hiddenHint }),
      fields.checkbox(fields.cell("retired"), { label: common.retired, hint: common.retiredHint }),
    ),
    fields.submit(words.messages.common.save),
  );
};
