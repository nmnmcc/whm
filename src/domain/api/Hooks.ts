/** Who is told of what happens: programs, the channels of a chat, and people by mail. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import {
  DeliveryEntry,
  DeliveryFilter,
  DeliveryView,
  Destination,
  HookChoices,
  HookInput,
  HookView,
  MadeHook,
  NewHook,
  SigningSecret,
} from "../Hooks.ts";
import { HookDeliveryId, HookId } from "../Ids.ts";
import { Page } from "../Page.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const hook = { id: HookId };
const delivery = { id: HookDeliveryId };

/** Whoever calls these must also be allowed to see what the hook sends. */
export class HooksApi extends HttpApiGroup.make("hooks")
  .add(
    HttpApiEndpoint.get("list", "/hooks", { success: Schema.Array(HookView), error }),
    /** Answers with the secret if the hook leads to a program. It is not shown again. */
    HttpApiEndpoint.post("add", "/hooks", { payload: NewHook, success: MadeHook, error }),
    HttpApiEndpoint.get("choices", "/hook-choices", { success: HookChoices, error }),
    HttpApiEndpoint.get("get", "/hooks/:id", { params: hook, success: HookView, error }),
    HttpApiEndpoint.put("edit", "/hooks/:id", { params: hook, payload: HookInput, error }),
    HttpApiEndpoint.delete("remove", "/hooks/:id", { params: hook, error }),
    /** Where the hook leads is replaced as a whole, as nobody can read what was there. */
    HttpApiEndpoint.put("redirect", "/hooks/:id/destination", { params: hook, payload: Destination, error }),
    /** Answers with the copy, which is off until someone turns it on. */
    HttpApiEndpoint.post("copy", "/hooks/:id/copies", { params: hook, success: HookId, error }),
    /** Sends the event `HookTested`, even if the hook is off. */
    HttpApiEndpoint.post("test", "/hooks/:id/tests", { params: hook, error }),
    /** Makes a new secret. Events are signed with the former one as well until that is deleted. */
    HttpApiEndpoint.post("renewSecret", "/hooks/:id/secret", { params: hook, success: SigningSecret, error }),
    HttpApiEndpoint.delete("forgetFormerSecret", "/hooks/:id/former-secret", { params: hook, error }),
    HttpApiEndpoint.get("deliveries", "/hooks/:id/deliveries", {
      params: hook,
      query: DeliveryFilter,
      success: Page(DeliveryEntry),
      error,
    }),
    /** Sends everything again that was given up. */
    HttpApiEndpoint.post("sendFailed", "/hooks/:id/failed-deliveries", { params: hook, error }),
    HttpApiEndpoint.get("delivery", "/hook-deliveries/:id", { params: delivery, success: DeliveryView, error }),
    HttpApiEndpoint.post("sendAgain", "/hook-deliveries/:id/retry", { params: delivery, error }),
  )
  .annotate(NeedsOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
