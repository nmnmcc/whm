/** Everything that is on sale, for staff who edit it. Each thing is read and saved as a whole, with its prices. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ProductCommissionChoice } from "../Affiliates.ts";
import { CatalogChoices } from "../Catalog.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  CostChange,
  CostChangeFilter,
  CostState,
  ExtensionEntry,
  ExtensionLook,
  ExtensionOffers,
  ExtensionPricing,
  PriceProposal,
  UnsoldExtension,
} from "../ExtensionPrices.ts";
import {
  ExtensionCategoryInput,
  ExtensionCategoryView,
  ExtensionEdit,
  ExtensionInput,
  ExtensionsChange,
  ExtensionStarts,
  ExtensionView,
  WantedExtensions,
} from "../Extensions.ts";
import { ExtensionCategoryId, OptionGroupId, ProductGroupId, ProductId, PromotionId } from "../Ids.ts";
import { UsagePrices } from "../Metering.ts";
import { RegistrarName } from "../Modules.ts";
import { OptionGroupEntry, OptionGroupInput, OptionGroupView } from "../Options.ts";
import { Page } from "../Page.ts";
import { ProductCharges } from "../ProductCharges.ts";
import { ProductGroupEntry, ProductGroupInput, ProductGroupView } from "../ProductGroups.ts";
import {
  ProductChange,
  ProductDraft,
  ProductEdit,
  ProductEntry,
  ProductIncomes,
  ProductMatches,
  ProductInput,
  ProductPart,
  ProductPublication,
  ProductSales,
  ProductStart,
  ProductVersion,
  ProductView,
  Retirement,
  Supply,
} from "../Products.ts";
import {
  PromotionBatch,
  PromotionCode,
  PromotionCounts,
  PromotionCountsFilter,
  PromotionEntry,
  PromotionFilter,
  PromotionIncome,
  PromotionInput,
  PromotionStop,
  PromotionTrial,
  PromotionTrialResult,
  PromotionUse,
  PromotionView,
} from "../Promotions.ts";
import { Look, ProductPreview } from "../Store.ts";
import { CurrencyCode, Extension } from "../Text.ts";
import { TranslationView } from "../Translations.ts";
import { SoldProductStatus } from "../Vocabulary.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const group = { id: ProductGroupId };
const product = { id: ProductId };
const optionGroup = { id: OptionGroupId };
const promotion = { id: PromotionId };
const extension = { extension: Extension };
const extensionCategory = { id: ExtensionCategoryId };
const registrar = { registrar: RegistrarName };

/** The order in which things are shown. One that is left out keeps its place. */
export const orderOf = <S extends Schema.Constraint>(id: S) => Schema.UniqueArray(id).check(Schema.isMaxLength(2000));

export class CatalogApi extends HttpApiGroup.make("catalog")
  .add(
    /**
     * What can be chosen for a product or an extension: groups of servers and their panels, welcome mails, registrars, groups of
     * customers, and categories of extensions.
     */
    HttpApiEndpoint.get("choices", "/catalog-choices", { success: CatalogChoices, error }),

    /** The groups of products, in the order of the shop. */
    HttpApiEndpoint.get("groups", "/product-groups", { success: Schema.Array(ProductGroupEntry), error }),
    /** Adds a group of products at the end of the shop. */
    HttpApiEndpoint.post("addGroup", "/product-groups", {
      payload: ProductGroupInput,
      success: ProductGroupId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Puts the groups in another order. */
    HttpApiEndpoint.put("arrangeGroups", "/product-groups", { payload: orderOf(ProductGroupId), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** A group of products, with what they are compared by and how much each of them has of it. */
    HttpApiEndpoint.get("group", "/product-groups/:id", { params: group, success: ProductGroupView, error }),
    /** Changes a group of products, and the whole table by which they are compared. */
    HttpApiEndpoint.put("editGroup", "/product-groups/:id", {
      params: group,
      payload: ProductGroupInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes a group that has no products. */
    HttpApiEndpoint.delete("removeGroup", "/product-groups/:id", { params: group, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** The products, in the order of the shop. */
    HttpApiEndpoint.get("products", "/products", { success: Schema.Array(ProductEntry), error }),
    /** Adds a product. */
    HttpApiEndpoint.post("addProduct", "/products", { payload: ProductInput, success: ProductId, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /**
     * Begins with a product by what nobody can do without: its name, where it is sold, what it is and what it costs. All else is
     * as with most products. If the group is new, it is added with it.
     */
    HttpApiEndpoint.post("startProduct", "/product-starts", {
      payload: ProductStart,
      success: ProductId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Puts the products of a group in another order. */
    HttpApiEndpoint.put("arrangeProducts", "/products", { payload: orderOf(ProductId), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** A product with its prices, and with everything that says how it is set up. */
    HttpApiEndpoint.get("product", "/products/:id", { params: product, success: ProductView, error }),
    /**
     * Changes a product at once. Who has it already keeps the price that was agreed. What waits in its draft goes on
     * waiting, unless it is now as it was to be.
     */
    HttpApiEndpoint.put("editProduct", "/products/:id", { params: product, payload: ProductEdit, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Puts a product on sale, in the store or only for those who know its address. A draft is published by that. */
    HttpApiEndpoint.put("setProductStatus", "/products/:id/status", {
      params: product,
      payload: Schema.Struct({ status: SoldProductStatus }),
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Ends the sale of a product, at once or on a later day. Who has it keeps it, and orders that wait stay as they are. */
    HttpApiEndpoint.put("retireProduct", "/products/:id/retirement", {
      params: product,
      payload: Retirement,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Leaves a product on sale that was to end. One that has ended is put on sale again by its status. */
    HttpApiEndpoint.delete("keepProduct", "/products/:id/retirement", { params: product, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /**
     * Says how many of a product are left, or with `null` that there is no limit, and when there will be more. Each order
     * takes one away. What arrives is kept for a day for those who wait for it, who are told at once.
     */
    HttpApiEndpoint.put("setProductStock", "/products/:id/stock", {
      params: product,
      payload: Supply,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /**
     * A product as visitors will see it in the store once all that waits is published. Its currency is the one that was
     * asked for, or the default one. It is alone in its section, and not there at all if it has no price in the currency.
     */
    HttpApiEndpoint.get("productPreview", "/products/:id/preview", {
      params: product,
      query: Look,
      success: ProductPreview,
      error,
    }),
    /**
     * What some typical customers would pay for a product once all that waits is published: with the taxes of their
     * country, without any as a company in another country, and with the discount of their group. Its currency is the
     * one that was asked for, or the default one.
     */
    HttpApiEndpoint.get("productCharges", "/products/:id/charges", {
      params: product,
      query: { currency: Schema.optionalKey(CurrencyCode) },
      success: ProductCharges,
      error,
    }),
    /** How far the texts of a product have come in each language, with what waits to be published. */
    HttpApiEndpoint.get("productTranslations", "/products/:id/translations", {
      params: product,
      success: Schema.Array(TranslationView),
      error,
    }),
    /** What staff want to change of a product and have not published. */
    HttpApiEndpoint.get("productDraft", "/products/:id/draft", { params: product, success: ProductDraft, error }),
    /**
     * Has some parts of a product wait in its draft, where nobody but staff sees them. What is as it was leaves the draft.
     * A product that was never published is changed at once.
     */
    HttpApiEndpoint.put("saveProductDraft", "/products/:id/draft", {
      params: product,
      payload: ProductChange,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Forgets all that waits. */
    HttpApiEndpoint.delete("discardProductDraft", "/products/:id/draft", { params: product, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Forgets one part of what waits. */
    HttpApiEndpoint.delete("undoProductDraft", "/products/:id/draft/:part", {
      params: { ...product, part: ProductPart },
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Publishes some of what waits, at once or at a time, so that customers see it. The rest goes on waiting. */
    HttpApiEndpoint.post("publishProduct", "/products/:id/publications", {
      params: product,
      payload: ProductPublication,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Has a part that was to be published at a time wait until somebody publishes it. */
    HttpApiEndpoint.delete("postponeProductPart", "/products/:id/publications/:part", {
      params: { ...product, part: ProductPart },
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** What each product brings in within a month, and all of them together. */
    HttpApiEndpoint.get("productIncomes", "/product-incomes", { success: ProductIncomes, error }).annotate(
      NeedsOfStaff,
      "reports.recurring",
    ),
    /** How a product sells: at which prices it is had, what it brings in within a month, and how many are new. */
    HttpApiEndpoint.get("productSales", "/products/:id/sales", {
      params: product,
      success: ProductSales,
      error,
    }).annotate(NeedsOfStaff, "reports.recurring"),
    /** How much what goes with a product is used: its add-ons now, and changes to other products since the year began. */
    HttpApiEndpoint.get("productMatches", "/products/:id/matches", {
      params: product,
      success: ProductMatches,
      error,
    }),
    /** What was published of a product, the newest first. */
    HttpApiEndpoint.get("productVersions", "/products/:id/versions", {
      params: product,
      success: Schema.Array(ProductVersion),
      error,
    }),
    /** What a product costs by how much of something is used, such as traffic, on top of its price. */
    HttpApiEndpoint.get("usagePrices", "/products/:id/usage-prices", { params: product, success: UsagePrices, error }),
    /**
     * Replaces all of them. Who has the product already pays the new ones from the next month on, also for what cost
     * nothing until now. What is not named costs nothing from then on.
     */
    HttpApiEndpoint.put("setUsagePrices", "/products/:id/usage-prices", {
      params: product,
      payload: UsagePrices,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** What affiliates earn with a product, if it is not what they earn with the others. */
    HttpApiEndpoint.get("commission", "/products/:id/commission", {
      params: product,
      success: ProductCommissionChoice,
      error,
    }),
    /** Changes that for what is paid from now on. What was agreed with one affiliate comes before it. */
    HttpApiEndpoint.put("setCommission", "/products/:id/commission", {
      params: product,
      payload: ProductCommissionChoice,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Answers with the copy, which is a draft. */
    HttpApiEndpoint.post("duplicateProduct", "/products/:id/copies", {
      params: product,
      success: ProductId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Refused if somebody has it, or had it: then it can be retired. */
    HttpApiEndpoint.delete("removeProduct", "/products/:id", { params: product, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** The groups of options that products can have. */
    HttpApiEndpoint.get("optionGroups", "/option-groups", { success: Schema.Array(OptionGroupEntry), error }),
    /** Adds a group of options. */
    HttpApiEndpoint.post("addOptionGroup", "/option-groups", {
      payload: OptionGroupInput,
      success: OptionGroupId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** A group of options with their prices, and the products that have it. */
    HttpApiEndpoint.get("optionGroup", "/option-groups/:id", { params: optionGroup, success: OptionGroupView, error }),
    /** Changes a group of options. */
    HttpApiEndpoint.put("editOptionGroup", "/option-groups/:id", {
      params: optionGroup,
      payload: OptionGroupInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes a group of options, unless a service has one of them. */
    HttpApiEndpoint.delete("removeOptionGroup", "/option-groups/:id", { params: optionGroup, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** The promotions, the newest first. */
    HttpApiEndpoint.get("promotions", "/promotions", { query: PromotionFilter, success: Page(PromotionEntry), error }),
    /** How many promotions match in each part of the list. */
    HttpApiEndpoint.get("promotionCounts", "/promotion-counts", {
      query: PromotionCountsFilter,
      success: PromotionCounts,
      error,
    }),
    /** What the promotions of the same part of the list have brought in, and what they took off. Those without an order are left out. */
    HttpApiEndpoint.get("promotionIncomes", "/promotion-incomes", {
      query: PromotionFilter,
      success: Schema.Array(PromotionIncome),
      error,
    }).annotate(NeedsOfStaff, "reports.promotions"),
    /**
     * Tells what a promotion would do to the price of one product or domain, before it is there. Whether somebody may use
     * it, by its days or as a customer, is not looked at.
     */
    HttpApiEndpoint.post("tryPromotion", "/promotion-trials", {
      payload: PromotionTrial,
      success: PromotionTrialResult,
      error,
    }).annotate(NeedsOfStaff, "catalog"),
    /** Adds a promotion. Customers enter its code when they order. */
    HttpApiEndpoint.post("addPromotion", "/promotions", {
      payload: PromotionInput,
      success: PromotionId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /**
     * Adds up to 1000 promotions that differ only in their codes, each for one order, and answers the codes. What
     * follows the prefix cannot be guessed. The list finds them by the prefix.
     */
    HttpApiEndpoint.post("addPromotions", "/promotion-batches", {
      payload: PromotionBatch,
      success: Schema.Array(PromotionCode),
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** A promotion, with the products and cycles that it is for. */
    HttpApiEndpoint.get("promotion", "/promotions/:id", { params: promotion, success: PromotionView, error }),
    /** Changes a promotion. Whether renewals of what was ordered with it are still discounted follows the change. */
    HttpApiEndpoint.put("editPromotion", "/promotions/:id", {
      params: promotion,
      payload: PromotionInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** What came of a promotion: when it was used, for what, and what that brought in. */
    HttpApiEndpoint.get("promotionUse", "/promotions/:id/use", {
      params: promotion,
      success: PromotionUse,
      error,
    }).annotate(NeedsOfStaff, "reports.promotions"),
    /** Ends a promotion before its last day, or lets it go on. What was ordered with it is renewed as was agreed. */
    HttpApiEndpoint.put("stopPromotion", "/promotions/:id/stopped", {
      params: promotion,
      payload: PromotionStop,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes a promotion that nobody has used. */
    HttpApiEndpoint.delete("removePromotion", "/promotions/:id", { params: promotion, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /**
     * The extensions of domains that are sold, in the order of the shop, with what they cost customers and the operator
     * and what is left.
     */
    HttpApiEndpoint.get("extensions", "/extensions", {
      query: ExtensionLook,
      success: Schema.Array(ExtensionEntry),
      error,
    }),
    /** Begins to sell domains with an extension. */
    HttpApiEndpoint.post("addExtension", "/extensions", { payload: ExtensionInput, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /**
     * What is known about extensions that somebody thinks of taking up: whether they are here already, which registrars
     * have them and what those ask, and the rule by which their prices would be made.
     */
    HttpApiEndpoint.post("offeredExtensions", "/extension-starts/preview", {
      payload: WantedExtensions,
      success: ExtensionOffers,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /**
     * Begins to sell domains with some extensions. What is not said comes from the registrar that has them and from the rule
     * that most extensions have.
     */
    HttpApiEndpoint.post("startExtensions", "/extension-starts", { payload: ExtensionStarts, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Puts the extensions in another order. */
    HttpApiEndpoint.put("arrangeExtensions", "/extensions", { payload: orderOf(Extension), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Changes the same of several at once. */
    HttpApiEndpoint.patch("changeExtensions", "/extensions", { payload: ExtensionsChange, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** An extension: its registrar, its prices, and what its registry asks for. */
    HttpApiEndpoint.get("extension", "/extensions/:extension", { params: extension, success: ExtensionView, error }),
    /** Changes an extension. */
    HttpApiEndpoint.put("editExtension", "/extensions/:extension", {
      params: extension,
      payload: ExtensionEdit,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Stops selling domains with an extension. It must have none any more. */
    HttpApiEndpoint.delete("removeExtension", "/extensions/:extension", { params: extension, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** What customers look for extensions by. */
    HttpApiEndpoint.get("extensionCategories", "/extension-categories", {
      success: Schema.Array(ExtensionCategoryView),
      error,
    }),
    /** Adds a category, by which visitors narrow down the extensions. */
    HttpApiEndpoint.post("addExtensionCategory", "/extension-categories", {
      payload: ExtensionCategoryInput,
      success: ExtensionCategoryId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Puts the categories in another order, in which visitors see them. */
    HttpApiEndpoint.put("arrangeExtensionCategories", "/extension-categories", {
      payload: orderOf(ExtensionCategoryId),
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Changes a category of extensions, and which are in it. */
    HttpApiEndpoint.put("editExtensionCategory", "/extension-categories/:id", {
      params: extensionCategory,
      payload: ExtensionCategoryInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes a category. Its extensions stay. */
    HttpApiEndpoint.delete("removeExtensionCategory", "/extension-categories/:id", {
      params: extensionCategory,
      error,
    }).annotate(NeedsOfStaff, "catalog.delete"),

    /** The registrars that tell what they ask, when they did so the last time, and the taxes that prices contain. */
    HttpApiEndpoint.get("costState", "/extension-costs", { success: CostState, error }),
    /** The costs that registrars have changed, the latest first. */
    HttpApiEndpoint.get("costChanges", "/extension-costs/changes", {
      query: CostChangeFilter,
      success: Page(CostChange),
      error,
    }),
    /**
     * Asks a registrar at once what it wants for each extension, which is done once a day otherwise. Prices follow whose
     * rules say so.
     */
    HttpApiEndpoint.post("readCosts", "/registrars/:registrar/cost-readings", { params: registrar, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** The extensions that a registrar has and that are not sold here, with what they cost there. */
    HttpApiEndpoint.get("unsoldExtensions", "/registrars/:registrar/unsold-extensions", {
      params: registrar,
      success: Schema.Array(UnsoldExtension),
      error,
    }),
    /** What a rule would make of the prices of extensions, without changing any. */
    HttpApiEndpoint.post("proposePrices", "/extension-prices/preview", {
      payload: ExtensionPricing,
      success: Schema.Array(PriceProposal),
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /**
     * Gives extensions a rule, and makes their prices by it in every currency. Those of customer groups stay as they
     * are. Extensions that are not on sale yet are from then on.
     */
    HttpApiEndpoint.put("priceExtensions", "/extension-prices", { payload: ExtensionPricing, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
  )
  .annotate(AreaOfStaff, "catalog")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
