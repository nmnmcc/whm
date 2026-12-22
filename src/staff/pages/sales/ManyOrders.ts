/** What staff do with several orders of the list at once. */
import { Array, Layer, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { WithdrawnStatus } from "#domain/Orders";
import { some } from "#domain/Several";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { NothingChosen } from "../../Several.ts";

export class AcceptOrders extends UiHttpApi.CommandService<AcceptOrders>()("staff/AcceptOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "acceptSeveral",
}) {}
class WithdrawOrders extends UiHttpApi.CommandService<WithdrawOrders>()("staff/WithdrawOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "withdrawSeveral",
}) {}
class RemoveOrders extends UiHttpApi.CommandService<RemoveOrders>()("staff/RemoveOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "removeSeveral",
}) {}

const Deed = Schema.Literals(["accept", ...WithdrawnStatus.literals, "remove"]);

const Chosen = Schema.Struct({ orders: some(OrderId), deed: Deed });
type Chosen = typeof Chosen.Type;

const Handle: Form.Sender<Chosen, typeof AcceptOrders.success.Type, AcceptOrders | RemoveOrders | WithdrawOrders> = {
  success: AcceptOrders.success,
  make: ({ deed, orders }) => {
    if (deed === "accept") return AcceptOrders.make({ payload: { orders } });
    if (deed === "remove") return RemoveOrders.make({ payload: { orders } });
    return WithdrawOrders.make({ payload: { orders, as: deed, endsRunning: false } });
  },
};

/** It knows which orders are shown, as one that has left the list meanwhile is not meant any more. */
export const ManyForm = Form.about("ManyForm", Schema.Array(OrderId), {
  input: Chosen,
  command: Handle,
  args: ({ deed, orders }, shown) => ({ deed, orders: Array.intersection(orders, shown) }),
  forget: (values) => ({ ...values, orders: [] }),
  isFleeting: true,
});

export const nothingChosen: typeof Chosen.Encoded = { orders: [], deed: "accept" };

/** What is to be done with those that are chosen. */
export const Handling = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<typeof Chosen.Encoded>,
) => {
  const fields = Fields.of(h, words, form);
  if (!fields.maySend) return null;
  const { orders: own } = texts.sales;
  const deed = fields.cell("deed");
  const hints = { accept: undefined, cancelled: own.withdrawHint, fraud: own.withdrawHint, remove: own.removeHint };
  return h.div.class("form").children(
    fields.select(deed, {
      label: own.deed,
      hint: hints[deed.value],
      options: Array.map(Deed.literals, (value) => ({ value, label: own.deeds[value] })),
    }),
    NothingChosen(h, texts, form, fields.cell("orders")),
    fields.submit(own.go),
  );
};

export const manyLayer = Layer.mergeAll(AcceptOrders.layer, WithdrawOrders.layer, RemoveOrders.layer);
