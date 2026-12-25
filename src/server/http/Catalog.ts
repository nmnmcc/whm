import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Catalog from "../Catalog.ts";
import * as ExtensionPrices from "../ExtensionPrices.ts";
import * as Extensions from "../Extensions.ts";
import { inquiry, operation } from "../Operation.ts";
import * as Options from "../Options.ts";
import * as ProductCharges from "../ProductCharges.ts";
import * as ProductDrafts from "../ProductDrafts.ts";
import * as ProductGroups from "../ProductGroups.ts";
import * as ProductPreview from "../ProductPreview.ts";
import * as Products from "../Products.ts";
import * as ProductSales from "../ProductSales.ts";
import * as ProductTranslations from "../ProductTranslations.ts";
import * as ProductVersions from "../ProductVersions.ts";
import * as Promotions from "../Promotions.ts";
import * as PromotionSales from "../PromotionSales.ts";
import * as PromotionTrials from "../PromotionTrials.ts";
import * as UsagePrices from "../UsagePrices.ts";
import { explained } from "./Elsewhere.ts";

export const CatalogLive = HttpApiBuilder.group(Api, "catalog", (handlers) =>
  handlers.handleAll({
    choices: () => inquiry(Catalog.choices),

    groups: () => inquiry(ProductGroups.list),
    addGroup: ({ payload }) => operation(ProductGroups.add(payload)),
    group: ({ params }) => inquiry(ProductGroups.view(params.id)),
    arrangeGroups: ({ payload }) => operation(ProductGroups.arrange(payload)),
    editGroup: ({ params, payload }) => operation(ProductGroups.edit(params.id, payload)),
    removeGroup: ({ params }) => operation(ProductGroups.remove(params.id)),

    products: () => inquiry(Products.list),
    addProduct: ({ payload }) => operation(Products.add(payload)),
    startProduct: ({ payload }) => operation(Products.start(payload)),
    arrangeProducts: ({ payload }) => operation(Products.arrange(payload)),
    product: ({ params }) => inquiry(Products.view(params.id)),
    editProduct: ({ params, payload }) => operation(Products.edit(params.id, payload)),
    setProductStatus: ({ params, payload }) => operation(Products.setStatus(params.id, payload.status)),
    retireProduct: ({ params, payload }) => operation(Products.retire(params.id, payload)),
    keepProduct: ({ params }) => operation(Products.keep(params.id)),
    setProductStock: ({ params, payload }) => operation(Products.setStock(params.id, payload.stock)),
    productPreview: ({ params, query }) => inquiry(ProductPreview.view(params.id, query)),
    productCharges: ({ params, query }) => inquiry(ProductCharges.view(params.id, query.currency)),
    productTranslations: ({ params }) => inquiry(ProductTranslations.list(params.id)),
    productDraft: ({ params }) => inquiry(ProductDrafts.view(params.id)),
    saveProductDraft: ({ params, payload }) => operation(Products.draft(params.id, payload)),
    discardProductDraft: ({ params }) => operation(ProductDrafts.undo(params.id, null)),
    undoProductDraft: ({ params }) => operation(ProductDrafts.undo(params.id, params.part)),
    publishProduct: ({ params, payload }) => operation(Products.publish(params.id, payload)),
    postponeProductPart: ({ params }) => operation(Products.postpone(params.id, params.part)),
    productIncomes: () => inquiry(ProductSales.incomes),
    productSales: ({ params }) => inquiry(ProductSales.view(params.id)),
    productMatches: ({ params }) => inquiry(ProductSales.matches(params.id)),
    productVersions: ({ params }) => inquiry(ProductVersions.list(params.id)),
    commission: ({ params }) => inquiry(Products.commission(params.id)),
    setCommission: ({ params, payload }) => operation(Products.setCommission(params.id, payload)),
    usagePrices: ({ params }) => inquiry(UsagePrices.view(params.id)),
    setUsagePrices: ({ params, payload }) => operation(UsagePrices.save(params.id, payload)),
    duplicateProduct: ({ params }) => operation(Products.duplicate(params.id)),
    removeProduct: ({ params }) => operation(Products.remove(params.id)),

    optionGroups: () => inquiry(Options.list),
    addOptionGroup: ({ payload }) => operation(Options.add(payload)),
    optionGroup: ({ params }) => inquiry(Options.view(params.id)),
    editOptionGroup: ({ params, payload }) => operation(Options.edit(params.id, payload)),
    removeOptionGroup: ({ params }) => operation(Options.remove(params.id)),

    promotions: ({ query }) => inquiry(Promotions.list(query)),
    promotionCounts: ({ query }) => inquiry(Promotions.counts(query)),
    promotionIncomes: ({ query }) => inquiry(PromotionSales.incomes(query)),
    promotionUse: ({ params }) => inquiry(PromotionSales.use(params.id)),
    tryPromotion: ({ payload }) => inquiry(PromotionTrials.tryOut(payload)),
    stopPromotion: ({ params, payload }) => operation(Promotions.stop(params.id, payload)),
    addPromotion: ({ payload }) => operation(Promotions.add(payload)),
    addPromotions: ({ payload }) => operation(Promotions.addAll(payload)),
    promotion: ({ params }) => inquiry(Promotions.view(params.id)),
    editPromotion: ({ params, payload }) => operation(Promotions.edit(params.id, payload)),
    removePromotion: ({ params }) => operation(Promotions.remove(params.id)),

    extensions: ({ query }) => inquiry(ExtensionPrices.list(query)),
    addExtension: ({ payload }) => operation(Extensions.add(payload)),
    arrangeExtensions: ({ payload }) => operation(Extensions.arrange(payload)),
    offeredExtensions: ({ payload }) => inquiry(ExtensionPrices.offers(payload)),
    startExtensions: ({ payload }) => operation(ExtensionPrices.start(payload)),
    extension: ({ params }) => inquiry(Extensions.view(params.extension)),
    editExtension: ({ params, payload }) => operation(Extensions.edit(params.extension, payload)),
    removeExtension: ({ params }) => operation(Extensions.remove(params.extension)),
    changeExtensions: ({ payload }) => operation(Extensions.change(payload)),

    extensionCategories: () => inquiry(Extensions.categories),
    arrangeExtensionCategories: ({ payload }) => operation(Extensions.arrangeCategories(payload)),
    addExtensionCategory: ({ payload }) => operation(Extensions.addCategory(payload)),
    editExtensionCategory: ({ params, payload }) => operation(Extensions.editCategory(params.id, payload)),
    removeExtensionCategory: ({ params }) => operation(Extensions.removeCategory(params.id)),

    costState: () => inquiry(ExtensionPrices.state),
    costChanges: ({ query }) => inquiry(ExtensionPrices.changes(query)),
    readCosts: ({ params }) => explained(ExtensionPrices.follow(params.registrar)),
    unsoldExtensions: ({ params }) => inquiry(ExtensionPrices.unsold(params.registrar)),
    proposePrices: ({ payload }) => inquiry(ExtensionPrices.propose(payload)),
    priceExtensions: ({ payload }) => operation(ExtensionPrices.price(payload)),
  }),
);
