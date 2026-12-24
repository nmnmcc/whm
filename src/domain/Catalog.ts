/** What staff choose from when they edit what is on sale, whether or not they may change it in the settings. */
import { Schema } from "effect";

import { ExtensionCategoryView } from "./Extensions.ts";
import { CustomerGroupId, TemplateId } from "./Ids.ts";
import { PanelName, PanelView, RegistrarName } from "./Modules.ts";
import { PackageServer } from "./Packages.ts";

export const CatalogChoices = Schema.Struct({
  /** The groups of servers, each with the panels that it has. A server may be in none. */
  serverGroups: Schema.Array(Schema.Struct({ name: Schema.String, module: PanelName })),
  /** Every panel, with what a product tells it. */
  panels: Schema.Array(PanelView),
  /** Those that some server has. */
  served: Schema.Array(PanelName),
  /** The servers whose packages can become products. */
  packageServers: Schema.Array(PackageServer),
  welcomeTemplates: Schema.Array(Schema.Struct({ id: TemplateId, name: Schema.String })),
  /** Those that are switched on. */
  registrars: Schema.Array(RegistrarName),
  /** The groups of customers, which can have prices of their own. */
  customerGroups: Schema.Array(Schema.Struct({ id: CustomerGroupId, name: Schema.String })),
  extensionCategories: Schema.Array(ExtensionCategoryView),
});
export type CatalogChoices = typeof CatalogChoices.Type;
