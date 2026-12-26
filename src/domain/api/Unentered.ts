/** What servers and registrars have and no record here knows, of all of them at once. */
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Forbidden, Refused, TooMany } from "../Errors.ts";
import { Entries, EntriesResult, Hiding, UnenteredView } from "../Unentered.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, TooMany, Forbidden];

export class UnenteredApi extends HttpApiGroup.make("unentered")
  .add(
    /**
     * Asks every server and every registrar that can tell what it has, which can take a while. One that does not answer is
     * named with the reason, and the others are told all the same.
     */
    HttpApiEndpoint.get("find", "/unentered", { success: UnenteredView, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
    /**
     * Enters what belongs to customers, so that it is billed from its day on. Nothing is set up, registered or invoiced
     * by it. Each is entered on its own: what cannot be is told with the reason, and the others are entered.
     */
    HttpApiEndpoint.post("enter", "/unentered", { payload: Entries, success: EntriesResult, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
    /** Hides what is no customer's, such as the account of the operator, or shows it again. */
    HttpApiEndpoint.put("hide", "/unentered/hidden", { payload: Hiding, error }).annotate(
      NeedsOfStaff,
      "services.change",
    ),
  )
  .annotate(AreaOfStaff, "services")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
