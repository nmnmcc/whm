/** What staff note about customers for each other. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NoteInput, NoteView } from "../CustomerNotes.ts";
import { NotFound, Refused } from "../Errors.ts";
import { CustomerId, CustomerNoteId } from "../Ids.ts";
import { Colleague } from "../Support.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const params = { id: CustomerId };
const note = { ...params, noteId: CustomerNoteId };

export class CustomerNotesApi extends HttpApiGroup.make("customerNotes")
  .add(
    /**
     * The notes that staff write about a customer, those that stick first. The pages of the customer do not show them.
     */
    HttpApiEndpoint.get("list", "/customers/:id/notes", { params, success: Schema.Array(NoteView), error }),
    /** Whoever sees something of a customer sees what sticks to it. */
    HttpApiEndpoint.get("sticky", "/customers/:id/sticky-notes", {
      params,
      success: Schema.Array(NoteView),
      error,
    }).annotate(NeedsOfStaff, { oneOf: ["customers", "orders", "billing", "services", "support", "projects"] }),
    /** Writes a note about a customer. */
    HttpApiEndpoint.post("add", "/customers/:id/notes", {
      params,
      payload: NoteInput,
      success: CustomerNoteId,
      error,
    }).annotate(NeedsOfStaff, "customers.change"),
    /** Changes a note about a customer. */
    HttpApiEndpoint.put("edit", "/customers/:id/notes/:noteId", { params: note, payload: NoteInput, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    // Removing a note changes the account. It does not delete it.
    /** Deletes a note about a customer. */
    HttpApiEndpoint.delete("remove", "/customers/:id/notes/:noteId", { params: note, error }).annotate(
      NeedsOfStaff,
      "customers.change",
    ),
    /** Who can be named in a note, as they see customers. */
    HttpApiEndpoint.get("colleagues", "/note-colleagues", { success: Schema.Array(Colleague), error }),
  )
  .annotate(AreaOfStaff, "customers")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
