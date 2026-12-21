/** Prints documents. */
import { Context, type Effect } from "effect";

import type { Printable } from "./Sheet.ts";

export class Printer extends Context.Service<
  Printer,
  { readonly print: (printable: Printable) => Effect.Effect<Uint8Array> }
>()("wsctl/server/documents/Printer") {}
