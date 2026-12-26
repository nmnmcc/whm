/** What the pages about hooks share: the forms for them, and the secret that is shown once. */
import { Array, Number, Redacted } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Status } from "#components/Show";
import { Unfold } from "#components/Unfold";
import type { Wording } from "#components/Words";
import {
  Channel,
  type DeliveryEntry,
  Destination,
  EventArea,
  EventName,
  type HookChoices,
  type HookConditions,
  HookInput,
  type HookView,
  isOf,
  needsOfEvent,
  NewHook,
  type Subject,
  subjectsOf,
  unconditional,
} from "#domain/Hooks";
import { HookId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { countedDays } from "#domain/Notifications";
import { inDefault } from "#domain/OwnAmount";
import type { Permission } from "#domain/Permission";
import { DomainStatus, InvoiceStatus, OrderStatus, Priority, ServiceStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { statusName } from "#localization/Statuses";

import { commands, queries } from "../../Client.ts";
import { HookPreview } from "./HookPreview.ts";

const group = "hooks";

export class GetHookChoices extends UiHttpApi.QueryService<GetHookChoices>()("staff/GetHookChoices", {
  ...queries,
  group,
  endpoint: "choices",
}) {}
export class AddHook extends UiHttpApi.CommandService<AddHook>()("staff/AddHook", {
  ...commands,
  group,
  endpoint: "add",
}) {}
export class EditHook extends UiHttpApi.CommandService<EditHook>()("staff/EditHook", {
  ...commands,
  group,
  endpoint: "edit",
}) {}
export class RedirectHook extends UiHttpApi.CommandService<RedirectHook>()("staff/RedirectHook", {
  ...commands,
  group,
  endpoint: "redirect",
}) {}

export class TestHook extends UiHttpApi.CommandService<TestHook>()("staff/TestHook", {
  ...commands,
  group,
  endpoint: "test",
}) {}

export const TestButton = Action.make("TestButton", HookId, {
  command: TestHook,
  args: (id) => ({ params: { id } }),
});
export const AddForm = Form.make("AddForm", { input: NewHook, command: AddHook, args: (payload) => ({ payload }) });
export const EditForm = Form.about("EditForm", HookId, {
  input: HookInput,
  command: EditHook,
  args: (payload, id) => ({ params: { id }, payload }),
});
export const RedirectForm = Form.about("RedirectForm", HookId, {
  input: Destination,
  command: RedirectHook,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

type Leading = typeof Destination.Encoded;
type Values = typeof HookInput.Encoded;

const nothing = Redacted.make("");
export const leadingTo: { readonly [Tag in Channel]: Extract<Leading, { readonly _tag: Tag }> } = {
  Program: { _tag: "Program", url: "" },
  Slack: { _tag: "Slack", url: nothing },
  Discord: { _tag: "Discord", url: nothing },
  Teams: { _tag: "Teams", url: nothing },
  Telegram: { _tag: "Telegram", token: nothing, chat: "" },
  Mail: { _tag: "Mail", to: [] },
};

export const filled = Form.filled(HookInput);

export const blank = (language: Language): typeof NewHook.Encoded => ({
  name: "",
  enabled: true,
  events: [],
  conditions: unconditional,
  withContact: false,
  language,
  destination: leadingTo.Program,
});

/** Where a hook leads. What is secret about it is never shown again, so all of it is entered at once. */
export const DestinationInputs = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { hooks: own }: StaffTexts,
  { path, set, value }: Form.Cell<Leading, Whole>,
) => {
  const at = (field: string) => (path === "" ? field : `${path}.${field}`);
  const secretUrl = (leading: Extract<Leading, { readonly _tag: "Slack" | "Discord" | "Teams" }>) =>
    fields.secret(
      { path: at("url"), value: leading.url, set: (url = nothing) => set({ ...leading, url }) },
      { label: own.url[leading._tag], isStored: false },
    );
  return [
    fields.select(
      { path: at("_tag"), value: value._tag, set: (tag: Channel) => set(leadingTo[tag]) },
      { label: own.channel, options: Array.map(Channel.literals, (tag) => ({ value: tag, label: own.channels[tag] })) },
    ),
    value._tag === "Program" &&
      fields.text(
        { path: at("url"), value: value.url, set: (url) => set({ ...value, url }) },
        { label: own.url.Program, type: "url" },
      ),
    (value._tag === "Slack" || value._tag === "Discord" || value._tag === "Teams") && secretUrl(value),
    value._tag === "Telegram" &&
      fields.secret(
        { path: at("token"), value: value.token, set: (token = nothing) => set({ ...value, token }) },
        { label: own.token, isStored: false },
      ),
    value._tag === "Telegram" &&
      fields.text(
        { path: at("chat"), value: value.chat, set: (chat) => set({ ...value, chat }) },
        { label: own.chat, hint: own.chatHint },
      ),
    value._tag === "Mail" &&
      fields.lines(
        { path: at("to"), value: value.to, set: (to) => set({ ...value, to }) },
        { label: own.addresses, hint: own.addressesHint },
      ),
  ] as const;
};

const literal = <A extends string>(values: ReadonlyArray<A>, labels: Readonly<Record<A, string>>) =>
  Array.map(values, (value) => ({ value, label: labels[value] }));

/** The names of those that a condition has. */
const named = <A extends { readonly id: string }>(
  all: ReadonlyArray<A>,
  ids: ReadonlyArray<string>,
  nameOf: (one: A) => string,
) =>
  Array.map(
    Array.filter(all, ({ id }) => Array.contains(ids, id)),
    nameOf,
  );

/** What has to be true of such an event for a hook to tell of it, as far as its conditions can be asked of one. */
export const conditionsOf = (
  words: Wording,
  { currency, departments, groups, products, ticketStatuses }: HookChoices,
  conditions: HookConditions,
  event: EventName,
): ReadonlyArray<string> => {
  const { format, messages, translate } = words;
  const { vocabulary } = messages;
  const about = subjectsOf(event);
  const { atLeast } = conditions;
  return [
    ...named(groups, conditions.groups, ({ name }) => name),
    ...(about.ticket
      ? [
          ...named(departments, conditions.departments, ({ name }) => translate(name)),
          ...Array.map(conditions.priorities, (one) => vocabulary.priority[one]),
          ...named(ticketStatuses, conditions.ticketStatuses, (status) => statusName(words, status)),
        ]
      : []),
    ...(about.service || about.order ? named(products, conditions.products, ({ name }) => translate(name)) : []),
    ...(about.order ? Array.map(conditions.orderStatuses, (one) => vocabulary.orderStatus[one]) : []),
    ...(about.invoice ? Array.map(conditions.invoiceStatuses, (one) => vocabulary.invoiceStatus[one]) : []),
    ...(about.service ? Array.map(conditions.serviceStatuses, (one) => vocabulary.serviceStatus[one]) : []),
    ...(about.domain ? Array.map(conditions.domainStatuses, (one) => vocabulary.domainStatus[one]) : []),
    ...(about.amount && atLeast !== null ? [`≥ ${format.money({ amount: inDefault(atLeast), currency })}`] : []),
  ];
};

/** What is told, when, and how. Only events that the reader may see are offered, and only conditions that can matter. */
export const HookInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { hooks: own, permissions: { areas }, setup }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  hook: Form.Cell<Values, Whole>,
  {
    channel,
    choices: { counts, currency, departments, groups, products, ticketStatuses },
    may,
  }: {
    readonly channel: Channel;
    readonly choices: HookChoices;
    readonly may: (needed: Permission) => boolean;
  },
) => {
  const { format, messages, translate } = words;
  const { vocabulary } = messages;
  const events = Form.at(hook, "events");
  const conditions = Form.at(hook, "conditions");
  const concerns = (subject: Subject) => Array.some(events.value, (name) => subjectsOf(name)[subject]);

  const translated = (options: HookChoices["departments"] | HookChoices["products"]) =>
    Array.map(options, ({ id, name }) => ({ value: id, label: translate(name) }));

  /** The one that was chosen last is shown. */
  const latest = events.value.at(-1);
  /** How often some events have happened lately. */
  const often = (names: ReadonlyArray<EventName>) =>
    Number.sumAll(Array.map(counts, ({ count, event }) => (Array.contains(names, event) ? count : 0)));

  /** Any of some things. Nothing is asked for if there are none. */
  const any = (
    key: Exclude<keyof HookConditions, "atLeast">,
    isApt: boolean,
    options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
  ) => {
    const { path, set, value } = conditions;
    const chosen: ReadonlyArray<string> = value[key];
    return (
      isApt &&
      Array.isReadonlyArrayNonEmpty(options) &&
      fields.checks<string>(
        { path: `${path}.${key}`, value: chosen, set: (next) => set({ ...value, [key]: next }) },
        { label: own[key], options },
      )
    );
  };

  return [
    fields.text(Form.at(hook, "name"), { label: setup.name }),
    fields.group(
      events.path,
      { label: own.events },
      ...Array.map(Array.filter(EventArea.literals, may), (area) => {
        const names = Array.filter(EventName.literals, (name) => isOf(area, name) && may(needsOfEvent[name]));
        const count = Array.intersection(names, events.value).length;
        return Unfold(
          h,
          h.span(areas[area], count > 0 && ` · ${format.count(count).text}`),
          fields.checks(
            { ...events, path: `${events.path}.${area}` },
            {
              label: areas[area],
              options: Array.map(names, (value) => ({
                value,
                label: own.name[value],
                end: format.number(often([value])),
              })),
            },
          ),
        ).key(area);
      }),
      h.div
        .key("chosen")
        .class("row-apart")
        .children(
          h.span(own.chosen, " · ", format.number(events.value.length)),
          h.span(own.lately(format.number(countedDays)), " · ", format.number(often(events.value))),
        ),
    ),
    fields.group(
      conditions.path,
      { label: own.conditions },
      any(
        "groups",
        true,
        Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
      ),
      any("departments", concerns("ticket"), translated(departments)),
      any("priorities", concerns("ticket"), literal(Priority.literals, vocabulary.priority)),
      any(
        "ticketStatuses",
        concerns("ticket"),
        Array.map(ticketStatuses, (status) => ({ value: status.id, label: statusName(words, status) })),
      ),
      any("products", concerns("service") || concerns("order"), translated(products)),
      any("orderStatuses", concerns("order"), literal(OrderStatus.literals, vocabulary.orderStatus)),
      any("invoiceStatuses", concerns("invoice"), literal(InvoiceStatus.literals, vocabulary.invoiceStatus)),
      any("serviceStatuses", concerns("service"), literal(ServiceStatus.literals, vocabulary.serviceStatus)),
      any("domainStatuses", concerns("domain"), literal(DomainStatus.literals, vocabulary.domainStatus)),
      concerns("amount") &&
        fields.optionalAmount(Form.at(conditions, "atLeast"), currency, {
          label: own.atLeast,
        }),
    ),
    channel === "Program"
      ? may("customers") && fields.checkbox(Form.at(hook, "withContact"), { label: own.withContact })
      : fields.select(Form.at(hook, "language"), {
          label: own.language,
          options: literal(Language.literals, endonyms),
        }),
    fields.checkbox(Form.at(hook, "enabled"), { label: own.enabled }),
    channel !== "Program" &&
      latest !== undefined &&
      HookPreview(h, { props: { event: latest, language: hook.value.language } }),
  ] as const;
};

export const DeliveryBadge = <M>(
  h: Html.H<M>,
  { hooks: own }: StaffTexts,
  { attempts, status }: Pick<DeliveryEntry, "attempts" | "status">,
) =>
  status === "waiting" && attempts > 0
    ? Status(h, "warn", own.retrying)
    : Status(h, ({ waiting: "quiet", delivered: "good", failed: "bad" } as const)[status], own.status[status]);

/** Whether a hook tells anything, and whether that arrives. */
export const HookState = <M>(
  h: Html.H<M>,
  { hooks: own }: StaffTexts,
  { enabled, failingSince }: Pick<HookView, "enabled" | "failingSince">,
) =>
  enabled
    ? failingSince === null
      ? Status(h, "good", own.enabled)
      : Status(h, "bad", own.notArriving)
    : Status(h, "quiet", own.off);
