/** What staff do with several services and domains of a customer at once. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Match, pipe, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { WayField } from "#components/PayMethods";
import { PatchAddress } from "#components/Searching";
import { type Wording, Words } from "#components/Words";
import { Recurring } from "#domain/Cycle";
import { HoldingsOrder, HoldingsRefusals, type HoldingsWork, needOfWork } from "#domain/Holdings";
import { DomainId, ServiceId } from "#domain/Ids";
import { DomainJob } from "#domain/Job";
import { Currency } from "#domain/Money";
import type { Permission } from "#domain/Permission";
import { fitting, noNumber } from "#domain/Problem";
import { DomainStatus, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Chosen, Worked } from "../../Several.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class WorkOnHoldings extends UiHttpApi.CommandService<WorkOnHoldings>()("staff/WorkOnHoldings", {
  ...commands,
  group: "holdings",
  endpoint: "work",
}) {}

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

const HoldingsForm = Form.about(
  "HoldingsForm",
  Schema.Struct({
    route: StaffRoute.subset(["CustomerHoldings"]),
    ...Struct.pick(HoldingsOrder.fields, ["services", "domains"]),
  }),
  {
    input: Wanted,
    command: WorkOnHoldings,
    args: ({ work }, { domains, route, services }) => ({ params: route.params, payload: { work, services, domains } }),
  },
);

const initial: Values = { work: { _tag: "NextDue", on: "" }, isCertain: false };

const blank: { readonly [Tag in Work["_tag"]]: Extract<Work, { readonly _tag: Tag }> } = {
  NextDue: { _tag: "NextDue", on: "" },
  Price: { _tag: "Price", amount: noNumber },
  Cycle: { _tag: "Cycle", cycle: "monthly", amount: null },
  Gateway: { _tag: "Gateway", gateway: null },
  Spare: { _tag: "Spare", until: null },
  ServiceStatus: { _tag: "ServiceStatus", status: "active" },
  DomainStatus: { _tag: "DomainStatus", status: "active" },
  Panel: { _tag: "Panel", work: { _tag: "Change" } },
  Registrar: { _tag: "Registrar", work: "sync" },
  Remove: { _tag: "Remove" },
};

type AtPanel = Extract<Work, { readonly _tag: "Panel" }>["work"];
const blankWork: { readonly [Tag in AtPanel["_tag"]]: Extract<AtPanel, { readonly _tag: Tag }> } = {
  Change: { _tag: "Change" },
  Create: { _tag: "Create" },
  Suspend: { _tag: "Suspend", note: "" },
  Unsuspend: { _tag: "Unsuspend" },
  Terminate: { _tag: "Terminate" },
};

/** What is to be done with everything that is chosen. */
const Handling = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  currency: Currency,
  may: (needed: Permission) => boolean,
) => {
  const { vocabulary } = words.messages;
  const { sales } = texts;
  const own = texts.customers.holdings;
  const fields = Fields.of(h, words, form);
  const cell = fields.cell("work");
  const { value } = cell;
  /** Whoever is certain of one thing is not yet certain of another. */
  const instead = (work: Work): Values => ({ ...form.whole.value, work, isCertain: false });
  const certain = (consequence: string) =>
    fields.checkbox(fields.cell("isCertain"), { label: own.certain, hint: consequence });

  const details = Match.valueTags(value, {
    NextDue: (work) => [
      fields.day(Form.at({ ...cell, value: work }, "on"), { label: sales.nextDue, hint: own.nextDueHint }),
    ],
    Price: (work) => [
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
      fields.optionalAmount(Form.at({ ...cell, value: work }, "amount"), currency, {
        label: sales.price,
        hint: own.listed,
      }),
    ],
    Gateway: (work) => [WayField(fields, words, Form.at({ ...cell, value: work }, "gateway"))],
    Spare: (work) => [
      fields.optionalDay(Form.at({ ...cell, value: work }, "until"), {
        label: sales.service.spareUntil,
        hint: sales.service.spareUntilHint,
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
      const names = {
        Create: sales.service.create,
        Suspend: sales.service.suspend,
        Unsuspend: sales.service.unsuspend,
        Change: sales.service.change,
        Terminate: sales.service.terminate,
      };
      return [
        fields.select(
          { path: `${at.path}._tag`, value: at.value._tag, set: (tag) => instead({ ...work, work: blankWork[tag] }) },
          { label: own.work, options: Array.map(Struct.keys(blankWork), (tag) => ({ value: tag, label: names[tag] })) },
        ),
        at.value._tag === "Suspend" &&
          fields.text(Form.at({ ...at, value: at.value }, "note"), {
            label: sales.reason,
            hint: sales.service.suspendHint,
          }),
        at.value._tag === "Terminate" && certain(own.terminateHint),
      ];
    },
    Registrar: (work) => [
      fields.select(
        { path: `${cell.path}.work`, value: work.work, set: (next) => instead({ ...work, work: next }) },
        {
          label: own.work,
          options: Array.map(DomainJob.literals, (each) => ({ value: each, label: vocabulary.task[each] })),
        },
      ),
      work.work !== "sync" && certain(sales.domain.costs),
    ],
    Remove: () => [certain(own.removeHint)],
  });

  return h.div.class("form").children(
    fields.select(
      { path: `${cell.path}._tag`, value: value._tag, set: (tag) => instead(blank[tag]) },
      {
        label: own.work,
        options: pipe(
          Struct.keys(blank),
          Array.filter((tag) => may(needOfWork({ _tag: tag }))),
          Array.map((tag) => ({ value: tag, label: own.deeds[tag] })),
        ),
      },
    ),
    ...details,
    fields.submit(own.go),
  );
};

const Message = UiSchema.TaggedEnum({ Sent: { refused: HoldingsRefusals } });

/** The way from what is chosen to the form, in the bar of the lists. */
export const HoldingsDeed = Html.component({
  name: "HoldingsDeed",
  props: Schema.Struct({
    route: StaffRoute.subset(["CustomerHoldings"]),
    services: Schema.Array(ServiceId),
    domains: Schema.Array(DomainId),
    currency: Currency,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Sent: ($, { refused }) =>
        $.run(PatchAddress.make({ patch: { form: undefined }, isStep: false }).pipe(Command.asNoop)).send(
          Chosen,
          Worked({ refused: [...refused.services, ...refused.domains] }),
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { currency, route, ...chosen } = h.props;
      const { begin } = texts.customers.holdings;
      const { params, search } = route;
      return h.div.children(
        LinkButton(h, {
          label: begin,
          icon: "checklist",
          href: StaffRoute.CustomerHoldings.href({ params, search: { ...search, form: "several" } }),
        }),
        Front(h, {
          props: { name: "form", title: search.form === undefined ? null : begin },
          slots: {
            form: HoldingsForm(h, {
              props: { subject: { route, ...chosen }, initial, success: null },
              onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
              view: (form) => form.root(h.form).children(Handling(h, words, texts, form, currency, visit.may)),
            }),
          },
        }),
      );
    },
  })
  .pipe(Component.provide([WorkOnHoldings.layer, PatchAddress.layer]));
