/** What is known of the customer who is chosen for a project: how they pay for it, and their tickets. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { CustomerId } from "#domain/Ids";

import { queries } from "../../Client.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerTickets } from "../customers/Records.ts";

export class GetProjectPayer extends UiHttpApi.QueryService<GetProjectPayer>()("staff/GetProjectPayer", {
  ...queries,
  group: "projects",
  endpoint: "payer",
}) {}

const decode = Schema.decodeOption(CustomerId);

export const Payer = Html.component({
  name: "Payer",
  props: Schema.Struct({ chosen: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit },
  queries: {
    payer: {
      query: GetProjectPayer,
      args: ({ props: { chosen } }) => Option.getOrUndefined(Option.map(decode(chosen), (id) => ({ params: { id } }))),
    },
    tickets: {
      query: ListCustomerTickets,
      args: ({ props: { chosen }, reads: { visit } }) =>
        visit.may("support")
          ? Option.getOrUndefined(Option.map(decode(chosen), (customerId) => ({ query: { customerId } })))
          : undefined,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({
    payer: Option.getOrNull(AsyncResult.value(p.queries.payer)),
    tickets: Option.match(AsyncResult.value(p.queries.tickets), {
      onNone: () => [],
      onSome: ({ entries }) => entries,
    }),
  }),
});
