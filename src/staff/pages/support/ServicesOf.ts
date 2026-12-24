/** The services that a ticket or a project can be about. Not everyone who works on those sees them. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Html } from "effect/ui/html";

import { CustomerId } from "#domain/Ids";

import { Visit } from "../../Visit.ts";
import { ListCustomerServices } from "../customers/Records.ts";

const decode = Schema.decodeOption(CustomerId);

export const ServicesOf = Html.component({
  name: "ServicesOf",
  props: Schema.Struct({ chosen: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit },
  queries: {
    services: {
      query: ListCustomerServices,
      args: ({ props: { chosen }, reads: { visit } }) =>
        visit.may("services")
          ? Option.getOrUndefined(Option.map(decode(chosen), (customerId) => ({ query: { customerId } })))
          : undefined,
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({
    services: Option.match(AsyncResult.value(p.queries.services), {
      onNone: () => [],
      onSome: ({ entries }) => entries,
    }),
  }),
});
