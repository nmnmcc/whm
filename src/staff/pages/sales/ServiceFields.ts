/** The fields for the record of a service, whether it is new or changes. */
import { Array, Option, pipe } from "effect";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { WayField } from "#components/PayMethods";
import type { Wording } from "#components/Words";
import { Cycle, isRecurring } from "#domain/Cycle";
import type { ServerId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { ServiceEdit, ServicePlaces } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { ItemFields } from "./ItemFields.ts";

type Written = Omit<typeof ServiceEdit.Encoded, "status">;

/** How it is billed: how often, and unless that is once, how much from which day on. */
const BillingFields = <M, Whole extends object>(
  { messages: { vocabulary } }: Wording,
  { sales }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  cell: Form.Cell<Written["billing"], Whole>,
  currency: Currency,
) => {
  const own = sales.service;
  const { value } = cell;
  const {
    _tag,
    cycle: _cycle,
    ...known
  } = value?._tag === "Recurring" ? value : { ...value, amount: noNumber, nextDue: "", completesOn: null };
  const cycle: Form.Cell<string, Whole> = {
    path: `${cell.path}.cycle`,
    value: value?.cycle ?? "",
    set: (key) =>
      pipe(
        Array.findFirst(Cycle.literals, (each) => each === key),
        Option.match({
          onNone: () => cell.set(value),
          onSome: (chosen) =>
            cell.set(
              isRecurring(chosen) ? { _tag: "Recurring", cycle: chosen, ...known } : { _tag: "Once", cycle: chosen },
            ),
        }),
      ),
  };
  const recurring = value?._tag === "Recurring" ? { ...cell, value } : null;
  return [
    fields.select(cycle, {
      label: own.cycle,
      options: Array.map(Cycle.literals, (each) => ({ value: each, label: vocabulary.cycle[each] })),
    }),
    recurring !== null &&
      fields.amount(Form.at(recurring, "amount"), currency, { label: sales.price, hint: sales.agreedHint }),
    recurring !== null && fields.day(Form.at(recurring, "nextDue"), { label: sales.nextDue, hint: sales.nextDueHint }),
    recurring !== null &&
      fields.optionalDay(Form.at(recurring, "completesOn"), { label: own.completesOn, hint: own.completesOnHint }),
  ];
};

export const ServiceFields = <M, Whole extends object>(
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  record: Form.Cell<Written, Whole>,
  {
    currency,
    firstHint,
    hasPassword,
    isAddon,
    mayLink,
    places: { products, servers },
    serverId,
  }: {
    readonly currency: Currency;
    readonly places: ServicePlaces;
    readonly firstHint: string;
    readonly hasPassword: boolean;
    /** An add-on has the domain of its service. */
    readonly isAddon: boolean;
    /** Whether they may say for which account at a panel it stands. */
    readonly mayLink: boolean;
    /** The server that it is at already, whatever its product is for. */
    readonly serverId: ServerId | null;
  },
) => {
  const { document } = words.messages;
  const { sales, titles } = texts;
  const own = sales.service;
  const item = Form.at(record, "item");
  const panel = pipe(
    Array.findFirst(products, (each) => item.value._tag === "Product" && each.id === item.value.productId),
    Option.match({ onNone: () => null, onSome: ({ module }) => module }),
  );
  return [
    ...ItemFields(words, texts, fields, item, products),
    fields.integer(Form.at(record, "quantity"), { label: document.quantity }),
    // An account can only be at a server with the panel that its product is for.
    mayLink &&
      fields.optionalSelect(Form.at(record, "serverId"), {
        label: titles.Server,
        options: Array.map(
          Array.filter(servers, ({ id, module }) => module === panel || id === serverId),
          ({ id, name }) => ({ value: id, label: name }),
        ),
      }),
    !isAddon && fields.optionalText(Form.at(record, "domain"), { label: titles.Domain }),
    mayLink && fields.text(Form.at(record, "username"), { label: sales.username }),
    mayLink && fields.secret(Form.at(record, "password"), { label: own.storedPassword, isStored: hasPassword }),
    fields.text(Form.at(record, "ip"), { label: sales.ip }),
    fields.amount(Form.at(record, "firstAmount"), currency, { label: sales.first, hint: firstHint }),
    ...BillingFields(words, texts, fields, Form.at(record, "billing"), currency),
    WayField(fields, words, Form.at(record, "gateway")),
    fields.text(Form.at(record, "subscription"), { label: own.subscription, hint: own.subscriptionHint }),
    fields.optionalDay(Form.at(record, "endsOn"), { label: own.lastDay, hint: own.lastDayHint }),
    fields.checkbox(Form.at(record, "overdueExempt"), { label: own.overdueExempt }),
    fields.optionalDay(Form.at(record, "spareUntil"), { label: own.spareUntil, hint: own.spareUntilHint }),
    fields.area(Form.at(record, "notes"), { label: sales.notes, hint: sales.notesHint }),
  ];
};
