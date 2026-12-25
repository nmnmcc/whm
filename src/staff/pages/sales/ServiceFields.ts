/** The fields for the record of a service, whether it is new or changes. */
import { Array, Option, pipe, Struct } from "effect";
import { UiHttpApi } from "effect/ui";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { WayField } from "#components/PayMethods";
import type { Wording } from "#components/Words";
import { Cycle, isRecurring } from "#domain/Cycle";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import type { AccountChoices, ServiceEdit, ServicePlaces } from "#domain/Services";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { ItemFields } from "./ItemFields.ts";

/** The products and servers that the fields offer. */
export class ListPlaces extends UiHttpApi.QueryService<ListPlaces>()("staff/ListPlaces", {
  ...queries,
  group: "staffServices",
  endpoint: "places",
}) {}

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
  return {
    cycle: fields.select(cycle, {
      label: own.cycle,
      options: Array.map(Cycle.literals, (each) => ({ value: each, label: vocabulary.cycle[each] })),
    }),
    price:
      recurring !== null &&
      fields.amount(Form.at(recurring, "amount"), currency, { label: sales.price, hint: sales.agreedHint }),
    nextDue: recurring !== null && fields.day(Form.at(recurring, "nextDue"), { label: sales.nextDue }),
    completesOn:
      recurring !== null && fields.optionalDay(Form.at(recurring, "completesOn"), { label: own.completesOn }),
  };
};

/** Where an account is to be made, and with which package. */
interface AccountPlace {
  readonly serverId: string | null;
  readonly packageName: string | null;
}

/** The fields for that. They belong together, as each server has packages of its own. */
export const AccountPlaceFields = <M, Whole extends object>(
  { catalog, titles }: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  {
    account,
    cell,
    next,
    none,
    servers,
  }: {
    readonly cell: Form.Cell<AccountPlace, Whole>;
    /** The servers with the panel of its product. */
    readonly servers: ServicePlaces["servers"];
    readonly account: AccountChoices | null;
    /** The server that is taken if none is chosen, as far as that is known. */
    readonly next: string | null;
    /** What it is called to choose none. */
    readonly none: string;
  },
) => {
  const { packageName, serverId } = cell.value;
  const packagesAt = (id: string | null) => {
    const place = id ?? next;
    return Array.dedupe(
      Array.flatMap(servers, (server) => (place === null || server.id === place ? server.packages : [])),
    );
  };
  return {
    server: fields.optionalSelect(
      {
        ...Form.at(cell, "serverId"),
        // What the other server does not have cannot stay.
        set: (chosen) =>
          cell.set({
            serverId: chosen,
            packageName: Array.findFirst(packagesAt(chosen), (name) => name === packageName).pipe(Option.getOrNull),
          }),
      },
      {
        label: titles.Server,
        none,
        options: Array.map(servers, ({ id, isOpen, name }) => ({ value: id, label: name, isOff: !isOpen })),
      },
    ),
    /** Nothing at a panel without packages. */
    packageName:
      account !== null &&
      account.usualPackage !== null &&
      fields.optionalSelect(Form.at(cell, "packageName"), {
        label: catalog.packages.package,
        none: account.usualPackage || "–",
        options: Array.flatMap(packagesAt(serverId), (name) =>
          name === account.usualPackage ? [] : [{ value: name, label: name }],
        ),
      }),
  };
};

export const ServiceFields = <M, Whole extends object>(
  words: Wording,
  texts: StaffTexts,
  fields: Fields.Fields<M, Whole>,
  record: Form.Cell<Written, Whole>,
  {
    currency,
    isAddon,
    mayLink,
    places: { products, servers },
    stored,
  }: {
    readonly currency: Currency;
    readonly places: ServicePlaces;
    /** An add-on has the domain of its service. */
    readonly isAddon: boolean;
    /** Whether they may say for which account at a panel it stands. */
    readonly mayLink: boolean;
    /** Where it is already, whatever its product is for, and how one gets in there. A new one is nowhere. */
    readonly stored: (Pick<Written, "ip" | "serverId" | "username"> & { readonly hasPassword: boolean }) | null;
  },
) => {
  const { document } = words.messages;
  const { sales, titles } = texts;
  const own = sales.service;
  /** An account can only be at a server with the panel that its product is for. */
  const serversFor = (item: Written["item"]) => {
    const panel = pipe(
      Array.findFirst(products, ({ id }) => item._tag === "Product" && id === item.productId),
      Option.match({ onNone: () => null, onSome: ({ module }) => module }),
    );
    return Array.filter(servers, ({ id, module }) => module === panel || id === stored?.serverId);
  };
  /** An account can be on record without a server that wsctl knows. */
  const hadAccount =
    stored !== null && (stored.hasPassword || stored.serverId !== null || stored.username !== "" || stored.ip !== "");
  /** What was entered of an account goes with its server. */
  const at = (serverId: Written["serverId"], next = record.value): Written =>
    serverId === null && !hadAccount
      ? { ...Struct.omit(next, ["password"]), serverId, username: "", ip: "" }
      : { ...next, serverId };
  const { value } = record;
  const item: Form.Cell<Written["item"], Whole> = {
    ...Form.at(record, "item"),
    set: (next) => {
      const isThere = Array.some(serversFor(next), ({ id }) => id === value.serverId);
      return record.set(at(isThere ? value.serverId : null, { ...value, item: next }));
    },
  };
  const offered = serversFor(value.item);
  const isPlaced = value.serverId !== null || hadAccount;
  const mayChoose = mayLink && (isPlaced || Array.isReadonlyArrayNonEmpty(offered));
  return {
    /** What it is in the record, for whoever changes that in another way. */
    item,
    what: ItemFields(words, texts, fields, item, products),
    quantity: fields.integer(Form.at(record, "quantity"), { label: document.quantity }),
    domain: !isAddon && fields.optionalText(Form.at(record, "domain"), { label: titles.Domain }),
    /** Whether there is an account, or can be one. */
    isPlaced: mayChoose || isPlaced,
    server:
      mayChoose &&
      fields.optionalSelect(
        { ...Form.at(record, "serverId"), set: (serverId) => record.set(at(serverId)) },
        { label: titles.Server, options: Array.map(offered, ({ id, name }) => ({ value: id, label: name })) },
      ),
    username: mayLink && isPlaced && fields.text(Form.at(record, "username"), { label: sales.username }),
    password:
      mayLink &&
      isPlaced &&
      fields.secret(Form.at(record, "password"), {
        label: own.storedPassword,
        isStored: stored?.hasPassword === true,
      }),
    ip: isPlaced && fields.text(Form.at(record, "ip"), { label: sales.ip }),
    ...BillingFields(words, texts, fields, Form.at(record, "billing"), currency),
    first: fields.amount(Form.at(record, "firstAmount"), currency, { label: sales.first }),
    way: WayField(fields, words, Form.at(record, "gateway")),
    subscription: fields.text(Form.at(record, "subscription"), {
      label: own.subscription,
      hint: own.subscriptionHint,
    }),
    endsOn: fields.optionalDay(Form.at(record, "endsOn"), { label: own.lastDay, hint: own.lastDayHint }),
    spareUntil: fields.optionalDay(Form.at(record, "spareUntil"), { label: own.spareUntil }),
    notes: fields.area(Form.at(record, "notes"), { label: sales.notes }),
  };
};
