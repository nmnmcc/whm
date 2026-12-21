/** Links in the panel of a service that lead to pages here, which the operator chooses and names. */
import { Array, Schema, Struct } from "effect";

import { expects } from "./Problem.ts";
import { Line } from "./Text.ts";
import { inEach } from "./Translated.ts";

/** Where a link can lead. Those that are about one service are about the one of the panel. */
export const PanelPage = Schema.Literals([
  "home",
  "service",
  "upgrade",
  "invoices",
  "payMethods",
  "tickets",
  "newTicket",
  "domains",
  "store",
  "help",
  "status",
  "account",
]);
export type PanelPage = typeof PanelPage.Type;

export const PanelLink = Schema.Struct({
  page: PanelPage,
  /** Where it is missing, the link has the usual name in the language of the owner of the account. */
  name: inEach(Line),
});
export type PanelLink = typeof PanelLink.Type;

/** In the order in which the panel shows them, each page once. */
export const PanelLinks = Schema.Array(PanelLink).check(
  Schema.makeFilter(
    (links: ReadonlyArray<PanelLink>) => Array.dedupe(Array.map(links, Struct.get("page"))).length === links.length,
    expects("unique"),
  ),
);
