/** Everything that is on sale, for staff who edit it. Each thing is read and saved as a whole, with its prices. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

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
import { RegistrarName } from "../Modules.ts";
import { OptionGroupEntry, OptionGroupInput, OptionGroupView } from "../Options.ts";
import { Page } from "../Page.ts";
import { ProductGroupInput, ProductGroupView } from "../ProductGroups.ts";
import { ProductEntry, ProductInput, ProductView } from "../Products.ts";
import { PromotionEntry, PromotionFilter, PromotionInput, PromotionView } from "../Promotions.ts";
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
    HttpApiEndpoint.get("choices", "/catalog-choices", { success: CatalogChoices, error }),

    HttpApiEndpoint.get("groups", "/product-groups", { success: Schema.Array(ProductGroupView), error }),
    HttpApiEndpoint.post("addGroup", "/product-groups", {
      payload: ProductGroupInput,
      success: ProductGroupId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.put("arrangeGroups", "/product-groups", { payload: orderOf(ProductGroupId), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    HttpApiEndpoint.put("editGroup", "/product-groups/:id", {
      params: group,
      payload: ProductGroupInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.delete("removeGroup", "/product-groups/:id", { params: group, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    HttpApiEndpoint.get("products", "/products", { success: Schema.Array(ProductEntry), error }),
    HttpApiEndpoint.post("addProduct", "/products", { payload: ProductInput, success: ProductId, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    HttpApiEndpoint.put("arrangeProducts", "/products", { payload: orderOf(ProductId), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    HttpApiEndpoint.get("product", "/products/:id", { params: product, success: ProductView, error }),
    HttpApiEndpoint.put("editProduct", "/products/:id", { params: product, payload: ProductInput, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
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

    HttpApiEndpoint.get("optionGroups", "/option-groups", { success: Schema.Array(OptionGroupEntry), error }),
    HttpApiEndpoint.post("addOptionGroup", "/option-groups", {
      payload: OptionGroupInput,
      success: OptionGroupId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.get("optionGroup", "/option-groups/:id", { params: optionGroup, success: OptionGroupView, error }),
    HttpApiEndpoint.put("editOptionGroup", "/option-groups/:id", {
      params: optionGroup,
      payload: OptionGroupInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.delete("removeOptionGroup", "/option-groups/:id", { params: optionGroup, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    HttpApiEndpoint.get("promotions", "/promotions", { query: PromotionFilter, success: Page(PromotionEntry), error }),
    HttpApiEndpoint.post("addPromotion", "/promotions", {
      payload: PromotionInput,
      success: PromotionId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.get("promotion", "/promotions/:id", { params: promotion, success: PromotionView, error }),
    HttpApiEndpoint.put("editPromotion", "/promotions/:id", {
      params: promotion,
      payload: PromotionInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.delete("removePromotion", "/promotions/:id", { params: promotion, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    HttpApiEndpoint.get("extensions", "/extensions", { success: Schema.Array(ExtensionEntry), error }),
    HttpApiEndpoint.post("addExtension", "/extensions", { payload: ExtensionInput, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    HttpApiEndpoint.put("arrangeExtensions", "/extensions", { payload: orderOf(Extension), error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    /** Changes the same of several at once. */
    HttpApiEndpoint.patch("changeExtensions", "/extensions", { payload: ExtensionsChange, error }).annotate(
      NeedsOfStaff,
      "catalog.change",
    ),
    HttpApiEndpoint.get("extension", "/extensions/:extension", { params: extension, success: ExtensionInput, error }),
    HttpApiEndpoint.put("editExtension", "/extensions/:extension", {
      params: extension,
      payload: ExtensionEdit,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.delete("removeExtension", "/extensions/:extension", { params: extension, error }).annotate(
      NeedsOfStaff,
      "catalog.delete",
    ),

    /** What customers look for extensions by. */
    HttpApiEndpoint.get("extensionCategories", "/extension-categories", {
      success: Schema.Array(ExtensionCategoryView),
      error,
    }),
    HttpApiEndpoint.post("addExtensionCategory", "/extension-categories", {
      payload: ExtensionCategoryInput,
      success: ExtensionCategoryId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.put("editExtensionCategory", "/extension-categories/:id", {
      params: extensionCategory,
      payload: ExtensionCategoryInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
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
