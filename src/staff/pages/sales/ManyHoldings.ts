/** What staff do with several services and domains at once, from the bar below the list in which they have chosen them. */
import { Array, Match, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import { WayField } from "#components/PayMethods";
import { Chosen, Worked } from "#components/Several";
import { type Wording, Words } from "#components/Words";
import { Recurring } from "#domain/Cycle";
import { HoldingsDeed, HoldingsOrder, HoldingsRefusals, type HoldingsWork, needOfWork } from "#domain/Holdings";
import { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { DomainJob } from "#domain/Job";
import { Currency } from "#domain/Money";
import { fitting, noNumber } from "#domain/Problem";
import { Refusals } from "#domain/Several";
import { addressIn } from "#domain/Site";
import { DomainStatus, isLiveService, isRunningService, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { SuspensionFields, usualTerms } from "./Suspending.ts";

class WorkOnHoldings extends UiHttpApi.CommandService<WorkOnHoldings>()("staff/WorkOnHoldings", {
  ...commands,
  group: "holdings",
  endpoint: "work",
}) {}

const Held = Schema.Struct(Struct.pick(HoldingsOrder.fields, ["services", "domains"]));
type Held = typeof Held.Type;

/** What needs no more words. Everything else has a form. */
const atPanel = (tag: "Change" | "Create" | "Unsuspend") =>
  More.doing({
    command: WorkOnHoldings,
    needs: "services.commands",
    args: (held: Held) => ({ payload: { ...held, work: { _tag: "Panel" as const, work: { _tag: tag } } } }),
  });

const Deeds = More.make("HoldingsDeeds", Held, {
  Unsuspend: atPanel("Unsuspend"),
  Create: atPanel("Create"),
  Change: atPanel("Change"),
});

/** What cannot be taken back, or costs something. */
const isGrave = (work: HoldingsWork): boolean =>
  work._tag === "Remove" ||
  (work._tag === "Panel" && work.work._tag === "Terminate") ||
  (work._tag === "Registrar" && work.work !== "sync");

const Wanted = Schema.Struct({ work: HoldingsOrder.fields.work, isCertain: Schema.Boolean }).check(
  fitting("isCertain", "confirmed", ({ isCertain, work }) => isCertain || !isGrave(work)),
);
type Values = typeof Wanted.Encoded;
type Work = Values["work"];

const HoldingsForm = Form.about("HoldingsForm", Held, {
  input: Wanted,
  command: WorkOnHoldings,
  args: ({ work }, held) => ({ payload: { work, ...held } }),
});

const blank: { readonly [Deed in HoldingsDeed]: Work } = {
  Price: { _tag: "Price", amount: noNumber },
  Cycle: { _tag: "Cycle", cycle: "monthly", amount: null },
  NextDue: { _tag: "NextDue", on: "" },
  Spare: { _tag: "Spare", until: null },
  Suspend: { _tag: "Panel", work: { _tag: "Suspend", ...usualTerms } },
  Terminate: { _tag: "Panel", work: { _tag: "Terminate" } },
  Gateway: { _tag: "Gateway", gateway: null },
  ServiceStatus: { _tag: "ServiceStatus", status: "active" },
  DomainStatus: { _tag: "DomainStatus", status: "active" },
  Registrar: { _tag: "Registrar", work: "sync" },
  Remove: { _tag: "Remove" },
};

/** What is to be done with everything that is chosen. */
const Handling = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  currency: Currency | null,
) => {
  const { vocabulary } = words.messages;
  const { sales } = texts;
  const own = texts.customers.holdings;
  const fields = Fields.of(h, words, form);
  const cell = fields.cell("work");
  const certain = (consequence: string) =>
    fields.checkbox(fields.cell("isCertain"), { label: own.certain, hint: consequence });

  const details = Match.valueTags(cell.value, {
    NextDue: (work) => [
      fields.day(Form.at({ ...cell, value: work }, "on"), { label: sales.nextDue, hint: own.nextDueHint }),
    ],
    Price: (work) => [
      currency !== null &&
        fields.amount(Form.at({ ...cell, value: work }, "amount"), currency, {
          label: sales.price,
          hint: sales.agreedHint,
        }),
    ],
    Cycle: (work) => [
      fields.select(Form.at({ ...cell, value: work }, "cycle"), {
        label: sales.service.cycle,
        options: Array.map(Recurring.literals, (each) => ({ value: each, label: vocabulary.cycle[each] })),
      }),
      // Without one currency there is no amount to agree on, and each costs what the catalogue says.
      currency !== null &&
        fields.optionalAmount(Form.at({ ...cell, value: work }, "amount"), currency, {
          label: sales.price,
          hint: own.listed,
        }),
    ],
    Gateway: (work) => [WayField(fields, words, Form.at({ ...cell, value: work }, "gateway"))],
    Spare: (work) => [
      fields.optionalDay(Form.at({ ...cell, value: work }, "until"), {
        label: sales.service.spareUntil,
      }),
    ],
    ServiceStatus: (work) => [
      fields.select(Form.at({ ...cell, value: work }, "status"), {
        label: sales.state,
        hint: sales.service.editHint,
        options: Array.map(ServiceStatus.literals, (each) => ({ value: each, label: vocabulary.serviceStatus[each] })),
      }),
    ],
    DomainStatus: (work) => [
      fields.select(Form.at({ ...cell, value: work }, "status"), {
        label: sales.state,
        hint: sales.domain.editHint,
        options: Array.map(DomainStatus.literals, (each) => ({ value: each, label: vocabulary.domainStatus[each] })),
      }),
    ],
    Panel: (work) => {
      const at = Form.at({ ...cell, value: work }, "work");
      return at.value._tag === "Suspend"
        ? SuspensionFields(
            h,
            texts,
            fields,
            { path: at.path, value: at.value, set: (terms) => at.set({ _tag: "Suspend", ...terms }) },
            true,
          )
        : [at.value._tag === "Terminate" && certain(sales.service.terminateConsequence)];
    },
    Registrar: (work) => [
      fields.select(
        {
          path: `${cell.path}.work`,
          value: work.work,
          // Whoever is certain of one thing is not yet certain of another.
          set: (next): Values => ({ work: { ...work, work: next }, isCertain: false }),
        },
        {
          label: own.work,
          options: Array.map(DomainJob.literals, (each) => ({ value: each, label: vocabulary.task[each] })),
        },
      ),
      work.work !== "sync" && certain(sales.domain.costs),
    ],
    Remove: () => [certain(own.removeHint)],
  });

  return h.div.class("form").children(...details, fields.submit(own.go));
};

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Done: Refused, Sent: { refused: HoldingsRefusals } });

const Route = StaffRoute.subset(["CustomerProducts", "Services"]);

/** The page with a form in front of it, or without one. */
const pageWith = (route: typeof Route.Type, form?: HoldingsDeed) => {
  const asked = form === undefined ? {} : { form };
  return route._tag === "Services"
    ? StaffRoute.Services.href({ search: { ...Struct.omit(route.search, ["form"]), ...asked } })
    : StaffRoute.CustomerProducts.href({
        params: route.params,
        search: { ...Struct.omit(route.search, ["form"]), ...asked },
      });
};

export const HoldingsActions = Html.component({
  name: "HoldingsActions",
  props: Schema.Struct({
    route: Route,
    services: Schema.Array(Schema.Struct({ id: ServiceId, status: ServiceStatus })),
    domains: Schema.Array(DomainId),
    /** The one that all accounts have. Without it nothing can be said in amounts. */
    currency: Schema.NullOr(Currency),
    /** Whose they are, in a list of several customers. */
    customers: Schema.Array(CustomerId),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Chosen, Worked({ refused })),
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Chosen, Worked({ refused })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { currency, customers, domains, route, services } = h.props;
      const { sales } = texts;
      const { deeds } = texts.customers.holdings;
      const { service: own } = sales;
      const held = { domains, services: Array.map(services, Struct.get("id")) };
      const has = (fits: (status: ServiceStatus) => boolean) => Array.some(services, ({ status }) => fits(status));
      const isOf = { services: services.length > 0, domains: domains.length > 0 };
      const runs = has(isRunningService);

      const labels: Readonly<Record<HoldingsDeed, string>> = {
        ...deeds,
        Price: sales.price,
        Cycle: own.cycle,
        NextDue: sales.nextDue,
        Suspend: own.suspend,
        Terminate: own.terminate,
      };
      const icons = {
        Price: "invoice",
        Cycle: "renew",
        NextDue: "calendar",
        Spare: "schedule",
        Suspend: "suspend",
        Terminate: "delete",
        Gateway: "payment",
        ServiceStatus: "edit",
        DomainStatus: "edit",
        Registrar: "domain",
        Remove: "delete",
      } as const satisfies Record<HoldingsDeed, unknown>;
      /** Whether it fits something of what is chosen. The server refuses the rest, each with its reason. */
      const isFor: Readonly<Record<HoldingsDeed, boolean>> = {
        Price: currency !== null,
        Cycle: isOf.services,
        NextDue: true,
        Spare: isOf.services,
        Suspend: runs,
        Terminate: has(isLiveService),
        Gateway: true,
        ServiceStatus: isOf.services,
        DomainStatus: isOf.domains,
        Registrar: isOf.domains,
        // Records are not deleted across customers.
        Remove: route._tag === "CustomerProducts",
      };
      const mayDo = (deed: HoldingsDeed) => isFor[deed] && visit.may(needOfWork(blank[deed]));
      const deed = route.search.form;
      const isOpen = deed !== undefined && mayDo(deed);

      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject: held,
            shown: 6,
            entries: [
              ...Array.map(
                HoldingsDeed.literals,
                (each) =>
                  mayDo(each) && {
                    label: labels[each],
                    icon: icons[each],
                    isBad: each === "Terminate" || each === "Remove",
                    href: pageWith(route, each),
                  },
              ),
              has((status) => status === "suspended") && { name: "Unsuspend", label: own.unsuspend, icon: "play" },
              has((status) => status === "pending") && { name: "Create", label: own.create, icon: "server" },
              runs && { name: "Change", label: own.change, icon: "send" },
              visit.sees("WriteMail") &&
                Array.isReadonlyArrayNonEmpty(customers) && {
                  label: texts.customers.customer.write,
                  icon: "mail",
                  href: StaffRoute.WriteMail.href({ search: { customers } }),
                },
              route._tag === "Services" &&
                Array.isReadonlyArrayNonEmpty(held.services) && {
                  label: texts.reports.exports.export,
                  icon: "download",
                  isFile: true,
                  href: addressIn(visit.site, addresses.staffServices.file({ query: { services: held.services } })),
                },
            ],
          },
          onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
        }),
        Front(h, {
          props: { name: "form", title: isOpen ? labels[deed] : null },
          slots: {
            form: isOpen
              ? HoldingsForm(h, {
                  key: deed,
                  props: { subject: held, initial: { work: blank[deed], isCertain: false }, success: null },
                  onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
                  view: (form) => form.root(h.form).children(Handling(h, words, texts, form, currency)),
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([WorkOnHoldings.layer, Close.layer]));
