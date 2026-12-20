/** Prints documents. */
import { Context, type Effect } from "effect";

import type { Sheet } from "./Sheet.ts";

export class Printer extends Context.Service<
  Printer,
  { readonly print: (sheet: Sheet) => Effect.Effect<Uint8Array> }
>()("wsctl/server/documents/Printer") {}
