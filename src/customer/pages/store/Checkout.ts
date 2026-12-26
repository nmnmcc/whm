/**
 * The order itself on one page for everybody: who it is from, what is asked about what is in it, how it is paid, and beside
 * that what it comes to with the button that places it. Somebody new says who they are in place of signing in.
 */
import { Array, Effect, Match, Option, Result, Schema, String, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Button, LinkButton } from "#components/Button";
import { explain, Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Arriving, Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { RegistrantFields, registrantOf } from "#components/Registrant";
import { Facts } from "#components/Show";
import { Outcome, type Submission, Submit, Wrong } from "#components/Submission";
import { told } from "#components/Toasts";
import { undoable, undone } from "#components/Undo";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { Amount } from "#domain/Amount";
import { KeptDomain, languageFor } from "#domain/Cart";
import { Reason } from "#domain/Errors";
import type { Newcomer } from "#domain/Identities";
import { QuoteId } from "#domain/Ids";
import { Placed } from "#domain/Orders";
import { type Known, nameOf, ownRegistrant, Registrant } from "#domain/Registrant";
import type { CustomerVisit } from "#domain/Site";
import { HostName } from "#domain/Text";
import { GetBegun } from "#entrance/Begun";
import { PasswordStep } from "#entrance/PasswordStep";
import { Steps } from "#entrance/Steps";
import { refusalText } from "#localization/Refusals";

import { Agreement } from "../../Agreement.ts";
import { Basket, Change, changing, type Contents, countOf } from "../../Basket.ts";
import { cartHref } from "../../CartSheet.ts";
import { queries } from "../../Client.ts";
import { Elsewhere, GetNewcomer } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPayMethods, usableIn } from "../billing/Way.ts";
import { Begun, begunOf, goingOn, PassOn, TakeOver } from "./Begun.ts";
import { DomainPart, type ForWhom } from "./DomainPart.ts";
import { DomainForm, ExtraFields, TermFields } from "./Domains.ts";
import { Empty } from "./Empty.ts";
import { AccountParts, FirstOrderForm, PlaceFirstOrder, Said, Saying } from "./FirstOrder.ts";
import { forOwner, HandedOn, HandedOnPart, HandOnForm, titleOf, waysOn } from "./HandOn.ts";
import { type Line, linesIn, Removal } from "./Lines.ts";
import { Onward, PayOrder } from "./Onward.ts";
import { OrderFields, PurchaseOrder } from "./OrderFields.ts";
import { beginningOrder, Ordering, OrderInput, OrderWay, orderWays, placementOf, wayIn } from "./Ordering.ts";
import { OrderPart, OrderStages } from "./OrderPart.ts";
import { OrderSum } from "./OrderSum.ts";
import { PlaceOrder, wantedFrom } from "./PlaceOrder.ts";
import { asking, beginningWith, domainIn, inquiryOf, PriceBasket, type Priced, strangerOf } from "./Priced.ts";
import { ListExtensions, lookOf } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";
import { Replacement } from "./Replacement.ts";
import { Trial } from "./Trial.ts";

class GetBuyer extends UiHttpApi.QueryService<GetBuyer>()("customer/GetBuyer", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}

/** Whoever the domains are for is told to the server with the order, and not before. */
class NameRegistrant extends Command.Service<NameRegistrant>()("customer/NameRegistrant", {
  args: { registrant: Registrant },
  error: Failure,
}) {
  static readonly layer = this.toLayer(() => Effect.void);
}

const OrderForm = Form.about(
  "OrderForm",
  Schema.Struct({
    ...Ordering.fields,
    handedOn: Schema.NullOr(HandedOn),
  }),
  {
    input: Schema.Struct({ order: OrderInput }),
    command: PlaceOrder,
    args: ({ order }, { handedOn, ...ordering }) => ({ wanted: wantedFrom(placementOf(order, ordering), handedOn) }),
  },
);

const RegistrantForm = Form.make("RegistrantForm", {
  input: Registrant,
  command: NameRegistrant,
  args: (registrant) => ({ registrant }),
  isFleeting: true,
});

const RegistrantWritten = Schema.toEncoded(Registrant);
const readRegistrant = Schema.decodeOption(Registrant);
const filled = Form.filled(KeptDomain);

/** A domain that the registrar would not register when it was ordered, although nothing had been said of that. */
const Declined = Schema.Struct({ name: HostName, reason: Reason });

/** What an order needs that was refused, where the page has a place for that. It says there why. */
type Remedy =
  | { readonly _tag: "SignIn" | "Registrant" | "Price" }
  | { readonly _tag: "Domain"; readonly declined: typeof Declined.Type };

const readHost = Schema.decodeUnknownOption(HostName);
const remedyOf = (failure: Failure | null): Remedy | null => {
  if (failure === null || failure._tag !== "Refused") return null;
  const { detail, part = "", rule } = failure;
  if (rule === "users_email_taken") return { _tag: "SignIn" };
  if (rule === "registrant_required") return { _tag: "Registrant" };
  if (rule === "price_changed") return { _tag: "Price" };
  const name = String.startsWith("domains.")(part) ? Option.getOrNull(readHost(detail)) : null;
  return name === null ? null : { _tag: "Domain", declined: { name, reason: { rule } } };
};

const Message = UiSchema.TaggedEnum({
  Said: { said: Said },
  Removed: { removal: Removal },
  TookBack: {},
  Unreferred: {},
  Changed: { domains: Schema.Array(KeptDomain) },
  Replaced: { domain: KeptDomain, by: HostName },
  Picked: { who: Schema.Literals(["usual", "other", "another"]) },
  Named: { registrant: RegistrantWritten },
  HandedOn: { handedOn: HandedOn },
  KeptBack: {},
  Ordered: { placed: Placed, way: Schema.NullOr(OrderWay) },
  Quoted: { id: QuoteId },
  Led: { placed: Placed, onward: Onward },
  Turned: { isByCode: Schema.Boolean },
  SignedIn: {},
  PassedOn: {},
  TakenOver: { begun: Schema.NullOr(Begun) },
});

const Here = Router.navigable(CustomerRoute);

/** The page without anything in front of it. */
const here = CustomerRoute.Checkout.href();
const signingIn = CustomerRoute.Checkout.href({ search: { form: "signIn" } });
const back = Here.Checkout.push({}).pipe(Command.asNoop);

/** What was taken out of the order, and can be put back from where that is told. */
const removal = "removal";

/**
 * Shows what came of the order in the place of the checkout, so that whoever comes back from a processor without having
 * paid finds it there. Somebody new is a customer from now on, which only a page learns that is loaded anew.
 */
const arriving = ({ session }: CustomerVisit, { id, invoice }: Placed, onward: Onward) => {
  const payment = onward._tag === "Order" ? (onward.payment ?? undefined) : undefined;
  const order = { params: { id }, search: { payment } };
  const [shown, address] =
    onward._tag === "Transfer"
      ? ([
          Here.BankTransfer.replace({ params: { id: invoice.id, gateway: onward.gateway } }),
          CustomerRoute.BankTransfer.href({ params: { id: invoice.id, gateway: onward.gateway } }),
        ] as const)
      : ([Here.Order.replace(order), CustomerRoute.Order.href(order)] as const);
  const away = onward._tag === "Processor" ? onward.url : session === null ? address : null;
  return [Command.asNoop(shown), ...(away === null ? [] : [Leave.make({ to: away }).pipe(Command.asNoop)])] as const;
};

/** The same page for whoever they are from now on. The way back does not lead to the sign-in in front of it. */
const again = [Here.Checkout.replace({}).pipe(Command.asNoop), Leave.make({ to: here }).pipe(Command.asNoop)] as const;

/** What is priced: all but the domain that was declined, unless there is nothing else. */
const orderable = (contents: Contents, declined: typeof Declined.Type | null): Contents => {
  const rest = { ...contents, domains: Array.filter(contents.domains, ({ name }) => name !== declined?.name) };
  return countOf(rest) === 0 ? contents : rest;
};

export const Checkout = Html.component({
  name: "Checkout",
  props: Schema.Struct({ route: CustomerRoute.subset(["Checkout"]) }),
  model: Schema.Struct({
    /** What was said in the form, once something of it was changed. */
    said: Schema.NullOr(Said),
    declined: Schema.NullOr(Declined),
    /** What they had seen that it costs, when that was not true any more. */
    before: Schema.NullOr(Amount),
    /** For whom the domains are, if that is somebody else. */
    registrant: Schema.NullOr(RegistrantWritten),
    /** Who is to pay or to decide, if that is somebody else. */
    handedOn: Schema.NullOr(HandedOn),
    removed: Schema.NullOr(Removal),
    /** What was filled in before they signed in here. */
    begun: Schema.NullOr(Begun),
    /** Whether they sign in with a code from a mail. */
    isByCode: Schema.Boolean,
    /** Nothing is left to fill in, and the page is still there for a moment. */
    isLeft: Schema.Boolean,
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  // Its forms hold passwords and are not kept, so what is known of them is not either.
  restore: false,
  queries: {
    /** What the form is made of. It depends on nothing that is typed there, so that no answer takes the form away. */
    priced: {
      query: PriceBasket,
      args: ({ model: { declined }, reads: { basket, visit } }) =>
        inquiryOf(visit, orderable(basket.contents, declined)),
    },
    /** What it costs for somebody new where they say that they are. */
    price: {
      query: PriceBasket,
      args: ({ model: { declined, said }, reads: { basket, visit } }) =>
        said === null || visit.session !== null
          ? undefined
          : inquiryOf(visit, orderable(basket.contents, declined), said.stranger),
      debounce: "300 millis",
    },
    methods: {
      query: ListPayMethods,
      args: ({ reads: { visit } }) => (visit.session !== null && mayAccess(visit.session, "billing") ? {} : undefined),
    },
    /** Domains are registered for someone, who is most likely the customer. */
    buyer: {
      query: GetBuyer,
      args: ({ reads: { basket, visit } }) =>
        visit.session !== null &&
        mayAccess(visit.session, "profile") &&
        Array.isReadonlyArrayNonEmpty(basket.contents.domains)
          ? {}
          : undefined,
    },
    begun: {
      query: GetBegun,
      args: ({ props, reads: { visit } }) =>
        visit.session === null && (props.route.search.form === "signIn" || visit.site.registration === "closed")
          ? { params: { realm: "customer" } as const }
          : undefined,
    },
    newcomer: { query: GetNewcomer, args: ({ props }) => (props.route.search.with === "elsewhere" ? {} : undefined) },
  },
})
  .make({
    init: ($) =>
      $.set({
        said: null,
        declined: null,
        before: null,
        registrant: null,
        handedOn: null,
        removed: null,
        begun: null,
        isByCode: false,
        isLeft: false,
      }).run(TakeOver.make({}).pipe(Command.map((begun) => Message.TakenOver({ begun })))),
    subscriptions: ({ model: { removed } }) => [removed !== null && undone(removal, () => Message.TookBack())],
    update: {
      Said: ($, { said }) => {
        const next = { ...$.model, said };
        const to = (form: "signIn" | "registrant") =>
          $.set(next).run(Here.Checkout.push({ search: { form } }).pipe(Command.asNoop));
        const remedy = remedyOf(said.failure);
        return remedy === null
          ? next
          : Match.valueTags(remedy, {
              SignIn: () => to("signIn"),
              Registrant: () => to("registrant"),
              Price: () => ({ ...next, before: said.total }),
              Domain: ({ declined }) => ({ ...next, declined }),
            });
      },
      Removed: ($, { removal: taken }) =>
        $.set({ ...$.model, removed: taken })
          .send(Basket, changing(taken.out))
          .send(ToastProvider, undoable($.reads.words, removal, $.reads.texts.store.cart.removed(taken.name))),
      TookBack: ($) => {
        const { removed } = $.model;
        const next = $.set({ ...$.model, removed: null });
        return removed === null ? next : next.send(Basket, changing(removed.back));
      },
      Unreferred: ($) => $.send(Basket, changing(Change.Referred({ referral: null }))),
      Changed: ($, { domains }) => $.send(Basket, changing(Change.Put({ items: [], domains }))).run(back),
      Replaced: ($, { by, domain }) =>
        $.send(
          Basket,
          changing(
            Change.Replaced({
              name: domain.name,
              by: { ...domain, name: by, language: languageFor(domain.kind, by, domain.language) },
            }),
          ),
        ),
      Picked: ($, { who }) =>
        who === "another"
          ? $.run(Here.Checkout.push({ search: { form: "registrant" } }).pipe(Command.asNoop))
          : who === "usual"
            ? { ...$.model, registrant: null }
            : $.model,
      Named: ($, { registrant }) => $.set({ ...$.model, registrant }).run(back),
      HandedOn: ($, { handedOn }) => $.set({ ...$.model, handedOn }).run(back),
      KeptBack: ($) => ({ ...$.model, handedOn: null }),
      Ordered: ($, { placed, way }) => {
        const { visit } = $.reads;
        const { session } = visit;
        const next = $.set({ ...$.model, isLeft: true }).send(Basket, changing(Change.Ordered()));
        const isOpen =
          way !== null && placed.invoice.status === "unpaid" && (session === null || mayAccess(session, "billing"));
        return isOpen
          ? next.run(PayOrder.make({ placed, way }).pipe(Command.map((onward) => Message.Led({ placed, onward }))))
          : next.run(...arriving(visit, placed, Onward.cases.Order.make({ payment: null })));
      },
      Quoted: ($, { id }) => {
        const { texts, visit } = $.reads;
        const mayRead = visit.session !== null && mayAccess(visit.session, "quotes");
        return $.set({ ...$.model, isLeft: true })
          .send(Basket, changing(Change.Ordered()))
          .send(ToastProvider, told(texts.store.checkout.quoteSent))
          .run((mayRead ? Here.Quote.replace({ params: { id } }) : Here.Home.replace({})).pipe(Command.asNoop));
      },
      Led: ($, { onward, placed }) => $.run(...arriving($.reads.visit, placed, onward)),
      Turned: ($, { isByCode }) => ({ ...$.model, isByCode }),
      // Who they are is known now, and the page goes on with whatever else was filled in.
      SignedIn: ($) => {
        const { said } = $.model;
        const next = $.set({ ...$.model, isLeft: true });
        return said === null
          ? next.run(...again)
          : next.run(PassOn.make({ begun: said.begun }).pipe(Command.map(() => Message.PassedOn())));
      },
      PassedOn: ($) => $.run(...again),
      TakenOver: ($, { begun }) => ({ ...$.model, begun, registrant: begun?.registrant ?? $.model.registrant }),
    },
    view: (h, { before, begun, declined, handedOn, isByCode, isLeft, registrant, said }) => {
      const { basket, texts, visit, words } = h.reads;
      const { profile } = texts.account;
      const { store, titles } = texts;
      const { cart, checkout: own, domain: domainTexts } = store;
      const { format, messages } = words;
      const { common, entrance } = messages;
      const { person, reading, session, site } = visit;
      const { contents, isRead } = basket;
      const { domain: chosenDomain, form: front, with: by } = h.props.route.search;
      const look = lookOf(reading);
      const isStrange = said !== null && session === null;
      // The first price stands until there is an answer for whoever fills in the form, also one that none can be told.
      const quoted = isStrange && !AsyncResult.isInitial(h.queries.price) ? h.queries.price : h.queries.priced;
      const isWaiting = h.queries.priced.waiting || (isStrange && h.queries.price.waiting);
      const known = AsyncResult.value(quoted);
      const quote = Option.getOrNull(Option.map(known, Struct.get("quote")));
      const money = (amount: Amount) => (quote === null ? "" : format.money({ amount, currency: quote.currency }));

      const lines: ReadonlyArray<Line> = Array.map(linesIn(words, store, contents, Option.getOrNull(known)), (line) =>
        declined !== null && line.key === declined.name
          ? { ...line, amount: null, refusal: refusalText(declined.reason, messages) }
          : line,
      );
      const refused = Array.filter(lines, ({ refusal }) => refusal !== null);

      const stopped = said?.failure ?? null;
      const remedy = remedyOf(stopped);
      /** Why somebody was led to the place where an order gets what it needs. */
      const asksFor = (what: Remedy["_tag"]) =>
        stopped !== null && remedy?._tag === what && Wrong(h, explain(stopped, words));
      const isRefused = Array.isReadonlyArrayNonEmpty(refused);

      const who = registrant === null ? Option.none() : readRegistrant(registrant);

      /** What it comes to, beside everything that is asked. */
      const card = <C extends View.Children<typeof Message.Type>>(submission: Submission, label: string, ...above: C) =>
        OrderSum(
          h,
          words,
          store,
          {
            lines,
            onRemove: (taken) => Message.Removed({ removal: taken }),
            quote,
            isWaiting,
            referral:
              contents.referral === null ? null : { code: contents.referral.code, removed: Message.Unreferred() },
            toEdit: cartHref,
          },
          Option.match(AsyncResult.error(quoted), {
            onNone: () => null,
            onSome: (failure) => Wrong(h, explain(failure, words)),
          }),
          ...above,
          remedy === null && Outcome(h, words, submission),
          Submit(h, label, submission, "main", isRefused || isWaiting || quote === null),
          Array.isReadonlyArrayNonEmpty(ways) &&
            goesTo === null &&
            LinkButton(h, {
              label: titleOf(texts, ways),
              href: CustomerRoute.Checkout.href({ search: { form: "handOn" } }),
            }),
        );
      const mayOrder = session === null || mayAccess(session, "orders");
      const ways = quote === null ? [] : waysOn(visit, quote.total);
      /** Whoever may not order has the owner of the account decide. */
      const goesTo = mayOrder
        ? handedOn !== null && Array.contains(ways, handedOn._tag)
          ? handedOn
          : null
        : (handedOn ?? forOwner(words));
      const isForQuote = goesTo?._tag === "Quote";
      const payLabel = isForQuote
        ? own.sendQuote
        : quote === null || quote.total === 0
          ? own.orderFree
          : goesTo === null
            ? own.pay(money(quote.total))
            : own.sendLink;

      /** What keeps the order from being placed, with what can take its place. */
      const changes =
        isRefused &&
        h.div
          .key("changes")
          .class("stack")
          .children(
            ...Array.map(refused, ({ key, name, refusal, removal: taken }) =>
              OrderPart(
                h,
                { title: Array.some(contents.domains, (one) => one.name === key) ? domainTexts.title : name },
                Option.match(
                  Array.findFirst(contents.domains, (one) => one.name === key),
                  {
                    onNone: () =>
                      h.div
                        .class("order-wrong stack")
                        .children(
                          h.p(refusal),
                          taken !== null &&
                            h.div(
                              Button(h, { label: common.takeOut, onPress: Message.Removed({ removal: taken }) }).attr(
                                "aria-label",
                                cart.remove(taken.name),
                              ),
                            ),
                        ),
                    onSome: (domain) =>
                      Replacement(h, {
                        key: domain.name,
                        props: { name: domain.name, reason: refusal ?? "" },
                        onEmit: {
                          Chosen: ({ name: chosen }) => Message.Replaced({ domain, by: chosen }),
                          Removed: () =>
                            Message.Removed({
                              removal: taken ?? {
                                name: domain.name,
                                out: Change.DomainRemoved({ name: domain.name }),
                                back: Change.Put({ items: [], domains: [domain] }),
                              },
                            }),
                        },
                      }),
                  },
                ),
              ).key(key),
            ),
          );
      const notice = isRefused
        ? Wrong(h, own.stopped(format.count(refused.length)))
        : before !== null && quote !== null && before !== quote.total
          ? Wrong(h, own.repriced(money(before), money(quote.total)))
          : null;

      /** What the parts of every form need that depend on who fills it in. */
      const domainPart = (forWhom: Pick<ForWhom, "usual">) =>
        Array.isReadonlyArrayNonEmpty(contents.domains) &&
        DomainPart(h, words, store, look, {
          domains: contents.domains,
          forWhom: { ...forWhom, other: Option.getOrNull(Option.map(who, nameOf)) },
          hrefOf: (name) => CustomerRoute.Checkout.href({ search: { domain: name } }),
          isPremium: (name) =>
            Option.exists(
              Option.flatMap(known, (all) => domainIn(all, name)),
              ({ premium }) => premium,
            ),
          onPick: (picked) => Message.Picked({ who: picked }),
          onYears: (domain, years) => Message.Changed({ domains: [{ ...domain, years }] }),
        });

      const subjectOf = (
        { cart: priced, ids, quote: { promotion, total } }: Priced,
        paidBy: ReadonlyArray<OrderWay>,
      ) => ({
        ids,
        // A code that does not count for this order is no reason not to place it.
        cart: promotion === null || promotion.refusal === null ? priced : { ...priced, promotion: null },
        total,
        referrer: contents.referral?.code ?? null,
        registrant: Option.getOrNull(who),
        ways: paidBy,
      });
      const taxId = quote?.taxId ?? null;

      /** What the form of an order is made of, once it is there. */
      const ordering = <C extends View.Content<typeof Message.Type, any>>(
        view: (parts: { readonly priced: Priced; readonly paidBy: ReadonlyArray<OrderWay> }) => C,
      ) =>
        Loaded(h, words, h.queries.priced, (first) => {
          const priced = Option.getOrElse(known, () => first);
          return view({ priced, paidBy: orderWays(words, usableIn(h.queries.methods), priced.quote.ways) });
        });

      const ofCustomer = (reader: CustomerSession, buyer: Known) => {
        const mayKnow = mayAccess(reader, "profile");
        const usual = mayKnow ? Option.getOrNull(Option.map(ownRegistrant(buyer), nameOf)) : own.registrant.kept;
        return ordering(({ paidBy, priced }) =>
          OrderForm(h, {
            props: {
              success: null,
              subject: { ...subjectOf(priced, paidBy), handedOn: goesTo },
              initial: {
                order: goingOn(beginningOrder(priced, paidBy, { gateway: reader.gateway, isForQuote, site }), begun),
              },
            },
            onEmit: {
              Sent: ({ result, values }) =>
                Match.valueTags(result, {
                  Ordered: ({ placed }) =>
                    Message.Ordered({ placed, way: goesTo === null ? wayIn(paidBy, values.order.way) : null }),
                  Quoted: ({ id }) => Message.Quoted({ id }),
                }),
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const order = fields.cell("order");
              const { submission } = form;
              return fields.beside(
                h.div.class("stack").children(
                  changes,
                  OrderPart(
                    h,
                    {
                      title: own.details,
                      link: mayKnow ? { label: common.edit, href: CustomerRoute.Account.href() } : null,
                    },
                    Facts(h, [
                      [titles.Account, reader.name],
                      [entrance.signIn.email, reader.email],
                      [profile.taxId, taxId === null ? null : profile.taxIdState[taxId.state]],
                    ]),
                  ),
                  // Whoever accepts a quote says there what number it has with them, and what they accept.
                  !isForQuote &&
                    OrderPart(
                      h,
                      { title: own.invoice },
                      h.div.class("order-fields").children(PurchaseOrder(words, fields, order)),
                    ),
                  ...OrderFields(h, words, texts, fields, order, {
                    contents,
                    priced,
                    handedOn:
                      goesTo === null
                        ? null
                        : HandedOnPart(h, words, texts, goesTo, mayOrder ? Message.KeptBack() : null),
                    domains: domainPart({ usual }),
                    ways: paidBy,
                  }),
                ),
                Saying(h, {
                  props: {
                    said: {
                      stranger: null,
                      isCompany: false,
                      email: "",
                      begun: begunOf(order.value, form.known.order, registrant),
                      failure: submission._tag === "Failed" ? submission.failure : null,
                      total: priced.quote.total,
                    },
                  },
                  onEmit: { Said: Message.Said },
                  view: () =>
                    card(
                      submission,
                      payLabel,
                      !isForQuote && Agreement(texts, fields, Form.at(order, "isAgreed"), site),
                    ),
                }),
              );
            },
          }),
        );
      };

      const ofStranger = (newcomer: Newcomer | null) =>
        ordering(({ paidBy, priced }) => {
          const isCompany = said !== null && said.isCompany;
          const asked = asking(visit, contents, { registrant, isCompany });
          const name = newcomer?.name ?? "";
          return FirstOrderForm(h, {
            props: {
              success: null,
              subject: { ...subjectOf(priced, paidBy), isFromElsewhere: newcomer !== null },
              initial: {
                // The prices that they have seen are those that they pay.
                account: {
                  ...beginningWith(asked, name, { isCompany, country: said?.stranger?.country ?? null }, taxId),
                  currency: priced.quote.currency.code,
                },
                email: newcomer?.email ?? "",
                order: beginningOrder(priced, paidBy, { site }),
              },
            },
            onEmit: {
              Sent: ({ result, values }) => Message.Ordered({ placed: result, way: wayIn(paidBy, values.order.way) }),
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { submission } = form;
              const account = fields.cell("account");
              const email = fields.cell("email");
              const order = fields.cell("order");
              return fields.beside(
                h.div.class("stack").children(
                  changes,
                  ...AccountParts(h, words, texts, asked, fields, account, {
                    email,
                    known: taxId?.state ?? null,
                    newcomer,
                    order,
                  }),
                  ...OrderFields(h, words, texts, fields, order, {
                    contents,
                    priced,
                    handedOn: null,
                    domains: domainPart({ usual: String.trim(account.value.name) || own.registrant.above }),
                    ways: paidBy,
                  }),
                ),
                Saying(h, {
                  props: {
                    said: {
                      stranger: strangerOf(account.value),
                      isCompany: account.value.company !== null,
                      email: email.value,
                      begun: begunOf(order.value, form.known.order, registrant),
                      failure: submission._tag === "Failed" ? submission.failure : null,
                      total: priced.quote.total,
                    },
                  },
                  onEmit: { Said: Message.Said },
                  view: () => card(submission, payLabel, Agreement(texts, fields, Form.at(order, "isAgreed"), site)),
                }),
              );
            },
          });
        });

      /** What stands there as long as nobody can order: what is to be done first, and beside it what is waiting. */
      const waiting = <C extends View.Children<typeof Message.Type>>(...parts: C) =>
        h.div.class("form-beside").children(
          h.div
            .class("stack")
            .children(
              ...parts,
              OrderPart(h, { title: common.payMethods.method }, h.p.class("faint").children(own.notSignedIn)),
            ),
          OrderSum(
            h,
            words,
            store,
            {
              lines,
              onRemove: (taken) => Message.Removed({ removal: taken }),
              quote,
              isWaiting,
              toEdit: cartHref,
            },
            Button(h, { label: payLabel, isOff: true }),
          ),
        );

      const signIn = (isOnlyWay: boolean) =>
        waiting(
          OrderPart(
            h,
            { title: titles.SignIn, link: isOnlyWay ? null : { label: own.withoutAccount, href: here } },
            Loaded(h, words, h.queries.begun, (now) =>
              isByCode || now._tag === "SecondStep"
                ? h.div.class("stack").children(
                    Steps(h, now, {
                      purpose: "sign_in",
                      email: said?.email ?? "",
                      back: here,
                      lost: CustomerRoute.Recover.href({ search: { next: here } }),
                      company: site.companyName,
                      entered: Message.SignedIn(),
                    }),
                    isByCode &&
                      h.div(
                        Button(h, {
                          label: entrance.signIn.withPassword,
                          look: "text",
                          onPress: Message.Turned({ isByCode: false }),
                        }),
                      ),
                  )
                : h.div.class("stack").children(
                    asksFor("SignIn"),
                    PasswordStep(h, {
                      props: { realm: "customer", back: null, email: said?.email ?? "" },
                      onEmit: {
                        Entered: () => Message.SignedIn(),
                        CodeWanted: () => Message.Turned({ isByCode: true }),
                      },
                    }),
                    Array.isReadonlyArrayNonEmpty(site.signInWith) && Elsewhere(h, { props: { next: here } }),
                    h.p(
                      h.a
                        .attr("href", CustomerRoute.SignInCode.href({ search: { next: here, for: "password" } }))
                        .children(entrance.signIn.reset),
                    ),
                  ),
            ),
          ),
        );

      const strangers = () => {
        if (site.registration === "closed") return signIn(true);
        if (by === "elsewhere") {
          return Option.match(AsyncResult.error(h.queries.newcomer), {
            onNone: () => Loaded(h, words, h.queries.newcomer, (newcomer) => ofStranger(newcomer)),
            // It took them too long. They can go there again, or do without.
            onSome: (failure) => h.div.class("stack").children(Wrong(h, explain(failure, words)), ofStranger(null)),
          });
        }
        // Where an address has to be confirmed first, the account comes before the order.
        return site.verifyEmail
          ? waiting(
              OrderPart(
                h,
                { title: own.details, link: { label: common.signIn, href: signingIn } },
                h.p(own.confirmedOnly),
                h.div(
                  LinkButton(h, {
                    label: titles.Register,
                    look: "main",
                    href: CustomerRoute.Register.href({ search: { next: here } }),
                  }),
                ),
              ),
            )
          : ofStranger(null);
      };

      const isSigningIn = front === "signIn" && session === null && site.registration !== "closed";
      const order = () => {
        if (session === null) {
          return person === null
            ? h.div.children(
                // What was filled in stays there, and is seen again by whoever goes back.
                h.div
                  .key("form")
                  .attr("hidden", isSigningIn ? "" : undefined)
                  .children(strangers()),
                isSigningIn && h.div.key("signIn").children(signIn(false)),
              )
            : waiting(
                OrderPart(
                  h,
                  { title: own.details },
                  h.p(own.noAccount),
                  h.div(
                    LinkButton(h, {
                      label: titles.Accounts,
                      look: "main",
                      href: CustomerRoute.Accounts.href({ search: { next: here } }),
                    }),
                  ),
                ),
              );
        }
        return Array.isReadonlyArrayNonEmpty(contents.domains) && mayAccess(session, "profile")
          ? Loaded(h, words, h.queries.buyer, (buyer) => ofCustomer(session, buyer))
          : ofCustomer(session, session);
      };

      const isEmpty = isRead && !isLeft && countOf(contents) === 0;
      const content = () => {
        if (isLeft || !isRead) return Arriving(h, words);
        if (isEmpty) return Empty(h, store);
        return Result.match(cartOf(contents), {
          onFailure: (problem) =>
            h.div
              .class("stack")
              .children(
                Wrong(h, Match.valueTags(problem, common.problem(format))),
                h.div(LinkButton(h, { label: own.toCart, href: cartHref })),
              ),
          onSuccess: order,
        });
      };

      const registrantForm = () => {
        const buyer = Option.getOrNull(AsyncResult.value(h.queries.buyer));
        const proposed = registrantOf(
          buyer ?? { name: session?.name ?? "", email: session?.email ?? said?.email ?? "" },
          reading.region,
        );
        return RegistrantForm(h, {
          props: { success: null, subject: null, initial: registrant ?? proposed },
          onEmit: { Sent: ({ values }) => Message.Named({ registrant: values }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              asksFor("Registrant"),
              h.div.class("order-fields").children(RegistrantFields(h, words, fields, form.whole)),
              fields.finish(common.save, here),
            );
          },
        });
      };

      const isHandingOn = front === "handOn" && (Array.isReadonlyArrayNonEmpty(ways) || !mayOrder);
      const handOnForm = () =>
        HandOnForm(h, {
          props: {
            handedOn: goesTo,
            ways,
            total: quote === null ? "" : money(quote.total),
            back: here,
          },
          onEmit: { Chosen: (chosen) => Message.HandedOn(chosen) },
        });

      const domainForm = (domain: KeptDomain) =>
        DomainForm(h, {
          key: domain.name,
          props: { subject: look, initial: filled(domain) },
          onEmit: {
            // The time is chosen beside it, perhaps while the form was open.
            Sent: ({ result }) =>
              Message.Changed({ domains: Array.map(result.domains, (one) => ({ ...one, years: domain.years })) }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              TermFields(h, words, store, fields, look, {
                kind: domain.kind,
                name: domain.name,
                years: null,
                authCode: fields.cell("authCode"),
                language: fields.cell("language"),
              }),
              ExtraFields(h, words, store, fields, look, { name: domain.name, extras: fields.cell("extras") }),
              fields.lines(fields.cell("nameservers"), {
                label: domainTexts.nameservers,
                hint: domainTexts.nameserversHint,
              }),
              fields.finish(common.save, here),
            );
          },
        });

      const opened = Array.findFirst(contents.domains, ({ name }) => name === chosenDomain);
      return Page(h, {
        props: { title: titles.Checkout, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            h.div.class("stack").children(page.title(h.h1), !isEmpty && OrderStages(h, store, "checkout")),
            !isEmpty && !isLeft && notice,
            content(),
            Front(h, {
              props: {
                title: isHandingOn ? titleOf(texts, ways) : front === "registrant" ? own.registrant.title : null,
                name: "form",
              },
              slots: { form: isHandingOn ? handOnForm() : front === "registrant" ? registrantForm() : null },
            }),
            Front(h, {
              props: {
                title: Option.getOrNull(Option.map(opened, ({ name }) => format.host(name))),
                name: "domain",
              },
              slots: { form: Option.getOrNull(Option.map(opened, domainForm)) },
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      PriceBasket.layer,
      ListExtensions.layer,
      Trial.layer,
      GetBuyer.layer,
      ListPayMethods.layer,
      GetNewcomer.layer,
      GetBegun.layer,
      PlaceOrder.layer,
      PlaceFirstOrder.layer,
      NameRegistrant.layer,
      PayOrder.layer,
      PassOn.layer,
      TakeOver.layer,
    ]),
  );
