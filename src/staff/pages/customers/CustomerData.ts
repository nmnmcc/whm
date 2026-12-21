/** Everything that is kept about a customer, in the parts that staff choose, as one file. */
import { LinkButton } from "@nmnmcc/material/Button";
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { Array, Schema } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { PatchAddress } from "#components/Searching";
import { Words } from "#components/Words";
import { DataPart, partsOf } from "#domain/CustomerData";
import { addressIn } from "#domain/Site";

import { addresses } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

const Message = UiSchema.TaggedEnum({ Toggled: { value: Schema.String } });

export const CustomerData = Html.component({
  name: "CustomerData",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerData"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: {
      // The address keeps what is chosen, and the parts keep their order.
      Toggled: ($, { value }) => {
        const chosen = partsOf($.props.route.search);
        const parts = Array.filter(DataPart.literals, (part) => chosen.includes(part) !== (part === value));
        const patch = { parts: parts.length === DataPart.literals.length ? undefined : Array.join(parts, ",") };
        return $.run(PatchAddress.make({ patch, isStep: false }).pipe(Command.asNoop));
      },
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.customers.data;
      const { params, search } = h.props.route;
      const chosen = partsOf(search);
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerData", () =>
        h.div.class("stack").children(
          h.p.children(own.about),
          ChipSet(h, {
            props: {
              label: own.parts,
              selection: "multiple",
              chips: Array.map(DataPart.literals, (value) =>
                ChipSetItem.Filter({
                  value,
                  label: words.messages.vocabulary.dataPart[value],
                  selected: chosen.includes(value),
                }),
              ),
            },
            onEmit: (event) => (event._tag === "Toggled" ? Message.Toggled({ value: event.value }) : undefined),
          }),
          chosen.length === 0
            ? h.p.class("faint").children(own.nothing)
            : h.div.class("row").children(
                LinkButton(h, {
                  label: own.download,
                  icon: "download",
                  color: "filled",
                  href: addressIn(visit.site, addresses.customerData.file({ params, query: search })),
                }).attr("rel", "external"),
              ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, PatchAddress.layer]));
