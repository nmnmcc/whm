/** Prints documents. */
import { Context, type Effect } from "effect";

import type { PagePicture } from "#domain/Documents";

import type { Printable } from "./Sheet.ts";

export class Printer extends Context.Service<
  Printer,
  {
    readonly print: (printable: Printable) => Effect.Effect<Uint8Array>;
    /** The first page as a picture. */
    readonly draw: (printable: Printable) => Effect.Effect<PagePicture>;
  }
>()("wsctl/server/documents/Printer") {}
