/** What of a product waits to be published: on which page it is changed, and how it is taken back. */
import { Array, Option, Predicate, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Form from "#components/Form";
import { Tag } from "#components/Show";
import type { Wording } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { type ProductDraft, ProductPart, ProductParts, type ProductView } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";

export class GetProductDraft extends UiHttpApi.QueryService<GetProductDraft>()("staff/GetProductDraft", {
  ...queries,
  group: "catalog",
  endpoint: "productDraft",
}) {}
export class SaveProductDraft extends UiHttpApi.CommandService<SaveProductDraft>()("staff/SaveProductDraft", {
  ...commands,
  group: "catalog",
  endpoint: "saveProductDraft",
}) {}
export class PostponeProductPart extends UiHttpApi.CommandService<PostponeProductPart>()("staff/PostponeProductPart", {
  ...commands,
  group: "catalog",
  endpoint: "postponeProductPart",
}) {}
export class UndoProductDraft extends UiHttpApi.CommandService<UndoProductDraft>()("staff/UndoProductDraft", {
  ...commands,
  group: "catalog",
  endpoint: "undoProductDraft",
}) {}

/** The pages on which a product is changed, and what of it is changed on each. */
export const partsOn = {
  ProductContent: ["name", "description", "place", "searchTexts"],
  ProductPrices: ["payment", "quantities", "taxable"],
  ProductDelivery: [
    "kind",
    "requireDomain",
    "temporaryUnder",
    "delivery",
    "setup",
    "welcomeTemplateId",
    "termDays",
    "farewellTemplateId",
    "suspendsParent",
  ],
  ProductMatch: ["upgrades", "addons", "parents", "optionGroups"],
} as const satisfies Record<string, ReadonlyArray<ProductPart>>;

export const EditingTab = Schema.Literals(Struct.keys(partsOn));
export type EditingTab = typeof EditingTab.Type;

/** All that can be changed, as a form holds it. It can hold the settings of any panel: what is wrong with them is said by the plugin that brings it. */
export type Values = typeof ProductParts.Encoded;

const filled = Form.filled(ProductParts);
/** A product as it will be once all that waits is published. */
export const drafted = (product: ProductView, draft: ProductDraft): Values => filled({ ...product, ...draft.parts });

/** Each page sends what is on it, and nothing of what others change at the same time. */
export const DraftForm = Form.about("ProductDraftForm", Schema.Struct({ id: ProductId, tab: EditingTab }), {
  input: ProductParts,
  command: SaveProductDraft,
  args: (parts, { id, tab }) => ({ params: { id }, payload: Struct.pick(parts, partsOn[tab]) }),
});

const Undo = Action.make("UndoProductDraft", Schema.Struct({ id: ProductId, part: ProductPart }), {
  command: UndoProductDraft,
  args: (params) => ({ params }),
});

const Postpone = Action.make("PostponeProductPart", Schema.Struct({ id: ProductId, part: ProductPart }), {
  command: PostponeProductPart,
  args: (params) => ({ params }),
});

/** What each part is called where it is changed. */
export const partNames = ({ catalog, titles }: StaffTexts): { readonly [Part in ProductPart]: string } => {
  const own = catalog.products;
  return {
    name: catalog.name,
    description: catalog.description,
    place: own.place,
    searchTexts: catalog.searchTexts.about,
    payment: own.payment,
    quantities: own.quantities,
    taxable: catalog.taxable,
    kind: own.kind,
    requireDomain: own.requireDomain,
    temporaryUnder: own.temporaryUnder,
    delivery: own.panel,
    setup: own.when,
    welcomeTemplateId: own.welcome,
    termDays: own.termDays,
    farewellTemplateId: own.farewell,
    suspendsParent: own.suspendsParent,
    upgrades: own.upgrades,
    addons: own.addons,
    parents: catalog.forProducts,
    optionGroups: titles.OptionGroups,
  };
};

/** Who wanted a part so and when, and when customers will see it. */
export const saidOf = (
  { format }: Wording,
  { catalog }: StaffTexts,
  { admin, changedAt, publishAt }: ProductDraft["changes"][number],
) =>
  Array.join(
    Array.filter(
      [
        admin,
        format.instant(changedAt),
        publishAt === null ? null : catalog.products.planned(format.instant(publishAt)),
      ],
      Predicate.isNotNull,
    ),
    " · ",
  );

/** Which of some parts wait, each with the way back to how it is. */
export const Waiting = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  id: ProductId,
  { changes }: ProductDraft,
  parts: ReadonlyArray<ProductPart>,
) => {
  const own = texts.catalog.products;
  const names = partNames(texts);
  const waiting = Array.filter(changes, ({ part }) => Array.contains(parts, part));
  return Option.match(Option.liftPredicate(Array.isReadonlyArrayNonEmpty)(waiting), {
    onNone: () => null,
    onSome: (all) =>
      h.ul.class("unpublished").children(
        ...Array.map(all, (change) => {
          const { part, publishAt } = change;
          const subject = { id, part };
          return h.li
            .key(part)
            .class("row")
            .children(
              Tag(h, null, own.unpublished),
              h.span(names[part]),
              h.span.class("faint").children(saidOf(words, texts, change)),
              publishAt !== null &&
                Postpone(h, { key: `time-${part}`, props: { subject, label: own.unschedule, look: "text" } }),
              Undo(h, { key: part, props: { subject, label: words.messages.common.undo, look: "text" } }),
            );
        }),
      ),
  });
};

/** Draws which of some parts wait. */
export type Marks<M> = (parts: ReadonlyArray<ProductPart>) => ReturnType<typeof Waiting<M>>;
