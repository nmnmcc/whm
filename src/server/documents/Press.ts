/** What is asked of the thread that prints, and what it answers. */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { Transferable } from "effect/workers";

import { PagePicture } from "#domain/Documents";

import { Printable } from "./Sheet.ts";

export const Press = RpcGroup.make(
  Rpc.make("Print", {
    payload: Printable,
    success: Schema.Struct({
      pdf: Transferable.Uint8Array,
      /** The characters that no font has. A sign that says so stands in their place. */
      unknown: Schema.Array(Schema.String),
    }),
  }),
  Rpc.make("Draw", { payload: Printable, success: PagePicture }),
);
