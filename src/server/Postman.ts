/** Writes the messages of whm in the language of whoever gets them, and sends them. */
import { Context, type Effect } from "effect";

import type { Recipient } from "#domain/Job";
import type { Message } from "#domain/Message";

import type { ModuleError } from "./modules/ModuleError.ts";

export class Postman extends Context.Service<
  Postman,
  { readonly deliver: (recipient: Recipient, message: Message) => Effect.Effect<void, ModuleError> }
>()("whm/server/Postman") {}
