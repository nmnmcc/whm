import { Array, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import type { FieldOwner } from "#domain/CustomFields";
import type { FieldId } from "#domain/Ids";
import { grants } from "#domain/Permission";

import * as CustomFields from "../CustomFields.ts";
import { inquiry, operation } from "../Operation.ts";
import * as TicketFields from "../TicketFields.ts";
import { permitted } from "./Access.ts";

/** The part of wsctl that fields belong to, by what they are asked with. */
const areaOf = ({ _tag }: FieldOwner) => (_tag === "Product" ? "catalog" : "settings");

/** Lets those go on who may do something with the fields of each owner. */
const allowed = (doing: "change" | "delete", owners: ReadonlyArray<FieldOwner>) =>
  permitted(...Array.map(owners, (owner) => `${areaOf(owner)}.${doing}` as const));

/** The same for fields that are there already. */
const allowedWith = (doing: "change" | "delete", ...ids: ReadonlyArray<FieldId>) =>
  Effect.flatMap(inquiry(CustomFields.ownersOf(ids)), (owners) => allowed(doing, owners));

export const FieldsLive = HttpApiBuilder.group(Api, "fields", (handlers) =>
  handlers.handleAll({
    fields: ({ query }) =>
      Effect.flatMap(CurrentStaff, ({ session }) =>
        Effect.map(
          inquiry(CustomFields.list(query)),
          Array.filter(({ owner }) => grants(session.permissions, areaOf(owner))),
        ),
      ),
    addField: ({ payload }) => Effect.andThen(allowed("change", [payload.owner]), operation(CustomFields.add(payload))),
    arrangeFields: ({ payload }) =>
      Effect.andThen(allowedWith("change", ...payload), operation(CustomFields.arrange(payload))),
    editField: ({ params: { field }, payload }) =>
      Effect.andThen(allowedWith("change", field), operation(TicketFields.editField(field, payload))),
    removeField: ({ params: { field } }) =>
      Effect.andThen(allowedWith("delete", field), operation(CustomFields.remove(field))),
  }),
);
