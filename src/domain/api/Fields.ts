/** Custom fields, as staff define them for customers, products and departments. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { FieldInput, FieldView, NewField } from "../CustomFields.ts";
import { NotFound, Refused } from "../Errors.ts";
import { FieldId, ProductId } from "../Ids.ts";
import { NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { orderOf } from "./Catalog.ts";

const error = [Refused, NotFound];
const params = { field: FieldId };

/** Those of products belong to the catalog, which other staff may change than the settings. */
const changes = { oneOf: ["settings.change", "catalog.change"] } as const;

/** The custom fields of customers, of products and of the tickets of departments. */
export class FieldsApi extends HttpApiGroup.make("fields")
  .add(
    /**
     * The custom fields that you may see: those of customers and departments with the permission for the settings, those of
     * products with the one for the catalog. They come by whom they belong to, in the order in which they are asked.
     */
    HttpApiEndpoint.get("fields", "/fields", {
      query: {
        /** Only those of this product. */
        product: Schema.optionalKey(ProductId),
      },
      success: Schema.Array(FieldView),
      error,
    }).annotate(NeedsOfStaff, { oneOf: ["settings", "catalog"] }),
    /** Adds a custom field, behind the others of its owner. */
    HttpApiEndpoint.post("addField", "/fields", { payload: NewField, success: FieldId, error }).annotate(
      NeedsOfStaff,
      changes,
    ),
    /** Puts custom fields of the same owner in another order. */
    HttpApiEndpoint.put("arrangeFields", "/fields", { payload: orderOf(FieldId), error }).annotate(
      NeedsOfStaff,
      changes,
    ),
    /** Changes a custom field. What was filled in stays. */
    HttpApiEndpoint.put("editField", "/fields/:field", { params, payload: FieldInput, error }).annotate(
      NeedsOfStaff,
      changes,
    ),
    /** Deletes a custom field with everything that was filled in. */
    HttpApiEndpoint.delete("removeField", "/fields/:field", { params, error }).annotate(NeedsOfStaff, {
      oneOf: ["settings.delete", "catalog.delete"],
    }),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
