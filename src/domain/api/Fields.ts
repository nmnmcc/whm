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

export class FieldsApi extends HttpApiGroup.make("fields")
  .add(
    HttpApiEndpoint.get("customerFields", "/customer-fields", { success, error }),
    HttpApiEndpoint.post("addCustomerField", "/customer-fields", {
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editCustomerField", "/customer-fields/:field", {
      params: field,
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("removeCustomerField", "/customer-fields/:field", { params: field, error }).annotate(
      NeedsOfStaff,
      "settings.delete",
    ),
    HttpApiEndpoint.get("departmentFields", "/departments/:id/fields", { params: department, success, error }),
    HttpApiEndpoint.post("addDepartmentField", "/departments/:id/fields", {
      params: department,
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editDepartmentField", "/departments/:id/fields/:field", {
      params: { ...department, ...field },
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.delete("removeDepartmentField", "/departments/:id/fields/:field", {
      params: { ...department, ...field },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .annotate(AreaOfStaff, "settings")
  .prefix("/staff") {}

/** The fields of products belong to the catalog, which other staff may change than the settings. */
export class ProductFieldsApi extends HttpApiGroup.make("productFields")
  .add(
    HttpApiEndpoint.get("list", "/products/:id/fields", { params: product, success, error }),
    HttpApiEndpoint.post("add", "/products/:id/fields", {
      params: product,
      payload: FieldInput,
      success: FieldId,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.put("edit", "/products/:id/fields/:field", {
      params: { ...product, ...field },
      payload: FieldInput,
      error,
    }).annotate(NeedsOfStaff, "catalog.change"),
    HttpApiEndpoint.delete("remove", "/products/:id/fields/:field", {
      params: { ...product, ...field },
      error,
    }).annotate(NeedsOfStaff, "catalog.delete"),
  )
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .annotate(AreaOfStaff, "catalog")
  .prefix("/staff") {}
