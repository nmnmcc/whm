/**
 * What wsctl asks of the access point through which the operator takes part
 * in Peppol. A document is handed over first and sent afterwards, so that
 * the name it has there is kept before anything leaves: a send that is asked
 * for again, as after an answer that was lost, is not a second delivery.
 */
import type { Effect } from "effect";

import type { Endpoint } from "#domain/Electronic";

import type { AccountModule } from "../plugins/Module.ts";
import type { ModuleError } from "./ModuleError.ts";

/** Who sends a document and who receives it, by their participant IDs. */
export interface Route {
  readonly sender: Endpoint;
  readonly receiver: Endpoint;
}

/** What has become of a document that was sent. One that is still `waiting` has to be sent again. */
export type Progress =
  | { readonly state: "waiting" | "transit" | "delivered" }
  /** With the words of the access point, if it has any. */
  | { readonly state: "failed"; readonly detail: string | null };

/** An access point, opened with the account of the operator. */
export interface AccessPoint {
  /** Finds out whether the account works. */
  readonly trial: Effect.Effect<void, ModuleError>;
  /** Hands over a document in UBL without sending it, and answers with its name there. */
  readonly upload: (ubl: string) => Effect.Effect<string, ModuleError>;
  /** Sends a document that was handed over, unless it is on its way or has arrived already. */
  readonly send: (reference: string, route: Route) => Effect.Effect<void, ModuleError>;
  readonly progress: (reference: string) => Effect.Effect<Progress, ModuleError>;
}

/** An access point of a plugin, of which there is nothing to know before it is opened. */
export type AccessPointModule = AccountModule<null, AccessPoint>;
