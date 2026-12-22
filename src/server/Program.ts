/**
 * What wsctl does, without what it runs on. Whoever starts it adds a database, a
 * place for files, and the ways to mail servers, panels and printers.
 */
import { Layer } from "effect";
import { PersistedQueue, RateLimiter } from "effect/persistence";

import { Told } from "./Balances.ts";
import * as Documents from "./documents/Documents.ts";
import * as Fulfilment from "./Fulfilment.ts";
import * as Herald from "./hooks/Herald.ts";
import { Jobs } from "./Jobs.ts";
import { Postman } from "./Postman.ts";
import { Vault } from "./security/Vault.ts";
import { Site } from "./Site.ts";
import { Vouched } from "./TaxIds.ts";
import * as Worker from "./Worker.ts";

const inTable = { tableName: "jobs" };

/** Keeps jobs in the database, so that none is lost. It makes its table itself, and brings it up to date. */
export const queue = PersistedQueue.layer.pipe(Layer.provideMerge(PersistedQueue.layerStoreSql(inTable)), Layer.orDie);

/** The same for whoever only looks at the jobs, and changes nothing. */
export const queueAsItIs = PersistedQueue.layer.pipe(Layer.provideMerge(PersistedQueue.layerStorageSql(inTable)));

/** What everything works with that touches the installation. Whoever starts it says where tries are counted. */
export const core = Layer.mergeAll(Herald.layer, Told.layer, Fulfilment.layer, Vouched.layer, RateLimiter.layer).pipe(
  Layer.provideMerge(Layer.merge(Jobs.layer, Site.layer)),
  Layer.provideMerge(Vault.layer),
  Layer.provideMerge(queue),
);

/** Writes mails, with the documents that belong to them. */
export const mails = Postman.layer.pipe(Layer.provideMerge(Documents.enclosures));

/** Does the work in the background, and forgets jobs that are long done. */
export const background = Layer.merge(Worker.layer, PersistedQueue.layerCleanup());
