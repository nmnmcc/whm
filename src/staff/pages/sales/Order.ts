/** What was ordered, by whom, what came of it, and whether it is accepted. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { StaffRoute } from "../../routes.ts";
import { OrderWork } from "./OrderWork.ts";

export const Order = Html.component({
  name: "Order",
  props: Schema.Struct({ route: StaffRoute.subset(["Order"]) }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { params, search } = h.props.route;
    return OrderWork(h, { props: { id: params.id, queue: null, ...search } });
  },
});
