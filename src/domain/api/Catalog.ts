/** Everything that is on sale, for staff who edit it. Each thing is read and saved as a whole, with its prices. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { ProductCommissionChoice } from "../Affiliates.ts";
import { CatalogChoices } from "../Catalog.ts";
import { PriceAdoption, RegistrarCosts } from "../Costs.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  ExtensionCategoryInput,
  ExtensionCategoryView,
  ExtensionEdit,
  ExtensionEntry,
  ExtensionInput,
  ExtensionsChange,
} from "../Extensions.ts";
import { ExtensionCategoryId, OptionGroupId, ProductGroupId, ProductId, PromotionId } from "../Ids.ts";
import { UsagePrices } from "../Metering.ts";
import { RegistrarName } from "../Modules.ts";
import { OptionGroupEntry, OptionGroupInput, OptionGroupView } from "../Options.ts";
import { Page } from "../Page.ts";
import { ProductGroupInput, ProductGroupView } from "../ProductGroups.ts";
import { ProductEntry, ProductInput, ProductStart, ProductView } from "../Products.ts";
import {
  PromotionBatch,
  PromotionCode,
  PromotionEntry,
  PromotionFilter,
  PromotionInput,
  PromotionView,
} from "../Promotions.ts";
import { Extension } from "../Text.ts";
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
const orderOf = <S extends Schema.Constraint>(id: S) => Schema.UniqueArray(id).check(Schema.isMaxLength(2000));

export class CatalogApi extends HttpApiGroup.make("catalog")
  .add(
    /**
     * What can be chosen for a product or an extension: groups of servers and their panels, welcome mails, registrars, groups of
     * customers, and categories of extensions.
     */
    HttpApiEndpoint.get("choices", "/catalog-choices", { success: CatalogChoices, error }),

    /** The groups of products, in the order of the shop. */
    HttpApiEndpoint.get("groups", "/product-groups", { success: Schema.Array(ProductGroupView), error }),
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
    /** Changes a group of products. */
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
     * Puts a product on sale by what nobody can do without: its name, its group, what it is and what it costs. All else is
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
    /** Changes a product. Who has it already keeps the price that was agreed. */
    HttpApiEndpoint.put("editProduct", "/products/:id", { params: product, payload: ProductInput, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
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
    /** Answers with the copy, which is hidden until someone shows it. */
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
    /** Deletes a promotion that nobody has used. */
    HttpApiEndpoint.delete("removePromotion", "/promotions/:id", { params: promotion, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** The extensions of domains that are sold, in the order of the shop. */
    HttpApiEndpoint.get("extensions", "/extensions", { success: Schema.Array(ExtensionEntry), error }),
    /** Begins to sell domains with an extension. */
    HttpApiEndpoint.post("addExtension", "/extensions", { payload: ExtensionInput, error }).annotate(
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
    HttpApiEndpoint.get("extension", "/extensions/:extension", { params: extension, success: ExtensionInput, error }),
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
    /** Changes a category of extensions. */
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

    /** What a registrar asks for each extension at this moment, beside what customers pay for it. */
    HttpApiEndpoint.get("registrarCosts", "/registrars/:registrar/costs", {
      params: registrar,
      success: RegistrarCosts,
      error,
    }),
    /** Makes prices from these costs. Extensions that are not on sale yet are from then on. */
    HttpApiEndpoint.post("adoptPrices", "/registrars/:registrar/prices", {
      params: registrar,
      payload: PriceAdoption,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
  )
  .annotate(AreaOfStaff, "catalog")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
