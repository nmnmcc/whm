/** Custom fields, as staff define them for customers, products and departments. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { FieldInput, FieldView } from "../CustomFields.ts";
import { NotFound, Refused } from "../Errors.ts";
import { DepartmentId, FieldId, ProductId } from "../Ids.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";

const error = [Refused, NotFound];
const success = Schema.Array(FieldView);
const field = { field: FieldId };
const product = { id: ProductId };
const department = { id: DepartmentId };

/** The custom fields of customers and of the tickets of departments. */
export class FieldsApi extends HttpApiGroup.make("fields")
  .add(
    /** The custom fields of customers. */
    HttpApiEndpoint.get("customerFields", "/customer-fields", { success, error }),
    /** Adds a custom field to customers. */
    HttpApiEndpoint.post("addCustomerField", "/customer-fields", {
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a custom field of customers. What was filled in stays. */
    HttpApiEndpoint.put("editCustomerField", "/customer-fields/:field", {
      params: field,
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Deletes a custom field of customers with everything that was filled in. */
    HttpApiEndpoint.delete("removeCustomerField", "/customer-fields/:field", { params: field, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    /** The custom fields of the tickets of a department. */
    HttpApiEndpoint.get("departmentFields", "/departments/:id/fields", { params: department, success, error }),
    /** Adds a custom field to the tickets of a department. */
    HttpApiEndpoint.post("addDepartmentField", "/departments/:id/fields", {
      params: department,
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a custom field of the tickets of a department. What was filled in stays. */
    HttpApiEndpoint.put("editDepartmentField", "/departments/:id/fields/:field", {
      params: { ...department, ...field },
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Deletes a custom field of the tickets of a department with everything that was filled in. */
    HttpApiEndpoint.delete("removeDepartmentField", "/departments/:id/fields/:field", {
      params: { ...department, ...field },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .annotate(AreaOfStaff, "settings")
  .prefix("/staff") {}

/** The custom fields of products. They belong to the catalog, which other staff may change than the settings. */
export class ProductFieldsApi extends HttpApiGroup.make("productFields")
  .add(
    /** The custom fields for which a product asks. */
    HttpApiEndpoint.get("list", "/products/:id/fields", { params: product, success, error }),
    /** Adds a custom field to a product. */
    HttpApiEndpoint.post("add", "/products/:id/fields", {
      params: product,
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Changes a custom field of a product. What was filled in stays. */
    HttpApiEndpoint.put("edit", "/products/:id/fields/:field", {
      params: { ...product, ...field },
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    /** Deletes a custom field of a product with everything that was filled in. */
    HttpApiEndpoint.delete("remove", "/products/:id/fields/:field", {
      params: { ...product, ...field },
      error,
    }).annotate(NeedsOfStaff, "catalog.delete"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .annotate(AreaOfStaff, "catalog")
  .prefix("/staff") {}
