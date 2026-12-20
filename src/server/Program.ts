/**
 * What whm does, without what it runs on. Whoever starts it adds a database, a
 * place for files, and the ways to mail servers, panels and printers.
 */
import { Layer } from "effect";
import { PersistedQueue, RateLimiter } from "effect/persistence";

import * as Documents from "./documents/Documents.ts";
import * as Fulfilment from "./Fulfilment.ts";
import { Jobs } from "./Jobs.ts";
import * as Drivers from "./modules/Drivers.ts";
import { Postman } from "./Postman.ts";
import { Vault } from "./security/Vault.ts";
import { Site } from "./Site.ts";
import * as Worker from "./Worker.ts";

const queue = PersistedQueue.layer.pipe(
  Layer.provideMerge(PersistedQueue.layerStoreSql({ tableName: "jobs" })),
  Layer.orDie,
);

/** What everything works with that touches the installation. */
export const core = Layer.mergeAll(
  Jobs.layer,
  Fulfilment.layer,
  Site.layer,
  Vault.layer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
).pipe(Layer.provideMerge(queue));

/** What speaks to other systems: the drivers for them, and mails with their documents. */
export const outside = Postman.layer.pipe(Layer.provideMerge(Documents.enclosures), Layer.provideMerge(Drivers.layer));

/** Does the work in the background, and forgets jobs that are long done. */
export const background = Layer.merge(Worker.layer, PersistedQueue.layerCleanup());
