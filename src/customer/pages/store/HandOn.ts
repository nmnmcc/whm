/**
 * An order that goes on to somebody else: who pays it with a link, or who decides about it first with a quote. That is
 * said in a form in front of the checkout, and stands there then.
 */
import { Array, Effect, Schema, Struct } from "effect";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Segments } from "#components/Control";
import { Effects } from "#components/Effects";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Facts } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type { Amount } from "#domain/Amount";
import { addDays } from "#domain/CalendarDate";
import { OrderToQuote } from "#domain/Orders";
import { OtherPayer, usualDays } from "#domain/PaymentLinks";
import type { CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { linkTerms, NoteField, TermsFields, usualTerms } from "../billing/LinkFields.ts";
import { OrderPart } from "./OrderPart.ts";

const { days, language, note, recipient } = OrderToQuote.fields;

const { Link, Quote } = Schema.TaggedUnion({
  /** It is ordered at once, and they pay it. */
  Link: OtherPayer.fields,
  /** Nothing is ordered until they accept it. Without anybody that is the owner of the account. */
  Quote: { recipient, note, days, language },
}).cases;
export const HandedOn = Schema.toType(Schema.Union([Link, Quote]));
export type HandedOn = typeof HandedOn.Type;

const Way = Schema.Literals(["Link", "Quote"]);
type Way = typeof Way.Type;

/**
 * How whoever looks can hand an order on, first what is usual. A mail to somebody else is written only for an account
 * whose own address is confirmed. Whoever pays reads what is billed.
 */
export const waysOn = (visit: CustomerVisit, total: Amount): ReadonlyArray<Way> => {
  const { session } = visit;
  if (session === null || hasUnconfirmedAddress(visit)) return [];
  const may = (...needs: ReadonlyArray<Parameters<typeof mayAccess>[1]>) =>
    Array.every(needs, (need) => mayAccess(session, need));
  return [
    ...(total > 0 && may("orders", "billing") ? (["Link"] as const) : []),
    ...(may("orders", "quotes") ? (["Quote"] as const) : []),
  ];
};

/** What becomes of an order of somebody who may not order. */
export const forOwner = (words: Wording): HandedOn =>
  Quote.make({ recipient: null, note: "", days: usualDays, language: words.language });

const nameOfWay = ({ billing, titles }: CustomerTexts, way: Way): string =>
  way === "Link" ? billing.share.title : titles.Quote;

export const titleOf = (texts: CustomerTexts, ways: ReadonlyArray<Way>): string =>
  Array.match(ways, {
    onEmpty: () => texts.titles.Quote,
    onNonEmpty: ([first, ...others]) =>
      Array.isReadonlyArrayEmpty(others) ? nameOfWay(texts, first) : texts.store.checkout.handOn,
  });

/** The server is told of them with the order, and not before. */
class ChooseWay extends Command.Service<ChooseWay>()("customer/ChooseWay", {
  args: { handedOn: HandedOn },
  success: HandedOn,
  error: Failure,
}) {
  static readonly layer = this.toLayer(({ handedOn }) => Effect.succeed(handedOn));
}

const Body = Form.make("HandOnForm", {
  input: Schema.Struct({
    way: Way,
    /** Who decides is nobody in particular where only the owner can. */
    recipient,
    ...linkTerms,
  }),
  command: ChooseWay,
  args: ({ isEnclosed, recipient: named, way, ...terms }) => ({
    handedOn:
      way === "Quote" || named === null
        ? Quote.make({ ...terms, recipient: named })
        : Link.make({ ...terms, isEnclosed, recipient: named }),
  }),
  isFleeting: true,
});

export const HandOnForm = Html.component({
  name: "HandOnForm",
  props: Schema.Struct({
    /** What was chosen before. */
    handedOn: Schema.NullOr(HandedOn),
    /** There are none for whoever can only have the owner decide. */
    ways: Schema.Array(Way),
    /** What there is to pay. */
    total: Schema.String,
    /** The page that this is in front of. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ Chosen: { handedOn: HandedOn } }),
  events: UiSchema.TaggedEnum({ Chosen: { handedOn: HandedOn } }),
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Chosen: ($, { handedOn }) => $.emit({ _tag: "Chosen", handedOn }) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { back, handedOn, total, ways } = h.props;
      const { share } = texts.billing;
      const isForOwner = Array.isReadonlyArrayEmpty(ways);
      const usual = { way: ways[0] ?? "Quote", recipient: isForOwner ? null : "", ...usualTerms(words) } as const;
      return Body(h, {
        props: {
          success: null,
          subject: null,
          initial:
            handedOn === null
              ? usual
              : {
                  ...usual,
                  ...Struct.omit(handedOn, ["_tag"]),
                  way: handedOn._tag,
                  days: `${handedOn.days}`,
                },
        },
        onEmit: { Sent: ({ result }) => ({ _tag: "Chosen" as const, handedOn: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const way = fields.cell("way");
          const named = fields.cell("recipient");
          return fields.form(
            ways.length > 1 &&
              fields.drawn(way, (within, tell) =>
                Segments(within, {
                  label: texts.store.checkout.handOn,
                  name: "way",
                  options: Array.map(ways, (value) => ({ value, label: nameOfWay(texts, value) })),
                  value: way.value,
                  onPick: (picked) => tell(way.set(picked)),
                }),
              ),
            isForOwner
              ? Facts(h, [[share.recipient, words.messages.rights.owner]])
              : fields.text(
                  { ...named, value: named.value ?? "" },
                  { label: share.recipient, type: "email", isDemanded: true },
                ),
            NoteField(words, texts, fields, fields.cell("note")),
            TermsFields(h, words, texts, fields, { days: fields.cell("days"), language: fields.cell("language") }),
            way.value === "Link" && fields.checkbox(fields.cell("isEnclosed"), { label: share.enclose }),
            Effects(h, words, [
              { icon: "mail", name: share.mail, end: named.value ?? words.messages.rights.owner },
              // Nothing is due before somebody accepts a quote.
              {
                icon: "invoice",
                name: way.value === "Link" ? texts.store.bill.due : words.messages.document.total,
                end: total,
              },
            ]),
            fields.finish(words.messages.common.save, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(ChooseWay.layer));

/** Takes the place of the ways to pay as long as the order goes on to somebody else. */
export const HandedOnPart = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  { _tag, days: lasting, recipient: named }: HandedOn,
  /** There is nothing to take back for whoever may not order. */
  onRemove: NoInfer<M> | null,
) => {
  const { format, today } = words;
  const { common, rights } = words.messages;
  const { share } = texts.billing;
  return OrderPart(
    h,
    {
      title: nameOfWay(texts, _tag),
      link: { label: common.edit, href: CustomerRoute.Checkout.href({ search: { form: "handOn" } }) },
    },
    h.div.class("stack").children(
      Facts(h, [
        [share.recipient, named ?? rights.owner],
        [share.lasting, share.until(format.day(addDays(today, lasting)))],
      ]),
      onRemove !== null && h.div(Button(h, { label: common.takeOut, onPress: onRemove })),
    ),
  ).key("handedOn");
};
