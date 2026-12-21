import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as CustomerNotes from "../CustomerNotes.ts";
import { inquiry } from "../Operation.ts";
import { change } from "./Customers.ts";

export const CustomerNotesLive = HttpApiBuilder.group(Api, "customerNotes", (handlers) =>
  handlers.handleAll({
    list: ({ params }) => inquiry(CustomerNotes.list(params.id)),
    sticky: ({ params }) => inquiry(CustomerNotes.sticky(params.id)),
    add: (request) => change(CustomerNotes.add(request.payload))(request),
    edit: (request) => change(CustomerNotes.edit(request.params.noteId, request.payload))(request),
    remove: (request) => change(CustomerNotes.remove(request.params.noteId))(request),
    colleagues: () => inquiry(CustomerNotes.colleagues),
  }),
);
