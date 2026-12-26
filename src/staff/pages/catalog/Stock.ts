/** How many of a product are left. Every order takes one away, so that it holds at once and never waits. */
import { Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Opening } from "#components/Opening";
import { type Wording, Words } from "#components/Words";
import { ProductId } from "#domain/Ids";
import { type ProductView, Supply } from "#domain/Products";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class SetProductStock extends UiHttpApi.CommandService<SetProductStock>()("staff/SetProductStock", {
  ...commands,
  group: "catalog",
  endpoint: "setProductStock",
}) {}

const StockForm = Form.about("StockForm", ProductId, {
  input: Supply,
  command: SetProductStock,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** How many are left, among what is said of the order of a product, and the way to change that. */
export const StockLine = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { catalog: { products: own } }: StaffTexts,
  params: { readonly id: ProductId },
  { stock, waits: { kept, waiting } }: Pick<ProductView, "stock" | "waits">,
) =>
  h.div.class("field").children(
    h.div.class("field-label").children(own.left),
    h.div.class("row").children(
      h.span(stock === null ? own.unlimited : format.number(stock)),
      waiting + kept > 0 && h.span.class("faint").children(own.awaited(format.number(waiting), format.number(kept))),
      Opening(h, {
        key: "stock",
        props: {
          label: own.changeStock,
          href: StaffRoute.ProductDelivery.href({ params, search: { do: "stock" } }),
          look: "text",
        },
      }),
    ),
  );

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** The form in front of the page, as it does not wait with the rest until somebody publishes it. */
export const SettingStock = Html.component({
  name: "SettingStock",
  props: Schema.Struct({
    id: ProductId,
    supply: Schema.toType(Supply),
    isOpen: Schema.Boolean,
    /** Where the page is without this form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(Close.make({ name: "do" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, id, isOpen, supply } = h.props;
      const { products: own } = texts.catalog;
      return Front(h, {
        props: { title: isOpen ? own.stock : null, name: "do" },
        slots: {
          form: !isOpen
            ? null
            : StockForm(h, {
                props: { subject: id, initial: supply },
                onEmit: { Sent: () => Message.Saved() },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.optionalInteger(fields.cell("stock"), {
                      label: own.left,
                      hint: own.stockHint,
                      none: own.unlimited,
                    }),
                    fields.optionalDay(fields.cell("arrivesOn"), {
                      label: own.arrivesOn,
                      hint: own.arrivesHint,
                    }),
                    fields.finish(words.messages.common.save, back),
                  );
                },
              }),
        },
      });
    },
  })
  .pipe(Component.provide([SetProductStock.layer, Close.layer]));
