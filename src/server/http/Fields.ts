import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";
import type { FieldOwner } from "#domain/CustomFields";

import * as CustomFields from "../CustomFields.ts";
import { inquiry, operation } from "../Operation.ts";
import * as TicketFields from "../TicketFields.ts";

const customers: FieldOwner = { _tag: "Customers" };

export const FieldsLive = HttpApiBuilder.group(Api, "fields", (handlers) =>
  handlers.handleAll({
    customerFields: () => inquiry(CustomFields.list(customers)),
    addCustomerField: ({ payload }) => operation(CustomFields.add(customers, payload)),
    editCustomerField: ({ params, payload }) => operation(CustomFields.edit(customers, params.field, payload)),
    removeCustomerField: ({ params }) => operation(CustomFields.remove(customers, params.field)),
    departmentFields: ({ params }) => inquiry(CustomFields.list({ _tag: "Department", departmentId: params.id })),
    addDepartmentField: ({ params, payload }) =>
      operation(CustomFields.add({ _tag: "Department", departmentId: params.id }, payload)),
    editDepartmentField: ({ params, payload }) => operation(TicketFields.editField(params.id, params.field, payload)),
    removeDepartmentField: ({ params }) =>
      operation(CustomFields.remove({ _tag: "Department", departmentId: params.id }, params.field)),
  }),
);

export const ProductFieldsLive = HttpApiBuilder.group(Api, "productFields", (handlers) =>
  handlers.handleAll({
    list: ({ params }) => inquiry(CustomFields.list({ _tag: "Product", productId: params.id })),
    add: ({ params, payload }) => operation(CustomFields.add({ _tag: "Product", productId: params.id }, payload)),
    edit: ({ params, payload }) =>
      operation(CustomFields.edit({ _tag: "Product", productId: params.id }, params.field, payload)),
    remove: ({ params }) => operation(CustomFields.remove({ _tag: "Product", productId: params.id }, params.field)),
  }),
);
