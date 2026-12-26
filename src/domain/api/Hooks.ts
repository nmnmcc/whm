/** Who is told of what happens: programs, the channels of a chat, and people by mail. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { HookConnection } from "../Connections.ts";
import { NotFound, Refused } from "../Errors.ts";
import {
  DeliveryEntry,
  DeliveryFilter,
  DeliveryView,
  Destination,
  EventName,
  EventPreview,
  HookChoices,
  HookInput,
  HookView,
  MadeHook,
  NewHook,
  SigningSecret,
} from "../Hooks.ts";
import { HookDeliveryId, HookId, SecretId } from "../Ids.ts";
import { Language } from "../Language.ts";
import { NotificationChanges, Notifications } from "../Notifications.ts";
import { Page } from "../Page.ts";
import { Replacement } from "../Secrets.ts";
import { AreaOfStaff, Confirmed, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const hook = { id: HookId };
const delivery = { id: HookDeliveryId };

/**
 * Hooks, by which wsctl tells programs and people what happens. Whoever changes one must also be allowed to see what
 * it sends.
 */
export class HooksApi extends HttpApiGroup.make("hooks")
  .add(
    /**
     * How often each event happens, and what the administrators have mails about. Which events the hooks wait for says
     * the list of them. Without the permission to see who works here, only the wishes of the caller are in it.
     */
    HttpApiEndpoint.get("notifications", "/notifications", { success: Notifications, error }),
    /**
     * Changes who is told of what, for any hooks and administrators at once. Whoever names another administrator must be
     * allowed to change them.
     */
    HttpApiEndpoint.put("changeNotifications", "/notifications", { payload: NotificationChanges, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** The hooks, by which wsctl tells others what happens. */
    HttpApiEndpoint.get("list", "/hooks", { success: Schema.Array(HookView), error }),
    /** Answers with the secret if the hook leads to a program. It is not shown again. */
    HttpApiEndpoint.post("add", "/hooks", { payload: NewHook, success: MadeHook, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /**
     * What the conditions of a hook can name: groups of customers, departments, products and statuses of tickets. And
     * how often each event has happened lately, of those that whoever asks may see.
     */
    HttpApiEndpoint.get("choices", "/hook-choices", { success: HookChoices, error }),
    /**
     * What a message about an event says, by the last one within 30 days. It is `null` if there was none, and only for
     * whoever may see what the event is about.
     */
    HttpApiEndpoint.get("preview", "/hook-previews/:event", {
      params: { event: EventName },
      query: { language: Language },
      success: Schema.NullOr(EventPreview),
      error,
    }),
    /** A hook: what it waits for, whom it tells, and how that goes. */
    HttpApiEndpoint.get("get", "/hooks/:id", { params: hook, success: HookConnection, error }),
    /** Changes a hook. Its secret stays. */
    HttpApiEndpoint.put("edit", "/hooks/:id", { params: hook, payload: HookInput, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Deletes a hook with everything that it has sent. */
    HttpApiEndpoint.delete("remove", "/hooks/:id", { params: hook, error }).annotate(NeedsOfStaff, "settings.delete"),
    /** Where the hook leads is replaced as a whole, as nobody can read what was there. */
    HttpApiEndpoint.put("redirect", "/hooks/:id/destination", { params: hook, payload: Destination, error })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Answers with the copy, which is off until someone turns it on. */
    HttpApiEndpoint.post("copy", "/hooks/:id/copies", { params: hook, success: HookId, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** Sends the event `HookTested`, even if the hook is off. */
    HttpApiEndpoint.post("test", "/hooks/:id/tests", { params: hook, error }).annotate(NeedsOfStaff, "settings.change"),
    /**
     * Makes a new secret, which is not shown again. For as many days as you say, events are signed with the one before
     * as well.
     */
    HttpApiEndpoint.post("replaceSecret", "/hooks/:id/secrets", {
      params: hook,
      payload: Replacement,
      success: SigningSecret,
      error,
    })
      .annotate(NeedsOfStaff, "settings.change")
      .middleware(Confirmed),
    /** Ends a secret at once that another one has replaced, once the program that listens knows the new one. */
    HttpApiEndpoint.delete("endSecret", "/hooks/:id/secrets/:secret", {
      params: { ...hook, secret: SecretId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    /** What a hook has sent, the newest first. */
    HttpApiEndpoint.get("deliveries", "/hooks/:id/deliveries", {
      params: hook,
      query: DeliveryFilter,
      success: Page(DeliveryEntry),
      error,
    }),
    /** Sends everything now that has not arrived, whether it waits or was given up, in the order in which it happened. */
    HttpApiEndpoint.post("sendUndelivered", "/hooks/:id/undelivered", { params: hook, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
    /** One thing that a hook has sent, with each attempt and what was answered. */
    HttpApiEndpoint.get("delivery", "/hook-deliveries/:id", { params: delivery, success: DeliveryView, error }),
    /** Sends the same again. */
    HttpApiEndpoint.post("sendAgain", "/hook-deliveries/:id/retry", { params: delivery, error }).annotate(
      NeedsOfStaff,
      "settings.change",
    ),
  )
  .annotate(AreaOfStaff, "settings")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
