/** The transfer of whoever pays for somebody else with a link. */
import { Redacted, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { TransferDetails } from "./BankTransfer.ts";

class GetSharedTransfer extends UiHttpApi.QueryService<GetSharedTransfer>()("customer/GetSharedTransfer", {
  ...queries,
  group: "paymentLinks",
  endpoint: "transfer",
}) {}
export const SharedTransfer = Html.component({
  name: "SharedTransfer",
  props: Schema.Struct({ route: CustomerRoute.subset(["SharedTransfer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    transfer: {
      query: GetSharedTransfer,
      args: ({
        props: {
          route: { params },
        },
      }) => ({ params: { ...params, token: Redacted.make(params.token) } }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) =>
      LoadedPage(h, h.reads.words, h.queries.transfer, (transfer) =>
        TransferDetails(h, { props: { transfer, token: h.props.route.params.token } }),
      ),
  })
  .pipe(Component.provide(GetSharedTransfer.layer));
