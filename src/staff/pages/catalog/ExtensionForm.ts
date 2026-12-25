/** The form for a domain extension, whether it is new or there already. */
import { Array, Option } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import type { CurrencyView } from "#domain/Currencies";
import { ExtensionEdit, ExtensionInput, usualPeriods } from "#domain/Extensions";
import { abilitiesIn, canHave } from "#domain/Modules";
import { Extension } from "#domain/Text";
import { DomainExtra, ExtensionLabel } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { ExtensionFeeFields, ExtensionPriceFields } from "./PriceFields.ts";

export class AddExtension extends UiHttpApi.CommandService<AddExtension>()("staff/AddExtension", {
  ...commands,
  group: "catalog",
  endpoint: "addExtension",
}) {}
export class EditExtension extends UiHttpApi.CommandService<EditExtension>()("staff/EditExtension", {
  ...commands,
  group: "catalog",
  endpoint: "editExtension",
}) {}

export const AddForm = Form.make("AddForm", {
  input: ExtensionInput,
  command: AddExtension,
  args: (payload) => ({ payload }),
});
export const EditForm = Form.about("EditForm", Extension, {
  input: ExtensionEdit,
  command: EditExtension,
  args: (payload, extension) => ({ params: { extension }, payload }),
});
export const filled = Form.filled(ExtensionEdit);

type Values = typeof ExtensionEdit.Encoded;

export const blank = (registrar: Values["registrar"]): typeof ExtensionInput.Encoded => ({
  extension: "",
  registrar,
  isOnSale: true,
  authCodeRequired: true,
  acceptanceRequired: false,
  cost: null,
  label: null,
  categories: [],
  graceDays: null,
  redemptionDays: null,
  renewDaysBefore: null,
  shortest: 1,
  longest: 63,
  lookup: null,
  prices: [],
  fees: [],
});

/** A server to look up names at, before staff have said where it is. */
const lookupOf = (kind: "rdap" | "whois"): NonNullable<Values["lookup"]> =>
  kind === "rdap" ? { _tag: "rdap", server: "" } : { _tag: "whois", server: "", free: "" };

/** What draws attention to an extension in the store, to choose from. */
export const labelsOf = ({ messages: { vocabulary } }: Wording) =>
  Array.map(ExtensionLabel.literals, (value) => ({ value, label: vocabulary.extensionLabel[value] }));

export const categoriesOf = ({ translate }: Wording, { extensionCategories }: CatalogChoices) =>
  Array.map(extensionCategories, ({ id, name }) => ({ value: id, label: translate(name) }));

/** The fields that a new extension and one that is there already have in common. */
export const ExtensionInputs = <M, Whole extends Values>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  fields: Fields.Fields<M, Whole>,
  {
    currencies,
    extension,
    others,
  }: {
    readonly currencies: ReadonlyArray<CurrencyView>;
    /** As far as it is known. */
    readonly extension: string;
    readonly others: CatalogChoices;
  },
) => {
  const own = texts.catalog.extensions;
  const { whole } = form;
  const {
    acceptanceRequired,
    authCodeRequired,
    categories,
    cost,
    fees,
    graceDays,
    isOnSale,
    label,
    longest,
    lookup,
    prices,
    redemptionDays,
    registrar,
    renewDaysBefore,
    shortest,
  } = whole.value;
  const priced: Form.Cell<Values["prices"], Whole> = {
    path: "prices",
    value: prices,
    set: (next) => ({ ...whole.value, prices: next }),
  };
  const charged: Form.Cell<Values["fees"], Whole> = {
    path: "fees",
    value: fees,
    set: (next) => ({ ...whole.value, fees: next }),
  };
  const extras = Array.filter(DomainExtra.literals, (extra) =>
    canHave(abilitiesIn(words.naming.modules, registrar), extra),
  );
  const usual = usualPeriods(extension);
  const standard = Option.getOrUndefined(Array.findFirst(currencies, ({ isDefault }) => isDefault));
  const { days } = texts.catalog.products;
  const choices = registrar === null ? others.registrars : Array.union(others.registrars, [registrar]);
  return [
    h.div
      .key("registrar")
      .class("form")
      .children(
        Array.isReadonlyArrayNonEmpty(choices)
          ? fields.optionalSelect(
              { path: "registrar", value: registrar, set: (name) => ({ ...whole.value, registrar: name }) },
              {
                label: own.registrar,
                none: own.noRegistrar,
                options: Array.map(choices, (value) => ({ value, label: moduleName(value, words.naming) })),
              },
            )
          : h.p.class("notice").children(own.noRegistrars),
        standard !== undefined &&
          fields.optionalAmount(
            { path: "cost", value: cost, set: (next) => ({ ...whole.value, cost: next }) },
            standard,
            { label: own.cost, hint: own.costHint },
          ),
        fields.checkbox(
          { path: "isOnSale", value: isOnSale, set: (next) => ({ ...whole.value, isOnSale: next }) },
          { label: own.views.onSale, hint: own.onSaleHint },
        ),
        fields.optionalSelect(
          { path: "label", value: label, set: (next) => ({ ...whole.value, label: next }) },
          { label: own.label, none: own.noLabel, options: labelsOf(words) },
        ),
        Array.isReadonlyArrayNonEmpty(others.extensionCategories) &&
          fields.checks(
            { path: "categories", value: categories, set: (next) => ({ ...whole.value, categories: next }) },
            { label: own.categories, options: categoriesOf(words, others) },
          ),
      ),
    h.div
      .key("prices")
      .class("stack")
      .children(
        ExtensionPriceFields(h, words, texts, form, priced, currencies, null),
        // Only what differs is worth the room, as most groups pay what everyone pays.
        ...Array.map(others.customerGroups, (group) =>
          Unfold(
            h,
            own.groupPrices(group.name),
            ExtensionPriceFields(h, words, texts, form, priced, currencies, group),
          ).key(group.id),
        ),
      ),
    h.div
      .key("fees")
      .class("stack")
      .children(
        ExtensionFeeFields(h, words, texts, form, charged, currencies, null, extras),
        ...Array.map(others.customerGroups, (group) =>
          Unfold(
            h,
            own.groupFees(group.name),
            ExtensionFeeFields(h, words, texts, form, charged, currencies, group, extras),
          ).key(group.id),
        ),
      ),
    h.div
      .key("rules")
      .class("form")
      .children(
        fields.optionalInteger(
          {
            path: "renewDaysBefore",
            value: renewDaysBefore,
            set: (next) => ({ ...whole.value, renewDaysBefore: next }),
          },
          {
            label: own.renewDaysBefore,
            hint: own.renewDaysBeforeHint(
              usual.renewDaysBefore === undefined ? own.renewAnyTime : words.format.days(usual.renewDaysBefore),
            ),
            unit: days,
          },
        ),
        fields.optionalInteger(
          { path: "graceDays", value: graceDays, set: (next) => ({ ...whole.value, graceDays: next }) },
          { label: own.graceDays, hint: own.graceDaysHint(words.format.days(usual.graceDays)), unit: days },
        ),
        fields.optionalInteger(
          {
            path: "redemptionDays",
            value: redemptionDays,
            set: (next) => ({ ...whole.value, redemptionDays: next }),
          },
          {
            label: own.redemptionDays,
            hint: own.redemptionDaysHint(words.format.days(usual.redemptionDays)),
            unit: days,
          },
        ),
        fields.checkbox(
          {
            path: "authCodeRequired",
            value: authCodeRequired,
            set: (is) => ({ ...whole.value, authCodeRequired: is }),
          },
          { label: own.authCodeRequired },
        ),
        registrar !== null &&
          fields.checkbox(
            {
              path: "acceptanceRequired",
              value: acceptanceRequired,
              set: (is) => ({ ...whole.value, acceptanceRequired: is }),
            },
            { label: own.acceptanceRequired },
          ),
      ),
    h.div
      .key("names")
      .class("form")
      .children(
        fields.integer(
          { path: "shortest", value: shortest, set: (next) => ({ ...whole.value, shortest: next }) },
          { label: own.shortest, hint: own.lengthsHint, unit: own.characters },
        ),
        fields.integer(
          { path: "longest", value: longest, set: (next) => ({ ...whole.value, longest: next }) },
          { label: own.longest, unit: own.characters },
        ),
        fields.optionalSelect(
          {
            path: "lookup",
            value: lookup?._tag ?? null,
            set: (kind) => ({ ...whole.value, lookup: kind === null ? null : lookupOf(kind) }),
          },
          {
            label: own.lookup,
            none: own.iana,
            options: [
              { value: "rdap", label: own.rdap },
              { value: "whois", label: own.whois },
            ],
          },
        ),
        lookup !== null &&
          fields.text(
            {
              path: "lookup.server",
              value: lookup.server,
              set: (server) => ({ ...whole.value, lookup: { ...lookup, server } }),
            },
            lookup._tag === "rdap"
              ? { label: own.rdapServer, hint: own.rdapServerHint, type: "url" }
              : { label: own.whoisServer, hint: own.whoisServerHint },
          ),
        lookup?._tag === "whois" &&
          fields.text(
            {
              path: "lookup.free",
              value: lookup.free,
              set: (free) => ({ ...whole.value, lookup: { ...lookup, free } }),
            },
            { label: own.free, hint: own.freeHint },
          ),
      ),
    h.div.key("submit").children(fields.save()),
  ] as const;
};
