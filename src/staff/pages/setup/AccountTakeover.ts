/** The form that makes a service of an account that only the server has, and of others with the same plan. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Day, Facts, Status } from "#components/Show";
import { ServiceBadge } from "#components/Status";
import { Rows } from "#components/Table";
import { Words, type Wording } from "#components/Words";
import {
  Compared,
  type PanelAccount,
  PlannedTakeover,
  PlanTakeover,
  type StrayAccount,
  Takeover,
  TakeoverResult,
} from "#domain/Comparison";
import { Cycle } from "#domain/Cycle";
import { ServerId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class TakeOver extends UiHttpApi.CommandService<TakeOver>()("staff/TakeOver", {
  ...commands,
  group: "comparison",
  endpoint: "takeOver",
}) {}
class ForeseeTakeover extends UiHttpApi.QueryService<ForeseeTakeover>()("staff/ForeseeTakeover", {
  ...queries,
  group: "comparison",
  endpoint: "foreseeTakeover",
}) {}

/** What an account is called in lists. */
export const nameOf = ({ format }: Wording, { domain, username }: PanelAccount) =>
  domain === null ? username : format.host(domain);

/** The accounts of one plan. */
const Input = Schema.Struct({ ...Struct.omit(Takeover.fields, ["plans"]), plan: PlanTakeover });

const payloadOf = ({ plan, ...rest }: typeof Input.Type): Takeover => ({ ...rest, plans: [plan] });

const TakeoverForm = Form.about("TakeoverForm", ServerId, {
  input: Input,
  command: TakeOver,
  args: (input, id) => ({ params: { id }, payload: payloadOf(input) }),
});

const read = Schema.decodeUnknownOption(Input);

const TakeoverEffects = Html.component({
  name: "TakeoverEffects",
  props: Schema.Struct({ id: ServerId, planned: PlannedTakeover }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeTakeover,
      args: ({ props: { id, planned } }) => ({ params: { id }, payload: planned }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide([ForeseeTakeover.layer]));

const Message = UiSchema.TaggedEnum({ Taken: { result: TakeoverResult } });
const Events = UiSchema.TaggedEnum({ TakenOver: { result: TakeoverResult } });

export const AccountTakeover = Html.component({
  name: "AccountTakeover",
  props: Schema.Struct({
    serverId: ServerId,
    compared: Compared,
    /** The account that is taken over, or nothing while the form is closed. */
    take: Schema.NullOr(Schema.String),
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Taken: ($, { result }) => $.emit(Events.TakenOver({ result })) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { messages, translate } = words;
      const { comparison: own } = texts;
      const { take } = own;
      const { back, compared, serverId } = h.props;

      const cyclesOf = (productId: string | null): ReadonlyArray<Cycle> =>
        Option.match(
          Array.findFirst(compared.products, ({ id }) => id === productId),
          { onNone: () => Cycle.literals, onSome: ({ cycles }) => cycles },
        );

      const ownerOf = <N>(within: Html.H<N>, { address, customer }: StrayAccount) =>
        customer !== null
          ? CustomerLink(within, words, visit, customer)
          : address === null
            ? within.span.class("faint").children(take.nobody)
            : Status(within, "quiet", take.newCustomer);

      const taking = (stray: StrayAccount) => {
        const { account, address } = stray;
        const productId = Array.findFirst(compared.plans, ({ name }) => name === account.plan).pipe(
          Option.map(Struct.get("productId")),
          Option.getOrNull,
        );
        const same = Array.filter(
          compared.stray,
          (other) => other.account.plan === account.plan && other.account.id !== account.id,
        );
        return TakeoverForm(h, {
          key: account.id,
          props: {
            subject: serverId,
            initial: {
              // Whom nobody can be found for, staff have to choose.
              customerId: address === null ? "" : null,
              plan: {
                plan: account.plan,
                accounts: [account.id],
                productId,
                cycle: (productId === null ? undefined : cyclesOf(productId)[0]) ?? "monthly",
                price: 0,
              },
              groupId: null,
              due: { _tag: "Anniversary" },
              invites: true,
            },
            success: null,
          },
          onEmit: { Sent: ({ result }) => Message.Taken({ result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const { customerId, due } = value;
            const plan = fields.cell("plan");
            const accounts = Form.at(plan, "accounts");
            const isNew = plan.value.productId === null;
            const planned = Option.map(read(value), (input) => ({
              ...payloadOf(input),
              accounts: Array.filter(
                Array.map(compared.stray, (each) => each.account),
                ({ id }) => Array.contains(input.plan.accounts, id),
              ),
            }));
            return fields.form(
              Facts(h, [
                [own.username, account.username],
                [take.email, address],
                [own.kinds.Plan, account.plan],
                [take.since, account.since === null ? null : Day(h, words, account.since)],
                [own.state, ServiceBadge(h, words, account.suspended ? "suspended" : "active")],
              ]),
              address !== null &&
                fields.segments(
                  {
                    path: "customerId",
                    value: customerId === null ? "Address" : "Chosen",
                    set: (owner) => set({ ...value, customerId: owner === "Address" ? null : "" }),
                  },
                  {
                    label: own.customer,
                    options: [
                      { value: "Address", label: stray.customer?.name ?? take.newCustomer },
                      { value: "Chosen", label: take.another },
                    ],
                  },
                ),
              customerId !== null &&
                CustomerField(
                  h,
                  { texts, words },
                  form,
                  { path: "customerId", value: customerId, set: (id) => set({ ...value, customerId: id }) },
                  { label: address === null ? own.customer : take.another },
                ),
              fields.optionalSelect(
                {
                  path: "plan.productId",
                  value: plan.value.productId,
                  set: (next) => {
                    const offered = cyclesOf(next);
                    const { cycle } = plan.value;
                    return plan.set({
                      ...plan.value,
                      productId: next,
                      cycle: Array.contains(offered, cycle) ? cycle : (offered[0] ?? cycle),
                    });
                  },
                },
                {
                  label: take.product,
                  none: take.newProduct,
                  options: Array.map(compared.products, ({ id, name }) => ({ value: id, label: translate(name) })),
                },
              ),
              fields.select(Form.at(plan, "cycle"), {
                label: take.cycle,
                options: Array.map(cyclesOf(plan.value.productId), (cycle) => ({
                  value: cycle,
                  label: messages.vocabulary.cycle[cycle],
                })),
              }),
              isNew &&
                plan.value.cycle !== "free" &&
                fields.amount(Form.at(plan, "price"), compared.currency, { label: take.price }),
              isNew &&
                fields.optionalSelect(fields.cell("groupId"), {
                  label: take.group,
                  none: take.newGroup(compared.server.name),
                  options: Array.map(compared.groups, ({ id, name }) => ({ value: id, label: translate(name) })),
                }),
              fields.segments(
                {
                  path: "due",
                  value: due._tag,
                  set: (tag) =>
                    set({ ...value, due: tag === "Day" ? { _tag: "Day", day: "" } : { _tag: "Anniversary" } }),
                },
                {
                  label: take.due,
                  options: [
                    { value: "Anniversary", label: take.anniversary },
                    { value: "Day", label: take.oneDay },
                  ],
                },
              ),
              due._tag === "Day" &&
                fields.day(
                  { path: "due.day", value: due.day, set: (day) => set({ ...value, due: { _tag: "Day", day } }) },
                  { label: take.dueOn },
                ),
              Array.isReadonlyArrayNonEmpty(same) &&
                fields.group(
                  accounts.path,
                  { label: account.plan === "" ? take.sameNone : take.same(account.plan) },
                  form.control(h, accounts.path, (within, tell) =>
                    Rows(within, words, {
                      rows: same,
                      key: (other) => other.account.id,
                      choosing: {
                        chosen: Array.filter(same, (other) => Array.contains(accounts.value, other.account.id)),
                        onChosen: (next) =>
                          tell(accounts.set([account.id, ...Array.map(next, (other) => other.account.id)])),
                        isOff: (other) => customerId === null && other.address === null,
                        name: (other) => nameOf(words, other.account),
                      },
                      columns: [
                        { name: own.account, cell: (other) => nameOf(words, other.account) },
                        { name: take.email, cell: (other) => other.address },
                        { name: own.customer, cell: (other) => ownerOf(within, other) },
                        {
                          name: take.since,
                          cell: (other) =>
                            other.account.since === null ? null : Day(within, words, other.account.since),
                        },
                      ],
                    }),
                  ),
                ),
              customerId === null && fields.checkbox(fields.cell("invites"), { label: take.invites }),
              Option.isSome(planned) && TakeoverEffects(h, { props: { id: serverId, planned: planned.value } }),
              fields.finish(take.submit, back),
            );
          },
        });
      };

      const open = Array.findFirst(compared.stray, ({ account }) => account.id === h.props.take);
      return Front(h, {
        props: {
          name: "take",
          title: Option.getOrNull(Option.map(open, ({ account }) => take.title(nameOf(words, account)))),
        },
        slots: { form: Option.getOrNull(Option.map(open, taking)) },
      });
    },
  })
  .pipe(Component.provide([TakeOver.layer, customerQueries]));
