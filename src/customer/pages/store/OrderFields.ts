/** What an order asks besides who it is from: what is to be known of each thing in it, how it is paid, and a note. */
import { Array, Option } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { QuestionField, QuestionFields } from "#components/CustomFields";
import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import { foreign } from "#components/Prose";
import { RadioBoxes } from "#components/RadioBoxes";
import type { Wording } from "#components/Words";
import type { Question } from "#domain/CustomFields";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import type { Contents, Item } from "../../Basket.ts";
import type { OrderWay, OrderWritten } from "./Ordering.ts";
import { OrderPart } from "./OrderPart.ts";
import { domainIn, type Priced, productIn, type QuotedProduct } from "./Priced.ts";
import { Promotion } from "./Promotion.ts";

/** The number that the order has with whoever buys, for its invoice. */
export const PurchaseOrder = <M, Whole extends object>(
  { messages: { document } }: Wording,
  fields: Fields<M, Whole>,
  order: Form.Cell<OrderWritten, Whole>,
) => fields.text(Form.at(order, "purchaseOrder"), { label: document.purchaseOrder });

/** What has to be known of a product before it is ordered, or nothing if there is nothing to ask. */
export const ItemPart = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { store: { checkout: own } }: CustomerTexts,
  fields: Fields<M, Whole>,
  order: Form.Cell<OrderWritten, Whole>,
  { id, name }: Pick<Item, "id" | "name">,
  { fields: asked, hasRoot }: Pick<QuotedProduct, "fields" | "hasRoot">,
) => {
  const parts = Array.flatMap(["products", "passwords"] as const, (kind) =>
    Option.toArray(Form.entryOf(Form.at(order, kind), id)),
  );
  const questions = Array.flatMap(parts, (part) =>
    Form.entriesOf<typeof Question.Encoded, Whole>(Form.at(part, "questions")),
  );
  const root = hasRoot
    ? Array.map(Option.toArray(Form.entryOf(Form.at(order, "passwords"), id)), (password) =>
        fields.secret(Form.at(password, "rootPassword"), {
          label: own.rootPassword,
          hint: own.rootPasswordHint,
          isStored: false,
        }),
      )
    : [];
  const inOrder = Array.flatMap(asked, (field) =>
    Array.map(
      Array.filter(questions, ({ value }) => value.key === field.key),
      (question) => QuestionField(h, words, fields, question, field),
    ),
  );
  const all = [...root, ...inOrder];
  return Array.isReadonlyArrayEmpty(all)
    ? null
    : OrderPart(h, { title: name.text, lang: foreign(words, name) }, ...all).key(id);
};

export const OrderFields = <
  M,
  Whole extends object,
  C extends View.Children<M>[number],
  P extends View.Children<M>[number],
>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  fields: Fields<M, Whole>,
  order: Form.Cell<OrderWritten, Whole>,
  {
    contents,
    domains,
    handedOn,
    priced,
    ways,
  }: {
    readonly contents: Contents;
    readonly priced: Priced;
    /** The part about the domains, if there are any. */
    readonly domains: C;
    readonly ways: ReadonlyArray<OrderWay>;
    /** To whom the order goes on, if it does. */
    readonly handedOn: P | null;
  },
) => {
  const { cart, checkout: own } = texts.store;
  const { common, registry } = words.messages;
  const way = Form.at(order, "way");
  return [
    ...Array.flatMap(contents.items, (item) =>
      Option.toArray(
        Option.map(productIn(priced, item.id), (product) => ItemPart(h, words, texts, fields, order, item, product)),
      ),
    ),
    domains,
    ...Array.flatMap(contents.domains, ({ name }) =>
      Option.match(Option.all([domainIn(priced, name), Form.entryOf(Form.at(order, "domains"), name)]), {
        onNone: () => [],
        onSome: ([{ fields: asked }, domain]) =>
          Array.isReadonlyArrayEmpty(asked)
            ? []
            : [
                OrderPart(
                  h,
                  { title: registry.asked.forDomain(words.format.host(name)) },
                  h.p.class("faint").children(registry.asked.hint),
                  ...QuestionFields(h, words, fields, Form.at(domain, "questions"), asked),
                ).key(name),
              ],
      }),
    ),
    OrderPart(
      h,
      { title: cart.code },
      h.div.class("unlabelled").children(Promotion(h, { props: { quote: priced.quote } })),
    ).key("promotion"),
    handedOn ??
      (way.value !== null &&
        OrderPart(
          h,
          { title: common.payMethods.method },
          fields.drawn(way, (within, tell) =>
            RadioBoxes(within, {
              label: common.payMethods.method,
              name: "way",
              options: ways,
              value: way.value ?? "",
              onPick: (picked) => tell(way.set(picked)),
            }),
          ),
        ).key("ways")),
    OrderPart(
      h,
      { title: own.notes },
      h.div.class("unlabelled").children(fields.area(Form.at(order, "notes"), { label: own.notes, rows: 2 })),
    ).key("notes"),
  ] as const;
};
