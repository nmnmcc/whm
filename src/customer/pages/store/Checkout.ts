/**
 * The order itself: who places it, what is asked about what is in it, how it is paid, and the button that places it. It is
 * one page for everybody. Somebody new says who they are in place of signing in.
 */
import { Array, Match, Option, Redacted, Result, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { WrittenAddress } from "#components/Address";
import { Button, LinkButton } from "#components/Button";
import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { registrantOf } from "#components/Registrant";
import { Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import type { Cart } from "#domain/Cart";
import type { Newcomer } from "#domain/Identities";
import { Placed, Placement } from "#domain/Orders";
import type { WayToPay } from "#domain/Payments";
import { type Known, nameOf, ownRegistrant } from "#domain/Registrant";
import type { CustomerVisit } from "#domain/Site";
import type { CartQuote } from "#domain/Store";
import { GetBegun } from "#entrance/Begun";
import { PasswordStep } from "#entrance/PasswordStep";
import { Steps } from "#entrance/Steps";

import { Basket, Change, changing, countOf } from "../../Basket.ts";
import { commands, queries } from "../../Client.ts";
import { Elsewhere } from "../../Elsewhere.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CheckOut } from "../billing/CheckOut.ts";
import { beginningOf, type OpeningWritten } from "../entrance/Opening.ts";
import { Begun, begunOf, goingOn, PassOn, TakeOver } from "./Begun.ts";
import { Empty } from "./Empty.ts";
import {
  AccountSection,
  asking,
  FirstOrderForm,
  inquiryOf,
  NewcomerOrderForm,
  PlaceFirstOrder,
  PlaceNewcomerOrder,
  Said,
  Saying,
  strangerOf,
} from "./FirstOrder.ts";
import {
  beginningOrder,
  Bill,
  OrderFields,
  OrderInput,
  Ordering,
  type OrderWritten,
  placementOf,
} from "./OrderFields.ts";
import { QuoteCart } from "./Queries.ts";
import { cartOf } from "./Quoted.ts";

class GetBuyer extends UiHttpApi.QueryService<GetBuyer>()("customer/GetBuyer", {
  ...queries,
  group: "account",
  endpoint: "get",
}) {}
class ListGateways extends UiHttpApi.QueryService<ListGateways>()("customer/ListGateways", {
  ...queries,
  group: "gateways",
  endpoint: "list",
}) {}
class GetNewcomer extends UiHttpApi.QueryService<GetNewcomer>()("customer/GetNewcomer", {
  ...queries,
  group: "elsewhere",
  endpoint: "newcomer",
}) {}
class PlaceOrder extends UiHttpApi.CommandService<PlaceOrder>()("customer/PlaceOrder", {
  ...commands,
  group: "orders",
  endpoint: "place",
}) {}

const OrderForm = Form.about("OrderForm", Ordering, {
  input: Schema.Struct({ order: OrderInput }),
  command: PlaceOrder,
  args: ({ order }, ordering) => ({ payload: placementOf(order, ordering) }),
});

const Message = UiSchema.TaggedEnum({
  Said: { said: Said },
  Ordered: { placed: Placed, gateway: Placement.fields.gateway },
  /** The way to a processor, unless there is none. */
  Led: { placed: Placed, to: Schema.NullOr(Schema.String) },
  Turned: { isByCode: Schema.Boolean },
  SignedIn: {},
  PassedOn: {},
  TakenOver: { begun: Schema.NullOr(Begun) },
});

const Here = Router.navigable(CustomerRoute);

/** The page without anything in front of it. */
const here = CustomerRoute.Checkout.href();

/**
 * Shows what came of the order in the place of the order, so that whoever comes back from a processor without having paid
 * finds the invoice there. Somebody new is a customer from now on, which only a page learns that is loaded anew.
 */
const arriving = ({ session, site }: CustomerVisit, { id, invoice }: Placed, to: string | null) => {
  const seesInvoice = site.afterOrder !== "order" && (session === null || mayAccess(session, "billing"));
  const [shown, address] = seesInvoice
    ? [Here.Invoice.replace({ params: { id: invoice.id } }), CustomerRoute.Invoice.href({ params: { id: invoice.id } })]
    : [Here.Order.replace({ params: { id } }), CustomerRoute.Order.href({ params: { id } })];
  const onward = to ?? (session === null ? address : null);
  return [
    Command.asNoop(shown),
    ...(onward === null ? [] : [Leave.make({ to: onward }).pipe(Command.asNoop)]),
  ] as const;
};

/** The same page for whoever they are from now on. The way back does not lead to the sign-in in front of it. */
const again = [Here.Checkout.replace({}).pipe(Command.asNoop), Leave.make({ to: here }).pipe(Command.asNoop)] as const;

export const Checkout = Html.component({
  name: "Checkout",
  props: Schema.Struct({ route: CustomerRoute.subset(["Checkout"]) }),
  model: Schema.Struct({
    /** What somebody new has said of themselves, once they have changed something of it. */
    said: Schema.NullOr(Said),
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
    quote: { query: QuoteCart, args: ({ reads: { basket, visit } }) => inquiryOf(visit, basket.contents) },
    /** What it costs after somebody new has said something of themselves. */
    price: {
      query: QuoteCart,
      args: ({ model: { said }, reads: { basket, visit } }) =>
        said === null ? undefined : inquiryOf(visit, basket.contents, said),
      debounce: "300 millis",
    },
    gateways: { query: ListGateways, args: () => ({}) },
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
      args: ({ props }) =>
        props.route.search.form === "signIn" ? { params: { realm: "customer" } as const } : undefined,
    },
    newcomer: { query: GetNewcomer, args: ({ props }) => (props.route.search.with === "elsewhere" ? {} : undefined) },
  },
})
  .make({
    init: ($) =>
      $.set({ said: null, begun: null, isByCode: false, isLeft: false }).run(
        TakeOver.make({}).pipe(Command.map((begun) => Message.TakenOver({ begun }))),
      ),
    update: {
      Said: ($, { said }) => ({ ...$.model, said }),
      Ordered: ($, { gateway, placed }) => {
        const { visit } = $.reads;
        const { session, site } = visit;
        const { id, status } = placed.invoice;
        const next = $.set({ ...$.model, isLeft: true }).send(Basket, changing(Change.Ordered()));
        return site.afterOrder === "payment" &&
          gateway !== null &&
          status === "unpaid" &&
          (session === null || mayAccess(session, "billing"))
          ? next.run(
              CheckOut.make({ params: { id }, payload: { gateway } }).pipe(
                Command.match({
                  onSuccess: (checkout) =>
                    Message.Led({ placed, to: checkout._tag === "Redirect" ? checkout.url.href : null }),
                  onFailure: () => Message.Led({ placed, to: null }),
                }),
              ),
            )
          : next.run(...arriving(visit, placed, null));
      },
      Led: ($, { placed, to }) => $.run(...arriving($.reads.visit, placed, to)),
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
      TakenOver: ($, { begun }) => ({ ...$.model, begun }),
    },
    view: (h, { begun, isByCode, isLeft, said }) => {
      const { basket, texts, visit, words } = h.reads;
      const { store, titles } = texts;
      const { checkout: own } = store;
      const { common } = words.messages;
      const { person, reading, session, site } = visit;
      const { contents, isRead } = basket;
      const { search } = h.props.route;

      const signIn = () =>
        Loaded(h, words, h.queries.begun, (now) =>
          isByCode || now._tag === "SecondStep"
            ? h.div.class("stack").children(
                Steps(h, now, {
                  purpose: "sign_in",
                  back: here,
                  lost: CustomerRoute.Recover.href({ search: { next: here } }),
                  entered: Message.SignedIn(),
                }),
                isByCode &&
                  h.div(
                    Button(h, {
                      label: words.messages.entrance.signIn.withPassword,
                      look: "text",
                      onPress: Message.Turned({ isByCode: false }),
                    }),
                  ),
              )
            : h.div.class("stack").children(
                PasswordStep(h, {
                  props: { realm: "customer", back: here },
                  onEmit: {
                    Entered: () => Message.SignedIn(),
                    CodeWanted: () => Message.Turned({ isByCode: true }),
                  },
                }),
                Array.isReadonlyArrayNonEmpty(site.signInWith) && Elsewhere(h, { props: { next: here } }),
                h.p(
                  h.a
                    .attr("href", CustomerRoute.SignInCode.href({ search: { next: here, for: "password" } }))
                    .children(words.messages.entrance.signIn.reset),
                ),
              ),
        );

      /** What the form of an order is made of, once it is there. */
      const ordering = <C extends View.Content<typeof Message.Type, any>>(
        view: (parts: { readonly quote: CartQuote; readonly ways: ReadonlyArray<WayToPay> }) => C,
      ) =>
        Loaded(h, words, h.queries.quote, (quote) =>
          Loaded(h, words, h.queries.gateways, (ways) => view({ quote, ways })),
        );
      const subjectOf = (cart: Cart, { total }: CartQuote) => ({
        cart,
        total,
        referrer: contents.referral?.code ?? null,
      });
      const names = Array.map(contents.items, ({ name }) => name);

      const ofCustomer = (reader: CustomerSession, cart: Cart, buyer: Known) => {
        const mayKnow = mayAccess(reader, "profile");
        const registrant = ownRegistrant(buyer);
        const otherwise = registrantOf(buyer, reading.region);
        return ordering(({ quote, ways }) =>
          OrderForm(h, {
            props: {
              success: null,
              subject: subjectOf(cart, quote),
              initial: {
                order: goingOn(
                  beginningOrder(quote, ways, {
                    gateway: reader.gateway,
                    // Whoever does not see the account cannot say what it lacks either.
                    registrant: cart.domains.length > 0 && mayKnow && Option.isNone(registrant) ? otherwise : null,
                    site,
                  }),
                  begun,
                ),
              },
            },
            onEmit: {
              Sent: ({ result, values }) => Message.Ordered({ placed: result, gateway: values.order.gateway }),
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const order = fields.cell("order");
              return fields.beside(
                OrderFields(h, words, texts, fields, order, {
                  names,
                  quote,
                  ways,
                  otherwise,
                  usual: mayKnow
                    ? Option.getOrNull(
                        Option.map(registrant, (who) =>
                          h.div.children(
                            h.p(own.registrant.gets),
                            WrittenAddress(h, {
                              props: {
                                address: who.address,
                                names: Array.filter([nameOf(who), who.organization], String.isNonEmpty),
                              },
                            }),
                          ),
                        ),
                      )
                    : h.p(own.registrant.kept),
                }),
                Bill(h, words, texts, fields, order, {
                  cart,
                  quote,
                  quoted: h.queries.quote,
                  site,
                  submission: form.submission,
                  note:
                    quote.awaitsTaxId &&
                    h.p
                      .class("notice")
                      .children(
                        own.awaitsTaxId,
                        " ",
                        h.a
                          .attr("href", CustomerRoute.Account.href({ search: { edit: "profile" } }))
                          .children(own.toProfile),
                      ),
                }),
              );
            },
          }),
        );
      };

      /** Draws the form of somebody new, which says who they are besides what everybody is asked. */
      const drawn = <Whole extends { readonly account: OpeningWritten; readonly order: OrderWritten }>(
        {
          cart,
          quote,
          ways,
        }: { readonly cart: Cart; readonly quote: CartQuote; readonly ways: ReadonlyArray<WayToPay> },
        form: Fields.Parts<Whole>,
        cells: {
          readonly account: Form.Cell<OpeningWritten, Whole>;
          readonly email: Form.Cell<string, Whole>;
          readonly order: Form.Cell<OrderWritten, Whole>;
          readonly password: Form.Cell<Redacted.Redacted, Whole> | null;
        },
        provider: string | null,
      ) => {
        const fields = Fields.of(h, words, form);
        const { account, email, order, password } = cells;
        return fields.beside(
          h.div.class("stack stack-l").children(
            AccountSection(h, words, texts, asking(visit, cart, order.value.registrant), fields, account, {
              email,
              password,
              provider,
            }),
            OrderFields(h, words, texts, fields, order, {
              names,
              quote,
              ways,
              usual: h.p(own.registrant.above),
              otherwise: registrantOf(
                { ...account.value, company: account.value.company ?? "", email: email.value },
                reading.region,
              ),
            }),
          ),
          Saying(h, {
            props: {
              said: {
                stranger: strangerOf(account.value),
                begun: begunOf(order.value, form.known.order),
              },
            },
            onEmit: { Said: Message.Said },
            view: () =>
              Bill(h, words, texts, fields, order, {
                cart,
                quote,
                quoted: said === null ? h.queries.quote : h.queries.price,
                site,
                submission: form.submission,
                note: quote.awaitsTaxId && h.p.class("notice").children(own.awaitsTaxId),
              }),
          }),
        );
      };

      const ofStranger = (cart: Cart, newcomer: Newcomer | null) =>
        ordering(({ quote, ways }) => {
          const price = Option.getOrElse(AsyncResult.value(h.queries.price), () => quote);
          const subject = subjectOf(cart, price);
          const order = beginningOrder(quote, ways, { registrant: null, site });
          const parts = { cart, quote: price, ways };
          const beginning = (name: string) => ({
            ...beginningOf(asking(visit, cart), name),
            // The prices that they have seen are those that they pay.
            currency: quote.currency.code,
          });
          return newcomer === null
            ? FirstOrderForm(h, {
                key: "first",
                props: {
                  success: null,
                  subject,
                  initial: { account: beginning(""), email: "", password: Redacted.make(""), order },
                },
                onEmit: {
                  Sent: ({ result, values }) => Message.Ordered({ placed: result, gateway: values.order.gateway }),
                },
                view: (form) =>
                  drawn(
                    parts,
                    form,
                    {
                      account: Form.at(form.whole, "account"),
                      email: Form.at(form.whole, "email"),
                      order: Form.at(form.whole, "order"),
                      password: Form.at(form.whole, "password"),
                    },
                    null,
                  ),
              })
            : NewcomerOrderForm(h, {
                key: "newcomer",
                props: {
                  success: null,
                  subject,
                  initial: { account: beginning(newcomer.name), email: newcomer.email ?? "", order },
                },
                onEmit: {
                  Sent: ({ result, values }) => Message.Ordered({ placed: result, gateway: values.order.gateway }),
                },
                view: (form) =>
                  drawn(
                    parts,
                    form,
                    {
                      account: Form.at(form.whole, "account"),
                      email: Form.at(form.whole, "email"),
                      order: Form.at(form.whole, "order"),
                      password: null,
                    },
                    newcomer.provider,
                  ),
              });
        });

      const strangers = (cart: Cart) => {
        if (site.registration === "closed") {
          return h.div.class("stack").children(
            h.p(own.strangersOnly),
            h.div(
              LinkButton(h, {
                label: titles.SignIn,
                look: "main",
                href: CustomerRoute.Checkout.href({ search: { form: "signIn" } }),
              }),
            ),
          );
        }
        if (search.with === "elsewhere") {
          return Option.match(AsyncResult.error(h.queries.newcomer), {
            onNone: () => Loaded(h, words, h.queries.newcomer, (newcomer) => ofStranger(cart, newcomer)),
            // It took them too long. They can go there again, or do without.
            onSome: (failure) =>
              h.div.class("stack").children(Wrong(h, explain(failure, words)), ofStranger(cart, null)),
          });
        }
        // Where an address has to be confirmed first, the account comes before the order.
        return site.verifyEmail
          ? h.div.class("stack").children(
              h.p(own.confirmedOnly),
              h.div.class("row").children(
                LinkButton(h, {
                  label: titles.Register,
                  look: "main",
                  href: CustomerRoute.Register.href({ search: { next: here } }),
                }),
                LinkButton(h, {
                  label: own.account.known,
                  href: CustomerRoute.Checkout.href({ search: { form: "signIn" } }),
                }),
              ),
            )
          : ofStranger(cart, null);
      };

      const order = (cart: Cart) => {
        if (session === null) {
          return person === null
            ? strangers(cart)
            : h.div.class("stack").children(
                h.p(own.noAccount),
                h.div(
                  LinkButton(h, {
                    label: titles.Accounts,
                    look: "main",
                    href: CustomerRoute.Accounts.href({ search: { next: here } }),
                  }),
                ),
              );
        }
        if (!mayAccess(session, "orders")) return h.p.class("notice").children(own.notAllowed);
        return Array.isReadonlyArrayNonEmpty(cart.domains) && mayAccess(session, "profile")
          ? Loaded(h, words, h.queries.buyer, (buyer) => ofCustomer(session, cart, buyer))
          : ofCustomer(session, cart, session);
      };

      const content = () => {
        if (isLeft || !isRead) return h.p.class("loading").attr("role", "status").children(common.loading);
        if (countOf(contents) === 0) return Empty(h, store);
        return Result.match(cartOf(contents), {
          onFailure: (problem) =>
            h.div
              .class("stack")
              .children(
                Wrong(h, Match.valueTags(problem, common.problem(words.format))),
                h.div(LinkButton(h, { label: own.toCart, href: CustomerRoute.Cart.href() })),
              ),
          onSuccess: order,
        });
      };

      const isSigningIn = search.form === "signIn" && session === null;
      return Page(h, {
        props: { title: titles.Checkout, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            page.title(h.h1),
            content(),
            Front(h, {
              props: { title: isSigningIn ? titles.SignIn : null, name: "form" },
              slots: { form: isSigningIn ? signIn() : null },
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      QuoteCart.layer,
      GetBuyer.layer,
      ListGateways.layer,
      GetNewcomer.layer,
      GetBegun.layer,
      PlaceOrder.layer,
      PlaceFirstOrder.layer,
      PlaceNewcomerOrder.layer,
      CheckOut.layer,
      PassOn.layer,
      TakeOver.layer,
    ]),
  );
