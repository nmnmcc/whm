/**
 * Links in the panels of services to pages here. Each one has a token of its
 * own, which the panel shows when it asks where someone goes who follows it.
 * They come in as the owner of the account if links that sign in are allowed
 * there. Otherwise they come to the page, and sign in themselves.
 */
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { Array, Effect, Option, Redacted, Schema } from "effect";

import { CustomerRoute } from "#customer/routes";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import type { PanelLink, PanelPage } from "#domain/PanelLinks";
import type { Settings } from "#domain/Settings";
import { LiveServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as EntryLinks from "./EntryLinks.ts";
import { provision } from "./Jobs.ts";
import type { Link, LinkKind } from "./modules/Panel.ts";
import { Office, operation, withAccount } from "./Operation.ts";
import * as Tokens from "./security/Tokens.ts";
import { customerPage, panelEntrance, Within } from "./Site.ts";
import { wordingFor } from "./Wording.ts";

const { panelEntries, services } = tables;

const routes: { readonly [P in PanelPage]: (id: ServiceId) => CustomerRoute } = {
  home: () => CustomerRoute.Home(),
  service: (id) => CustomerRoute.Service({ params: { id } }),
  upgrade: (id) => CustomerRoute.ServicePart({ params: { id, part: "plan" }, search: {} }),
  invoices: () => CustomerRoute.Invoices(),
  payMethods: () => CustomerRoute.PayMethods(),
  tickets: () => CustomerRoute.Tickets(),
  newTicket: () => CustomerRoute.NewTicket(),
  domains: () => CustomerRoute.Domains(),
  store: () => CustomerRoute.Store(),
  help: () => CustomerRoute.Help(),
  status: () => CustomerRoute.Status(),
  account: () => CustomerRoute.Account(),
};

/** Where a panel puts each link. Who wants more goes to the store, as to an upgrade. */
const kinds: { readonly [P in PanelPage]: LinkKind } = {
  home: "customer_service",
  service: "customer_service",
  upgrade: "upgrade",
  invoices: "billing",
  payMethods: "billing",
  tickets: "support",
  newTicket: "support",
  domains: "customer_service",
  store: "upgrade",
  help: "support",
  status: "support",
  account: "customer_service",
};

/** The links for the panel of a service, with names in the language of its owner, and the digests of their tokens. */
export const make = Effect.fn("PanelLinks.make")(function* (settings: Settings, language: Language, id: ServiceId) {
  const { messages } = wordingFor({ language, region: null, timeZone: null }, settings);
  const entrance = yield* panelEntrance;
  return yield* Effect.forEach(settings.panelLinks, ({ name, page }: PanelLink) =>
    Effect.gen(function* () {
      const { digest, token } = yield* Tokens.make;
      const link: Link = {
        name: page,
        kind: kinds[page],
        label: name[language] ?? messages.vocabulary.panelPage[page],
        page: yield* customerPage(routes[page](id)),
        entrance,
        token,
      };
      return { link, digest, page };
    }),
  );
});

/** Whether whoever is in the panel of a service of a customer comes in here as the owner, by one of the links there. */
export const letIn = Effect.fn("PanelLinks.letIn")(function* (id: CustomerId) {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  if (Array.isReadonlyArrayEmpty(settings.panelLinks)) return false;
  const customer = yield* read.query.customers.findFirst({ where: { id }, columns: { entryLinks: true } });
  return customer !== undefined && (yield* EntryLinks.areAllowed(customer));
});

/** Keeps the tokens of the links that the panel of a service shows now. Those from before work no more. */
export const keep = Effect.fn("PanelLinks.keep")(function* (
  id: ServiceId,
  made: ReadonlyArray<{ readonly digest: Uint8Array; readonly page: PanelPage }>,
) {
  const writer = yield* Writer;
  yield* writer.delete(panelEntries).where(eq(panelEntries.serviceId, id));
  if (Array.isReadonlyArrayNonEmpty(made)) {
    yield* writer.insert(panelEntries).values(Array.map(made, ({ digest, page }) => ({ digest, page, serviceId: id })));
  }
});

/** Has the panels of all services that run show the links that the operator chose now. */
export const renewAll = Effect.gen(function* () {
  const writer = yield* Writer;
  const running = yield* writer
    .select({ id: services.id })
    .from(services)
    .where(and(isNotNull(services.serverId), inArray(services.status, LiveServiceStatus.literals)));
  yield* Effect.forEach(running, ({ id }) => provision(id, "links"), { discard: true });
});

/** What a panel shows when someone follows a link. cPanel names the fields, but not how it sends them. */
export const Followed = Schema.Struct({ token: Schema.String });

/** Where someone goes who follows a link in a panel, if the panel shows the token of one. */
export const enter = Effect.fn("PanelLinks.enter")(function* ({ token }: typeof Followed.Type) {
  const { read } = yield* Database;
  const digest = yield* Tokens.digestOf(Redacted.make(token));
  const [found] = yield* read
    .select({ page: panelEntries.page, id: services.id, customerId: services.customerId, status: services.status })
    .from(panelEntries)
    .innerJoin(services, eq(services.id, panelEntries.serviceId))
    .where(eq(panelEntries.digest, digest));
  if (found === undefined || !Schema.is(LiveServiceStatus)(found.status)) return Option.none();
  const page = routes[found.page](found.id);
  const signedIn = operation(withAccount(found.customerId)(EntryLinks.into(page))).pipe(
    Effect.map(({ url }) => new URL(Redacted.value(url))),
    Effect.catchTag(["Refused", "NotFound"], () => Effect.provideService(customerPage(page), Within, found.customerId)),
  );
  return Option.some(yield* signedIn);
});
