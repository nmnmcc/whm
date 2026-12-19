/** What staff choose from when they edit what is on sale, whether or not they may change it in the settings. */
import { Schema } from "effect";

import { WelcomeTemplateId } from "./Ids.ts";
import { PanelName, RegistrarName } from "./Modules.ts";

export const CatalogChoices = Schema.Struct({
  /** The groups of servers, each with the panels that it has. A server may be in none. */
  serverGroups: Schema.Array(Schema.Struct({ name: Schema.String, module: PanelName })),
  welcomeTemplates: Schema.Array(Schema.Struct({ id: WelcomeTemplateId, name: Schema.String })),
  /** Those that are switched on. */
  registrars: Schema.Array(RegistrarName),
});
export type CatalogChoices = typeof CatalogChoices.Type;
