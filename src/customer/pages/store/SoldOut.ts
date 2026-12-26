/** What stands on the page of a product that is sold out: what it has, when there will be more, and the way to wait for it. */
import { Array, Option, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { choicesOf, Settings } from "#components/Choices";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { foreign } from "#components/Prose";
import { Beside, Figures, Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Outcome } from "#components/Submission";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { ProductId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { Awaited, keptHours, mostAwaited } from "#domain/StockWaits";
import { StoreProduct } from "#domain/Store";
import { Email } from "#domain/Text";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";
import { AwaitStock } from "./AwaitStock.ts";
import { ShowWait } from "./Queries.ts";
import type { StoreTexts } from "./Shelf.ts";

class ForgoStock extends UiHttpApi.CommandService<ForgoStock>()("customer/ForgoStock", {
  ...commands,
  group: "orders",
  endpoint: "forgoStock",
}) {}

const LeaveButton = Action.make("LeaveWaitingList", ProductId, {
  command: ForgoStock,
  args: (id) => ({ params: { id } }),
  needs: "orders",
});

const WaitForm = Form.about("WaitForm", Schema.Struct({ productId: ProductId, language: Language }), {
  input: Schema.Struct({
    /** Nobody asks an account for it, as its people get the mail. */
    email: Schema.NullOr(Email),
    quantity: Awaited.fields.quantity,
    options: Settings,
  }),
  command: AwaitStock,
  args: ({ email, options, quantity }, { language, productId }) => ({
    productId,
    wait: { email, quantity, choices: choicesOf(options), language },
  }),
});

/** The options of which one is chosen, such as systems. */
const selectable = ({ options }: StoreProduct) =>
  Array.flatMap(options, ({ kind, ...option }) => (kind === "select" ? [option] : []));

/** The place of the account among those who wait, or the form that gives it one. Whoever may not order sees neither. */
const Wait = Html.component({
  name: "Wait",
  props: Schema.Struct({ product: Schema.toType(StoreProduct) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    own: {
      query: ShowWait,
      args: ({ props, reads: { visit } }) =>
        visit.session !== null && mayAccess(visit.session, "orders") ? { params: { id: props.product.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { product } = h.props;
      const { store } = texts;
      const { format, language, messages } = words;
      const { wait } = store;
      const { session } = visit;
      if (session !== null && !mayAccess(session, "orders")) return h.div.class("as-is");
      const own = Option.getOrNull(AsyncResult.value(h.queries.own));
      if (session !== null && !AsyncResult.isSuccess(h.queries.own)) return h.div.class("as-is");
      if (own?._tag === "Waiting") {
        const leaving = { subject: product.id, label: wait.leave };
        return Part(
          h,
          { title: wait.title },
          Status(h, "good", wait.joined),
          Facts(h, [
            [wait.place, format.number(own.place)],
            [messages.document.quantity, format.number(own.quantity)],
          ]),
          h.div.children(LeaveButton(h, { props: leaving })),
        );
      }
      // Until their own address is confirmed, nobody can have mails sent from here.
      if (hasUnconfirmedAddress(visit)) return h.div.class("as-is");
      const chosen = selectable(product);
      return Part(
        h,
        { title: wait.title },
        WaitForm(h, {
          props: {
            success: null,
            subject: { productId: product.id, language },
            initial: {
              email: session === null ? "" : null,
              quantity: 1,
              options: Record.fromEntries(
                Array.map(chosen, ({ id, values }) => [id, { value: values[0].id, quantity: 1 }]),
              ),
            },
          },
          view: (form) => {
            const { email } = form.whole.value;
            // It stays, as people read it again while they wait for the mail.
            if (form.submission._tag === "Done" && email !== null) {
              return h.p.class("notice notice-good").attr("role", "status").children(wait.sent(email));
            }
            const fields = Fields.of(h, words, form);
            return fields.form(
              email !== null &&
                fields.text(
                  { ...fields.cell("email"), value: email },
                  { label: messages.entrance.signIn.email, type: "email", autocomplete: "email" },
                ),
              ...Array.map(chosen, ({ id, name, values }) =>
                h.div.key(id).children(
                  fields.select(Form.at(Form.at(fields.cell("options"), id), "value"), {
                    label: name.text,
                    options: Array.map(values, (value) => ({ value: value.id, label: value.name.text })),
                  }),
                ),
              ),
              product.quantities !== "one" &&
                fields.integer(fields.cell("quantity"), {
                  label: messages.document.quantity,
                  hint: wait.atMost(format.number(mostAwaited)),
                }),
              form.submission._tag === "Failed" && Outcome(h, words, form.submission),
              h.div.class("order-ways").children(
                Button(h, {
                  label: wait.join,
                  look: "main",
                  type: "submit",
                  isBusy: form.submission._tag === "Pending",
                }),
              ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ShowWait.layer, AwaitStock.layer, ForgoStock.layer]));

/** What is known of its arrival, what it has, and the way to wait for it. */
export const SoldOut = <M>(h: Html.H<M>, words: Wording, texts: StoreTexts, product: StoreProduct) => {
  const { arrival, currency, offers, traits } = product;
  const { format, messages } = words;
  const { wait } = texts;
  return h.div
    .class("stack stack-l")
    .children(
      Figures(h, [
        [wait.stock, format.number(0)],
        [wait.arrival, arrival === null || arrival.on === null ? "–" : format.day(arrival.on)],
        [wait.waiting, format.number(arrival?.waiting ?? 0)],
        [wait.keeping, format.hours(keptHours)],
        ...Array.map(
          offers,
          ({ cycle, price }) => [messages.vocabulary.cycle[cycle], format.money({ amount: price, currency })] as const,
        ),
      ]),
      Beside(
        h,
        [Wait(h, { props: { product } })],
        Part(
          h,
          { title: texts.specifications },
          Facts(h, [
            ...Array.map(
              traits,
              ({ name, value }) =>
                [
                  name.text,
                  value === null ? texts.included : h.span.attr("lang", foreign(words, value)).children(value.text),
                ] as const,
            ),
            ...Array.map(
              selectable(product),
              ({ name, values }) => [name.text, format.list(Array.map(values, (value) => value.name.text))] as const,
            ),
          ]),
        ),
      ),
    );
};
