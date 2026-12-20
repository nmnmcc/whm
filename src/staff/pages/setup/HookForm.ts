/** What the pages about hooks share: the forms for them, and the secret that is shown once. */
import { Array, Redacted } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Copyable } from "#components/Copyable";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import {
  Channel,
  Destination,
  type DeliveryStatus,
  EventName,
  type HookChoices,
  type HookConditions,
  HookInput,
  type HookView,
  needsOfEvent,
  NewHook,
  type Subject,
  subjectsOf,
  unconditional,
} from "#domain/Hooks";
import { HookId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import {
  DomainStatus,
  InvoiceStatus,
  OrderStatus,
  Permission,
  Priority,
  ServiceStatus,
  TicketStatus,
} from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";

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
      { label: own.url[leading._tag], hint: own.urlHint[leading._tag], isStored: false },
    );
  return [
    fields.select(
      { path: at("_tag"), value: value._tag, set: (tag: Channel) => set(leadingTo[tag]) },
      { label: own.channel, options: Array.map(Channel.literals, (tag) => ({ value: tag, label: own.channels[tag] })) },
    ),
    value._tag === "Program" &&
      fields.text(
        { path: at("url"), value: value.url, set: (url) => set({ ...value, url }) },
        { label: own.url.Program, hint: own.urlHint.Program, type: "url" },
      ),
    (value._tag === "Slack" || value._tag === "Discord" || value._tag === "Teams") && secretUrl(value),
    value._tag === "Telegram" &&
      fields.secret(
        { path: at("token"), value: value.token, set: (token = nothing) => set({ ...value, token }) },
        { label: own.token, hint: own.tokenHint, isStored: false },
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

/** The events that someone may see with a permission. */
const eventsWith = (permission: Permission): ReadonlyArray<EventName> =>
  Array.filter(EventName.literals, (name) => needsOfEvent[name] === permission);

const literal = <A extends string>(values: ReadonlyArray<A>, labels: Readonly<Record<A, string>>) =>
  Array.map(values, (value) => ({ value, label: labels[value] }));

/** What is told, when, and how. Only events that the reader may see are offered, and only conditions that can matter. */
export const HookInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  { hooks: own, setup }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  hook: Form.Cell<Values, Whole>,
  {
    channel,
    choices: { currency, departments, groups, products },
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
      ...Array.map(
        Array.filter(Permission.literals, (needed) => Array.isReadonlyArrayNonEmpty(eventsWith(needed)) && may(needed)),
        (needed) => {
          const names = eventsWith(needed);
          const count = Array.intersection(names, events.value).length;
          return h.details
            .key(needed)
            .children(
              h.summary(vocabulary.permission[needed], count > 0 && ` · ${format.count(count).text}`),
              fields.checks(
                { ...events, path: `${events.path}.${needed}` },
                { label: vocabulary.permission[needed], options: literal(names, own.name) },
              ),
            );
        },
      ),
    ),
    fields.group(
      conditions.path,
      { label: own.conditions, hint: own.conditionsHint },
      any(
        "groups",
        true,
        Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
      ),
      any("departments", concerns("ticket"), translated(departments)),
      any("priorities", concerns("ticket"), literal(Priority.literals, vocabulary.priority)),
      any("ticketStatuses", concerns("ticket"), literal(TicketStatus.literals, vocabulary.ticketStatus)),
      any("products", concerns("service") || concerns("order"), translated(products)),
      any("orderStatuses", concerns("order"), literal(OrderStatus.literals, vocabulary.orderStatus)),
      any("invoiceStatuses", concerns("invoice"), literal(InvoiceStatus.literals, vocabulary.invoiceStatus)),
      any("serviceStatuses", concerns("service"), literal(ServiceStatus.literals, vocabulary.serviceStatus)),
      any("domainStatuses", concerns("domain"), literal(DomainStatus.literals, vocabulary.domainStatus)),
      concerns("amount") &&
        fields.optionalAmount(Form.at(conditions, "atLeast"), currency, {
          label: own.atLeast,
          hint: own.atLeastHint,
        }),
    ),
    channel === "Program"
      ? fields.checkbox(Form.at(hook, "withContact"), { label: own.withContact, hint: own.withContactHint })
      : fields.select(Form.at(hook, "language"), {
          label: own.language,
          options: literal(Language.literals, endonyms),
        }),
    fields.checkbox(Form.at(hook, "enabled"), { label: own.enabled }),
  ] as const;
};

/** A new secret, which is never shown again. `next` is what one does when it is in its place. */
export const FreshSecret = <M, C extends View.Content<M, any>>(
  h: Html.H<M>,
  { hooks: own }: StaffTexts,
  secret: Redacted.Redacted,
  next: C,
) =>
  h.section
    .class("notice notice-good stack")
    .attr("role", "status")
    .children(
      h.h2(own.fresh),
      h.p(own.freshHint),
      h.p(h.code(Copyable(h, { props: { text: Redacted.value(secret) } }))),
      next,
    );

export const DeliveryBadge = <M>(h: Html.H<M>, { hooks: own }: StaffTexts, status: DeliveryStatus) =>
  Badge(h, ({ waiting: "quiet", delivered: "good", failed: "bad" } as const)[status], own.status[status]);

/** Whether a hook tells anything, and whether that arrives. */
export const HookState = <M>(
  h: Html.H<M>,
  { hooks: own }: StaffTexts,
  { enabled, failingSince }: Pick<HookView, "enabled" | "failingSince">,
) =>
  enabled
    ? failingSince === null
      ? Badge(h, "good", own.enabled)
      : Badge(h, "bad", own.notArriving)
    : Badge(h, "quiet", own.off);
