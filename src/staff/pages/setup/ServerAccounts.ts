/** The accounts of a server beside the services here: where they differ, and what becomes of that. */
import { Array, Match, Option, pipe, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { BareSelect } from "#components/Control";
import { type Effect, Effects } from "#components/Effects";
import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Figures, Head, Part } from "#components/Record";
import { Moment } from "#components/Show";
import { Rows } from "#components/Table";
import { told as toastOf } from "#components/Toasts";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import {
  type AgreeingService,
  type Compared,
  type Difference,
  type DifferentService,
  type LostService,
  PanelKind,
  Settled,
  Settlement,
  type StrayAccount,
  TakeoverResult,
} from "#domain/Comparison";
import { Refused } from "#domain/Errors";
import { ServerId } from "#domain/Ids";

import { commands, outside } from "../../Client.ts";
import { CustomerLink, ServiceLink, serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AccountTakeover, nameOf } from "./AccountTakeover.ts";
import { Trouble } from "./ServerConnection.ts";

class Compare extends UiHttpApi.QueryService<Compare>()("staff/CompareAccounts", {
  ...outside,
  group: "comparison",
  endpoint: "compare",
}) {}
class Settle extends UiHttpApi.CommandService<Settle>()("staff/SettleAccounts", {
  ...commands,
  group: "comparison",
  endpoint: "settle",
}) {}
class CheckAccounts extends UiHttpApi.CommandService<CheckAccounts>()("staff/CheckAccounts", {
  ...commands,
  group: "comparison",
  endpoint: "check",
}) {}

const CheckButton = Action.make("CheckAccountsButton", ServerId, {
  command: CheckAccounts,
  args: (id) => ({ params: { id } }),
});

/** What a settlement is about, whatever becomes of it. */
const keyOf = (settlement: typeof Settlement.Encoded) =>
  `${settlement.serviceId} ${settlement._tag === "End" ? "" : settlement.kind}`;

const SettlingForm = Form.about("SettlingForm", ServerId, {
  input: Schema.Struct({
    /** What would become of each difference. */
    offered: Schema.Array(Settlement),
    /** Those that are settled, by their keys. */
    chosen: Schema.UniqueArray(Schema.String),
  }),
  command: Settle,
  args: ({ chosen, offered }, id) => ({
    params: { id },
    payload: { settlements: Array.filter(offered, (one) => Array.contains(chosen, keyOf(one))) },
  }),
});

const isPanelKind = Schema.is(PanelKind);
const isSome = (count: number) => count > 0;

/** Plan and state were agreed on here, and everything else the server knows better. */
const usual = (serviceId: DifferentService["service"]["id"], { _tag: kind }: Difference): Settlement =>
  isPanelKind(kind) ? { _tag: "There", serviceId, kind } : { _tag: "Here", serviceId, kind };

/** A row of the page: one difference, or an account or a service that is only on one side, or both where they agree. */
type Row =
  | { readonly _tag: "Different"; readonly key: string; readonly of: DifferentService; readonly difference: Difference }
  | { readonly _tag: "Lost"; readonly key: string; readonly of: LostService }
  | { readonly _tag: "Stray"; readonly key: string; readonly of: StrayAccount }
  | { readonly _tag: "Agreeing"; readonly key: string; readonly of: AgreeingService };

const differencesIn = ({ different, lost, stray }: Compared): ReadonlyArray<Row> => [
  ...Array.flatMap(different, (of) =>
    Array.map(of.differences, (difference): Row => ({
      _tag: "Different",
      key: keyOf(usual(of.service.id, difference)),
      of,
      difference,
    })),
  ),
  ...Array.map(stray, (of): Row => ({ _tag: "Stray", key: of.account.id, of })),
  ...Array.map(lost, (of): Row => ({
    _tag: "Lost",
    key: keyOf({ _tag: "End", serviceId: of.service.id }),
    of,
  })),
];

const agreeingIn = ({ agreeing }: Compared): ReadonlyArray<Row> =>
  Array.map(agreeing, (of) => ({ _tag: "Agreeing", key: of.service.id, of }));

const offeredIn = ({ different, lost }: Compared): ReadonlyArray<Settlement> => [
  ...Array.flatMap(different, ({ differences, service }) =>
    Array.map(differences, (difference) => usual(service.id, difference)),
  ),
  ...Array.map(lost, ({ service }): Settlement => ({ _tag: "End", serviceId: service.id })),
];

const Message = UiSchema.TaggedEnum({ Settled: { result: Settled }, TakenOver: { result: TakeoverResult } });

export const ServerAccounts = Html.component({
  name: "ServerAccounts",
  props: Schema.Struct({ route: StaffRoute.subset(["ServerAccounts"]) }),
  /** What could not be taken over the last time, and why. */
  model: Schema.Struct({ left: TakeoverResult.fields.left }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { comparison: { query: Compare, args: ({ props: { route } }) => ({ params: route.params }) } },
})
  .make({
    init: () => ({ left: [] }),
    update: {
      Settled: ($, { result: { here, there } }) => {
        const { texts, words } = $.reads;
        const { applied, ordered } = texts.comparison;
        const told = Array.getSomes([
          Option.map(Option.liftPredicate(here, isSome), (count) => applied(words.format.count(count))),
          Option.map(Option.liftPredicate(there, isSome), (count) => ordered(words.format.count(count))),
        ]);
        return $.set({ left: [] }).send(ToastProvider, toastOf(words.format.list(told)));
      },
      TakenOver: ($, { result: { left, taken } }) =>
        $.set({ left })
          .send(ToastProvider, toastOf($.reads.texts.comparison.take.taken($.reads.words.format.count(taken))))
          .run(Close.make({ name: "take" }).pipe(Command.asNoop)),
    },
    view: (h, { left }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, translate } = words;
      const { serviceStatus } = messages.vocabulary;
      const own = texts.comparison;
      const { params, search } = h.props.route;
      const { id } = params;
      const back = StaffRoute.ServerAccounts.href({ params, search: { show: search.show } });

      /** What a service says, and what its account says. */
      const sidesOf = (difference: Difference) =>
        Match.valueTags(difference, {
          Domain: ({ here, there }) => [here === null ? own.none : format.host(here), format.host(there)] as const,
          Username: ({ here, there }) => [here || own.none, there] as const,
          Address: ({ here, there }) => [here, there] as const,
          Plan: ({ here, there }) => [here || own.none, there] as const,
          Status: ({ here, there }) => [serviceStatus[here], serviceStatus[there]] as const,
          Since: ({ here, there }) => [format.day(here), format.day(there)] as const,
        });

      const partsOf = (row: Row) =>
        Match.valueTags(row, {
          Different: ({ difference }) => {
            const [here, there] = sidesOf(difference);
            return { field: own.kinds[difference._tag], here, there };
          },
          Lost: ({ of }) => ({ field: own.account, here: of.username || own.none, there: null }),
          Stray: ({ of }) => ({ field: own.account, here: null, there: of.account.username }),
          Agreeing: ({ of }) => ({ field: null, here: of.username, there: of.username }),
        });

      /** What the panel has to do for what is chosen, and what is billed no more. */
      const effectsOf = (
        compared: Compared,
        chosen: ReadonlyArray<typeof Settlement.Encoded>,
      ): ReadonlyArray<Effect> => {
        const { effects } = own;
        const isChosen = (settlement: Settlement) =>
          Array.some(chosen, (one) => one._tag === settlement._tag && keyOf(one) === keyOf(settlement));
        const told = Array.flatMap(compared.different, ({ differences, service }) =>
          Array.flatMap(differences, (difference): ReadonlyArray<Effect> => {
            const name = service.domain === null ? translate(service.product) : format.host(service.domain);
            const { _tag: kind } = difference;
            if (!isPanelKind(kind) || !isChosen({ _tag: "There", serviceId: service.id, kind })) return [];
            return [
              {
                icon: "server",
                name:
                  difference._tag === "Plan"
                    ? effects.plan(difference.here, name)
                    : difference.here === "suspended"
                      ? effects.suspend(name)
                      : effects.resume(name),
                end: compared.server.name,
              },
            ];
          }),
        );
        const ended = Array.flatMap(compared.lost, ({ monthly, service }): ReadonlyArray<Effect> =>
          isChosen({ _tag: "End", serviceId: service.id })
            ? [
                {
                  icon: "close",
                  name: effects.end(serviceTitle(words, texts, service)),
                  ...(monthly === null
                    ? {}
                    : { end: effects.monthly(format.money({ ...monthly, amount: Amount.negate(monthly.amount) })) }),
                },
              ]
            : [],
        );
        return [...told, ...ended];
      };

      const settling = (compared: Compared, rows: Array.NonEmptyReadonlyArray<Row>) =>
        SettlingForm(h, {
          props: { subject: id, initial: { offered: offeredIn(compared), chosen: [] }, success: null },
          onEmit: { Sent: ({ result }) => Message.Settled({ result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value } = form.whole;
            const chosen = Array.filter(value.offered, (one) => Array.contains(value.chosen, keyOf(one)));
            const offerOf = ({ key }: Row) => Array.findFirst(value.offered, (one) => keyOf(one) === key);
            const effects = effectsOf(compared, chosen);
            return fields.sections(
              form.control(h, "chosen", (within, tell) => {
                const treatment = (row: Row) => {
                  if (row._tag === "Stray") {
                    return (
                      visit.may("services.change") &&
                      LinkButton(within, {
                        label: own.take.submit,
                        href: StaffRoute.ServerAccounts.href({
                          params,
                          search: { show: search.show, take: row.of.account.id },
                        }),
                        look: "text",
                      })
                    );
                  }
                  if (row._tag === "Agreeing") return null;
                  if (row._tag === "Lost") return own.settle.End;
                  const { difference, of } = row;
                  const { _tag: kind } = difference;
                  // Only a plan that a product is set up with can be the plan of a service.
                  const canHere = difference._tag !== "Plan" || difference.product !== null;
                  if (!isPanelKind(kind)) return own.settle.Here;
                  if (!canHere)
                    return within.div.children(own.settle.There, within.p.class("faint small").children(own.noProduct));
                  const sides: Readonly<Record<"Here" | "There", Settlement>> = {
                    Here: { _tag: "Here", serviceId: of.service.id, kind },
                    There: { _tag: "There", serviceId: of.service.id, kind },
                  };
                  const now = Option.getOrElse(offerOf(row), () => sides.There);
                  return within.div.class("cell-field").children(
                    BareSelect(within, {
                      id: `settle-${row.key}`,
                      label: `${own.treatment}: ${own.kinds[kind]}, ${serviceTitle(words, texts, of.service)}`,
                      isRequired: true,
                      name: `settle-${row.key}`,
                      options: [
                        { value: "There", label: own.settle.There },
                        { value: "Here", label: own.settle.Here },
                      ],
                      value: now._tag === "End" ? null : now._tag,
                      // Whoever says what becomes of it wants it to be so.
                      onPick: (side) =>
                        tell(
                          set({
                            offered: Array.map(value.offered, (one) => (keyOf(one) === row.key ? sides[side] : one)),
                            chosen: Array.dedupe([...value.chosen, row.key]),
                          }),
                        ),
                    }),
                  );
                };
                return Rows(within, words, {
                  rows,
                  key: ({ key }) => key,
                  choosing: {
                    chosen: Array.filter(rows, ({ key }) => Array.contains(value.chosen, key)),
                    onChosen: (next) => tell(set({ ...value, chosen: Array.map(next, ({ key }) => key) })),
                    isOff: (row) => Option.isNone(offerOf(row)),
                    name: (row) => {
                      const { field } = partsOf(row);
                      const name =
                        row._tag === "Stray"
                          ? nameOf(words, row.of.account)
                          : serviceTitle(words, texts, row.of.service);
                      return field === null ? name : `${name}: ${field}`;
                    },
                  },
                  columns: [
                    {
                      name: own.account,
                      cell: (row) =>
                        row._tag === "Stray"
                          ? nameOf(words, row.of.account)
                          : ServiceLink(within, words, visit, row.of.service),
                    },
                    {
                      name: own.customer,
                      cell: ({ of }) => of.customer && CustomerLink(within, words, visit, of.customer),
                    },
                    { name: own.field, cell: (row) => partsOf(row).field },
                    { name: "wsctl", cell: (row) => partsOf(row).here },
                    { name: texts.titles.Server, cell: (row) => partsOf(row).there },
                    { name: own.treatment, cell: treatment },
                  ],
                });
              }),
              Array.isReadonlyArrayNonEmpty(chosen) &&
                h.div
                  .class("card")
                  .children(
                    Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
                    fields.submit(own.apply(format.count(chosen.length))),
                  ),
            );
          },
        });

      const listsOf = (compared: Compared) => {
        const [differences, agreeing] = [differencesIn(compared), agreeingIn(compared)];
        const { accounts, at, different, lost, resold, stray } = compared;
        const views = [
          { show: undefined, label: own.differences, rows: differences },
          { show: "agreeing", label: own.agreeing, rows: agreeing },
          { show: "all", label: own.all, rows: [...differences, ...agreeing] },
        ] as const;
        const rows = pipe(
          views,
          Array.findFirst(({ show }) => show === search.show),
          Option.match({ onNone: () => differences, onSome: (view) => view.rows }),
        );
        const red = (count: number) =>
          count === 0 ? format.number(0) : h.span.class("late").children(format.number(count));
        return h.div.class("stack stack-l").children(
          Figures(h, [
            [own.at, Moment(h, words, at)],
            [own.accounts, format.number(accounts)],
            [own.agreeing, format.number(agreeing.length)],
            [own.different, red(different.length)],
            [own.onlyThere, red(stray.length)],
            [own.onlyHere, red(lost.length)],
          ]),
          Array.isReadonlyArrayNonEmpty(left) &&
            Part(
              h,
              { title: own.take.left },
              Rows(h, words, {
                rows: left,
                key: ({ account }) => account,
                columns: [
                  { name: own.account, cell: ({ account }) => account },
                  { name: own.take.why, cell: (refused) => explain(new Refused(refused), words) },
                ],
              }),
            ),
          resold > 0 && h.p.class("faint").children(own.resold(format.count(resold))),
          Views(
            h,
            own.views,
            Array.map(views, ({ label, rows: listed, show }) => ({
              href: StaffRoute.ServerAccounts.href({ params, search: { show } }),
              label,
              isCurrent: show === search.show,
              count: listed.length > 0 ? format.number(listed.length) : undefined,
            })),
          ),
          Array.isReadonlyArrayNonEmpty(rows)
            ? settling(compared, rows)
            : h.p.class("empty").children(search.show === "agreeing" ? own.noneAgrees : own.empty),
          AccountTakeover(h, {
            props: { serverId: id, take: search.take ?? null, compared, back },
            onEmit: { TakenOver: ({ result }) => Message.TakenOver({ result }) },
          }),
        );
      };

      return LoadedPage(h, words, h.queries.comparison, (comparison) =>
        Page(h, {
          props: { title: own.open },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                actions: [
                  CheckButton(h, {
                    props: { subject: id, label: own.again, look: "side", success: own.checked },
                  }),
                ],
              }),
              comparison._tag === "Unanswered"
                ? Trouble(h, texts, comparison.server.hostname, comparison.trouble)
                : listsOf(comparison),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([Close.layer, Compare.layer, Settle.layer, CheckAccounts.layer]));
