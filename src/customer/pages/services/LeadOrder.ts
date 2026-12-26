/** Orders a domain that goes on to a website from its first day, on one page and without the cart. */
import { Array, Match, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField, Switch } from "#components/Control";
import { Effects } from "#components/Effects";
import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { RegistrantFields, registrantOf } from "#components/Registrant";
import { Outcome, Submit, Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import * as Amount from "#domain/Amount";
import { KeptDomain } from "#domain/Cart";
import { ServiceId } from "#domain/Ids";
import { Currency } from "#domain/Money";
import { Placed } from "#domain/Orders";
import { type Known, nameOf, ownRegistrant, Registrant } from "#domain/Registrant";
import type { CustomerVisit } from "#domain/Site";
import { Lead, leads, SiteLead } from "#domain/SiteLeads";
import { FoundDomain } from "#domain/Store";
import { HostName } from "#domain/Text";
import { type DomainExtra, DomainKind } from "#domain/Vocabulary";

import { Agreement } from "../../Agreement.ts";
import { Basket, type Contents, empty } from "../../Basket.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListPayMethods, usableIn } from "../billing/Way.ts";
import { TermChoice, TermFields, usualDomain } from "../store/Domains.ts";
import { linesIn } from "../store/Lines.ts";
import { arriving, isPaidAtOnce, Onward, PayOrder } from "../store/Onward.ts";
import { RegistryPart } from "../store/OrderFields.ts";
import { beginningOrder, Ordering, OrderInput, OrderWay, orderWays, placementOf, wayIn } from "../store/Ordering.ts";
import { OrderSum } from "../store/OrderSum.ts";
import { PlaceOrder, wantedFrom } from "../store/PlaceOrder.ts";
import { inquiryOf, PriceBasket } from "../store/Priced.ts";
import { GetBuyer, ListExtensions, lookOf } from "../store/Queries.ts";
import { LeadParts } from "./LeadParts.ts";

/** What costs something, or is decided beside the form. */
const Chosen = Schema.Struct({
  lead: Lead,
  ...Struct.pick(KeptDomain.fields, ["years"]),
  /** Whether the registrant is hidden from whoever asks its registry. */
  isProtected: Schema.Boolean,
  autoRenew: Schema.Boolean,
});
type Chosen = typeof Chosen.Type;

const OrderForm = Form.about(
  "LeadOrderForm",
  Schema.Struct({
    ...Struct.omit(Ordering.fields, ["registrant"]),
    ...Struct.pick(Chosen.fields, ["autoRenew"]),
    leadsTo: Schema.NullOr(SiteLead),
  }),
  {
    input: Schema.Struct({
      order: OrderInput,
      /** Nothing if the domain is for whoever has the account. */
      registrant: Schema.NullOr(Registrant),
      ...Struct.pick(KeptDomain.fields, ["authCode", "language"]),
    }),
    command: PlaceOrder,
    args: ({ authCode, language, order, registrant }, { autoRenew, leadsTo, ...ordering }) => {
      const { cart, ...placement } = placementOf(order, { ...ordering, registrant });
      const domains = Array.map(cart.domains, (domain) => ({ ...domain, authCode, language }));
      return {
        wanted: wantedFrom(
          {
            ...placement,
            cart: { ...cart, domains },
            autoRenew,
            ...(leadsTo === null ? {} : { leadsTo }),
          },
          null,
        ),
      };
    },
  },
);

const Props = Schema.Struct({
  found: FoundDomain,
  currency: Currency,
  kind: DomainKind,
  site: HostName,
  serviceId: ServiceId,
  /** Whether the website has mail that whoever looks may see. */
  hasMail: Schema.Boolean,
});
type Props = typeof Props.Type;

/** The domain is ordered. From then on it is no longer free, whatever becomes of its payment. */
const Events = UiSchema.TaggedEnum({ Placed: {} });

const costOf = ({ extension }: FoundDomain, extra: DomainExtra) =>
  Option.map(
    Array.findFirst(extension?.extras ?? [], (one) => one.extra === extra),
    Struct.get("price"),
  );

const isOffered = (found: FoundDomain, extra: DomainExtra): boolean => Option.isSome(costOf(found, extra));

/** Where the domain can go on to once it is here. */
const abilitiesOf = ({ found, hasMail }: Pick<Props, "found" | "hasMail">) => ({
  web: found.extension?.redirects === true && isOffered(found, "records"),
  mail: hasMail && isOffered(found, "forwards"),
});

const domainOf = ({ found: { name }, kind }: Pick<Props, "found" | "kind">, chosen: Chosen): KeptDomain => {
  const { isProtected, lead, years } = chosen;
  const isWanted: Readonly<Record<DomainExtra, boolean>> = {
    records: lead.web !== null,
    forwards: lead.mail,
    idProtection: isProtected,
  };
  return {
    ...usualDomain(name, kind),
    years,
    extras: Array.filter(["records", "forwards", "idProtection"] as const, (extra) => isWanted[extra]),
  };
};

const contentsOf = (props: Pick<Props, "found" | "kind">, chosen: Chosen): Contents => ({
  ...empty,
  domains: [domainOf(props, chosen)],
});

const mayKnow = ({ session }: Pick<CustomerVisit, "session">): boolean =>
  session !== null && mayAccess(session, "profile");

export const LeadOrder = Html.component({
  name: "LeadOrder",
  props: Props,
  model: Chosen,
  message: UiSchema.TaggedEnum({
    Changed: { chosen: Chosen },
    Ordered: { placed: Placed, way: Schema.NullOr(OrderWay) },
    Led: { placed: Placed, onward: Onward },
  }),
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit, basket: Basket },
  queries: {
    priced: {
      query: PriceBasket,
      args: ({ model, props, reads: { visit } }) => inquiryOf(visit, contentsOf(props, model)),
    },
    methods: {
      query: ListPayMethods,
      args: ({ reads: { visit } }) => (visit.session !== null && mayAccess(visit.session, "billing") ? {} : undefined),
    },
    buyer: { query: GetBuyer, args: ({ reads: { visit } }) => (mayKnow(visit) ? {} : undefined) },
  },
})
  .make({
    init: ({ props }) => {
      const { found, kind } = props;
      const can = abilitiesOf(props);
      // One that comes from elsewhere may lead somewhere already, and goes on doing so unless somebody wants it otherwise.
      const isNew = kind === "register";
      return {
        lead: { web: isNew && can.web ? "permanent" : null, mail: isNew && can.mail },
        years: 1,
        isProtected: Option.contains(costOf(found, "idProtection"), Amount.zero),
        autoRenew: true,
      };
    },
    update: {
      Changed: (_, { chosen }) => chosen,
      Ordered: ($, { placed, way }) =>
        (isPaidAtOnce($.reads.visit, placed, way)
          ? $.run(
              PayOrder.make({ placed, way }).pipe(Command.map((onward) => ({ _tag: "Led" as const, placed, onward }))),
            )
          : $.run(...arriving($.reads.visit, placed, Onward.cases.Order.make({ payment: null })))
        ).emit(Events.Placed()),
      Led: ($, { onward, placed }) => $.run(...arriving($.reads.visit, placed, onward)),
    },
    view: (h, chosen) => {
      const { basket, texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, registry, vocabulary } = messages;
      const { store } = texts;
      const { checkout: own, domain: domainTexts, price: prices } = store;
      const { currency, found, kind, serviceId, site } = h.props;
      const { autoRenew, isProtected, lead } = chosen;
      const { session } = visit;
      const domain = domainOf(h.props, chosen);
      const look = lookOf(visit.reading);
      const changed = (change: Partial<Chosen>) => ({ _tag: "Changed" as const, chosen: { ...chosen, ...change } });
      const { priced: quoted } = h.queries;
      const protection = Option.getOrNull(costOf(found, "idProtection"));

      const ordering = (buyer: Known | null) =>
        Loaded(h, words, quoted, (priced) => {
          const { cart, ids, quote } = priced;
          const paidBy = orderWays(words, usableIn(h.queries.methods), quote.ways);
          const lines = linesIn(words, store, contentsOf(h.props, chosen), priced);
          const isRefused = Array.some(lines, ({ refusal }) => refusal !== null);
          const usual =
            buyer === null ? own.registrant.kept : Option.getOrNull(Option.map(ownRegistrant(buyer), nameOf));
          const proposed = registrantOf(
            buyer ?? { name: session?.name ?? "", email: session?.email ?? "" },
            visit.reading.region,
          );
          return OrderForm(h, {
            props: {
              success: null,
              subject: {
                ids,
                cart,
                total: quote.total,
                referrer: basket.contents.referral?.code ?? null,
                ways: paidBy,
                autoRenew,
                leadsTo: leads(lead) ? { ...lead, serviceId } : null,
              },
              initial: {
                order: beginningOrder(priced, paidBy, { gateway: session?.gateway, site: visit.site }),
                registrant: usual === null ? proposed : null,
                authCode: null,
                language: domain.language,
              },
            },
            onEmit: {
              Sent: ({ result, values }) =>
                Match.valueTags(result, {
                  Ordered: ({ placed }) => ({ _tag: "Ordered" as const, placed, way: wayIn(paidBy, values.order.way) }),
                  Quoted: () => undefined,
                }),
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { submission } = form;
              const order = fields.cell("order");
              const registrant = fields.cell("registrant");
              const { value: other } = registrant;
              const way = Form.at(order, "way");
              return fields.rest(
                h.div.class("stack stack-l").children(
                  ...LeadParts(h, words, texts, {
                    can: abilitiesOf(h.props),
                    lead,
                    site,
                    onChosen: (next) => changed({ lead: next }),
                  }),
                  // It takes the name servers here, or it could not lead anywhere.
                  kind === "transfer" &&
                    leads(lead) &&
                    Effects(h, words, [{ icon: "delete", name: texts.domains.transfer.records }]),
                  Part(
                    h,
                    { title: vocabulary.domainKind[kind] },
                    h.div.class("columns columns-s").children(
                      found.state !== "premium" &&
                        TermChoice(h, words, store, look, domain, domainTexts.years, (years) => changed({ years })),
                      fields.drawn(registrant, (within, tell) =>
                        SelectField<Form.Change<typeof form.whole.value>, "other" | "usual">(within, words, {
                          id: h.id("registrant"),
                          name: "registrant",
                          label: registry.contacts.role.registrant,
                          isRequired: true,
                          value: other === null ? "usual" : "other",
                          options: [
                            ...(usual === null ? [] : [{ value: "usual" as const, label: usual }]),
                            { value: "other", label: own.registrant.other },
                          ],
                          onPick: (picked) => tell(registrant.set(picked === "usual" ? null : proposed)),
                        }),
                      ),
                    ),
                    other !== null && RegistrantFields(h, words, fields, { ...registrant, value: other }),
                    TermFields(h, words, store, fields, look, {
                      kind,
                      name: domain.name,
                      years: null,
                      authCode: fields.cell("authCode"),
                      language: fields.cell("language"),
                    }),
                    h.div.class("stack").children(
                      Switch(h, {
                        label: texts.renewals.automatic,
                        isChecked: autoRenew,
                        onToggle: (isOn) => changed({ autoRenew: isOn }),
                      }),
                      protection !== null &&
                        Switch(h, {
                          label: vocabulary.domainExtra.idProtection,
                          end:
                            protection === 0
                              ? undefined
                              : prices.annually(format.money({ amount: protection, currency })),
                          isChecked: isProtected,
                          onToggle: (isOn) => changed({ isProtected: isOn }),
                        }),
                    ),
                  ),
                  ...RegistryPart(h, words, fields, order, priced, domain.name),
                ),
                OrderSum(
                  h,
                  words,
                  store,
                  // What is not renewed costs nothing later.
                  { lines, quote: autoRenew ? quote : { ...quote, later: [] }, isWaiting: quoted.waiting },
                  way.value !== null &&
                    fields.drawn(way, (within, tell) =>
                      SelectField(within, words, {
                        id: h.id("way"),
                        name: "way",
                        label: common.payMethods.method,
                        isRequired: true,
                        value: way.value,
                        options: paidBy,
                        onPick: (picked) => tell(way.set(picked)),
                      }),
                    ),
                  Option.getOrNull(
                    Option.map(AsyncResult.error(quoted), (failure) => Wrong(h, explain(failure, words))),
                  ),
                  Agreement(texts, fields, Form.at(order, "isAgreed"), visit.site),
                  Outcome(h, words, submission),
                  Submit(
                    h,
                    quote.total === 0
                      ? own.orderFree
                      : own.pay(format.money({ amount: quote.total, currency: quote.currency })),
                    submission,
                    "main",
                    isRefused || quoted.waiting,
                  ),
                ),
              );
            },
          });
        });
      return mayKnow(visit) ? Loaded(h, words, h.queries.buyer, ordering) : ordering(null);
    },
  })
  .pipe(
    Component.provide([
      PriceBasket.layer,
      ListPayMethods.layer,
      GetBuyer.layer,
      ListExtensions.layer,
      PlaceOrder.layer,
      PayOrder.layer,
    ]),
  );
