/** What customers read of a product, and where it stands in the store. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { Field } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { ProductId } from "#domain/Ids";
import { endonyms, type Language } from "#domain/Language";
import type { ProductGroupView } from "#domain/ProductGroups";
import type { ProductView } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Held, heldBy, traitName } from "./Compared.ts";
import type { Marks, Values } from "./Drafts.ts";
import type { Shelves } from "./Parts.ts";

/** How much a product has of what its group is compared by, as the table of the group says. */
const Specifications = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, group: ProductGroupView, id: ProductId) => {
  const { groups, products } = texts.catalog;
  return Part(
    h,
    {
      title: products.traits,
      more: h.a.attr("href", StaffRoute.ProductGroup.href({ params: { id: group.id } })).children(products.toTraits),
    },
    Table(h, words, {
      rows: group.traits,
      key: (trait) => trait.id,
      empty: { text: products.notCompared, add: null },
      columns: [
        { name: groups.trait, cell: (trait) => traitName(words, trait) },
        {
          name: groups.amount,
          cell: ({ measure, values }) => {
            const most = heldBy(group, id, measure);
            if (measure !== null && most !== undefined) return Held(h, words, texts, measure, most);
            const value = values[id];
            return value === undefined ? "–" : words.translate(value) || groups.included;
          },
        },
      ],
    }),
  );
};

/** The texts of a product, of which each language has its own. */
export const textCells = <M>(fields: Fields.Fields<M, Values>) => {
  const search = fields.cell("searchTexts");
  return [
    fields.cell("name"),
    fields.cell("description"),
    Form.at(search, "title"),
    Form.at(search, "description"),
  ] as const;
};

/** How many letters search engines show of a title and of what stands below it. Those of some languages are twice as wide. */
const shownOf = (language: Language) => {
  const isWide = language === "ja" || language === "zh-Hans" || language === "zh-Hant";
  return isWide ? { title: 30, description: 80 } : { title: 60, description: 160 };
};

export const ContentInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  product: ProductView,
  {
    group,
    groups,
    language,
    original,
  }: Pick<Shelves, "groups"> & {
    readonly group: ProductGroupView | null;
    readonly language: Language;
    /** The language from which the others are translated. */
    readonly original: Language;
  },
  marks: Marks<M>,
) => {
  const { catalog: common } = texts;
  const { searchTexts, translations } = common;
  const fields = Fields.of(h, words, form);
  const own = common.products;
  const { number } = words.format;
  const { whole } = form;
  const { place } = whole.value;
  const [name, description, title, summary] = textCells(fields);
  const shown = shownOf(language);

  /** What a text is to be translated from, unless it is the original. */
  const originalOf = ({ value }: typeof name) => (language === original ? "" : (value[original] ?? ""));
  const hintOf = (cell: typeof name) => {
    const text = originalOf(cell);
    return text === "" ? {} : { hint: translations.originalText(text) };
  };
  const longer = originalOf(description);

  return [
    fields.group(
      "texts",
      { label: own.texts },
      fields.inLanguage(name, language, { label: common.name, ...hintOf(name) }),
      fields.inLanguage(description, language, { label: common.description, rows: 4 }),
      longer !== "" &&
        Field(
          h,
          words,
          { id: form.id("original"), label: translations.originalIn(endonyms[original]), isRequired: true },
          h.textarea.attrs({ id: form.id("original"), rows: "4", disabled: "", lang: original }).value(longer),
        ),
      marks(["name", "description"]),
    ),
    group !== null && Specifications(h, words, texts, group, product.id),
    place !== null &&
      fields.group(
        "page",
        { label: own.place },
        fields.select(
          {
            path: "place.groupId",
            value: place.groupId,
            set: (groupId) => ({ ...whole.value, place: { ...place, groupId } }),
          },
          {
            label: own.group,
            options: Array.map(groups, ({ id, name: called }) => ({ value: id, label: words.translate(called) })),
          },
        ),
        fields.text(
          { path: "place.slug", value: place.slug, set: (slug) => ({ ...whole.value, place: { ...place, slug } }) },
          { label: common.address },
        ),
        marks(["place"]),
      ),
    place !== null &&
      fields.group(
        "searchTexts",
        { label: searchTexts.about },
        fields.inLanguage(title, language, {
          label: searchTexts.title,
          hint: searchTexts.shown(number(shown.title)),
        }),
        fields.inLanguage(summary, language, {
          label: searchTexts.description,
          rows: 2,
          hint: searchTexts.shown(number(shown.description)),
        }),
        marks(["searchTexts"]),
      ),
  ] as const;
};
