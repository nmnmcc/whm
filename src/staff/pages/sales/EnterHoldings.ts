/** One table of what servers and registrars have and no record here knows, in which staff say whose it is. */
import { Array, DateTime, Option, pipe, Predicate, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import * as Action from "#components/Action";
import { Button } from "#components/Button";
import { Check } from "#components/Control";
import { explain } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Outcome, Submit } from "#components/Submission";
import { Rows, Table } from "#components/Table";
import { told as toastOf } from "#components/Toasts";
import { type Wording, Words } from "#components/Words";
import { Refused } from "#domain/Errors";
import { Entries, EntriesResult, type Entry, Thing, type Unentered, type UnenteredView } from "#domain/Unentered";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { moduleName } from "#localization/Cells";

import { commands, outside } from "../../Client.ts";
import { ChosenCustomer, CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class FindUnentered extends UiHttpApi.QueryService<FindUnentered>()("staff/FindUnentered", {
  ...outside,
  group: "unentered",
  endpoint: "find",
}) {}
class EnterAll extends UiHttpApi.CommandService<EnterAll>()("staff/EnterAll", {
  ...commands,
  group: "unentered",
  endpoint: "enter",
}) {}
class Hide extends UiHttpApi.CommandService<Hide>()("staff/HideUnentered", {
  ...commands,
  group: "unentered",
  endpoint: "hide",
}) {}

/** Asks all of them once more, such as after somebody has put something right there. */
const ReadAgain = Command.make("ReadUnenteredAgain", { args: {} }, () => FindUnentered.invalidate({}));

const ShowButton = Action.make("ShowUnentered", Thing, {
  command: Hide,
  args: (thing) => ({ payload: { things: [thing], isHidden: false } }),
});

const thingOf = (one: Unentered): Thing =>
  one._tag === "Account"
    ? { _tag: "Account", serverId: one.server.id, account: one.account.id }
    : { _tag: "Domain", registrar: one.registrar, name: one.name };

type Draft = (typeof Entry)["Encoded"];

const keyOf = (thing: Draft | typeof Thing.Encoded): string => {
  if (thing._tag === "Account") return `${thing.serverId} ${thing.account}`;
  return thing._tag === "Domain" ? `${thing.registrar} ${thing.name}` : "";
};

/** What is entered, each thing with whatever staff say of it. What nobody has ticked is not in it. */
const Input = Schema.Struct({ ...Struct.omit(Entries.fields, ["hidden"]), hidesOthers: Schema.Boolean });
type Whole = typeof Input.Encoded;

const EnteringForm = Form.about("EnteringForm", Schema.Array(Thing), {
  input: Input,
  command: EnterAll,
  args: ({ hidesOthers, ...payload }, all) => ({
    payload: {
      ...payload,
      hidden: hidesOthers
        ? Array.filter(all, (thing) => !Array.some(payload.entries, (entry) => keyOf(thing) === keyOf(entry)))
        : [],
    },
  }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Entered: { result: EntriesResult }, Again: {} });

const unsaid = { customerId: "", nextDue: null, price: null } as const;
const blank: Draft = { _tag: "Other", ...unsaid, productId: "", cycle: "monthly", domain: null };

/** Where something begins: with whom the server knows it, and with the product that is set up with its plan. */
const begun = (one: Unentered, products: UnenteredView["products"]): Draft => {
  if (one._tag === "Domain") return { _tag: "Domain", ...unsaid, registrar: one.registrar, name: one.name };
  const cycles = pipe(
    Array.findFirst(products, ({ id }) => id === one.productId),
    Option.match({ onNone: () => [], onSome: Struct.get("cycles") }),
  );
  return {
    _tag: "Account",
    ...unsaid,
    serverId: one.server.id,
    account: one.account.id,
    customerId: one.customer?.id ?? "",
    productId: one.productId ?? "",
    cycle: cycles[0] ?? "monthly",
  };
};

/** A product with one of its cycles, which are chosen together. */
const planKey = ({ cycle, productId }: { readonly cycle: string; readonly productId: string }) =>
  productId === "" ? "" : `${productId} ${cycle}`;

const EntryTable = <M>(
  h: Html.H<M>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  form: Fields.Parts<Whole>,
  { currency, found, products }: UnenteredView,
) => {
  const { format, messages, naming, translate } = words;
  const { vocabulary } = messages;
  const { sales, titles } = texts;
  const own = sales.unentered;
  const fields = Fields.of(h, words, form);
  const cells = Form.entriesOf(fields.cell("entries"));
  /** A number is the place of something that staff have added themselves. */
  type Row = Unentered | number;
  const { entries } = form.whole.value;
  const keyOfRow = (row: Row) => (Predicate.isNumber(row) ? `${row}` : keyOf(thingOf(row)));
  const placeOf = (row: Row) =>
    Predicate.isNumber(row)
      ? row
      : Option.getOrElse(
          Array.findFirstIndex(entries, (entry) => keyOf(entry) === keyOfRow(row)),
          () => -1,
        );
  const cellOf = (row: Row) => Array.get(cells, placeOf(row));
  const added = Array.flatMap(cells, ({ value }, index) => (value._tag === "Other" ? [index] : []));
  const rows: ReadonlyArray<Row> = [...found, ...added];

  /** What staff have added is called as its product, once that is chosen. */
  const addedAs = (place: number) =>
    pipe(
      Array.get(cells, place),
      Option.flatMap(({ value }) =>
        Array.findFirst(products, ({ id }) => value._tag === "Other" && id === value.productId),
      ),
      Option.match({ onNone: () => titles.Service, onSome: ({ name }) => translate(name) }),
    );
  const saidOf = (row: Row): readonly [name: string, more: string] => {
    if (Predicate.isNumber(row)) return [addedAs(row), ""];
    if (row._tag === "Domain") {
      return [format.host(row.name), row.expiresOn === null ? "" : own.until(format.day(row.expiresOn))];
    }
    const { domain, username } = row.account;
    return domain === null ? [username, ""] : [format.host(domain), username];
  };
  const sourceOf = (row: Row): readonly [name: string, more: string] => {
    if (Predicate.isNumber(row)) return [own.byHand, ""];
    if (row._tag === "Domain") return [moduleName(row.registrar, naming), row.isLocked === true ? own.locked : ""];
    return [row.server.name, row.account.plan === "" ? "" : own.plan(row.account.plan)];
  };
  const two = ([name, more]: readonly [name: string, more: string]) =>
    h.div.children(h.div(name), more !== "" && h.div.class("faint small").children(more));

  /** What an account can become is what its panel sets up. Anything else can become any product. */
  const plansFor = (row: Row) =>
    Array.flatMap(products, ({ cycles, id, module, name }) =>
      !Predicate.isNumber(row) && row._tag === "Account" && module !== row.server.module
        ? []
        : Array.map(cycles, (cycle) => ({ productId: id, cycle, name: translate(name) })),
    );
  const PlanField = (row: Row, cell: Form.Cell<Draft, Whole>) => {
    const { path, set, value } = cell;
    if (value._tag === "Domain") return null;
    const plans = plansFor(row);
    return fields.select(
      {
        path: `${path}.productId`,
        value: planKey(value),
        set: (key) =>
          Option.match(
            Array.findFirst(plans, (plan) => planKey(plan) === key),
            { onNone: () => form.whole.value, onSome: ({ cycle, productId }) => set({ ...value, productId, cycle }) },
          ),
      },
      {
        label: titles.Product,
        options: Array.map(plans, (plan) => ({
          value: planKey(plan),
          label: messages.common.about(plan.name, vocabulary.cycle[plan.cycle]),
        })),
      },
    );
  };

  /** What stands in the row of something that is ticked. */
  const ticked = <A>(row: Row, draw: (cell: Form.Cell<Draft, Whole>) => A): A | null =>
    Option.getOrNull(Option.map(cellOf(row), draw));
  const box = h.div.class("cell-field");

  return Table(h, words, {
    rows,
    empty: { text: own.none, add: null },
    key: keyOfRow,
    columns: [
      {
        name: own.object,
        // The box says what is entered, so that a row has nothing to fill in until it is ticked.
        cell: (row) =>
          form.control(h, `entries-${keyOfRow(row)}`, (within, tell) => {
            const [label, about] = saidOf(row);
            return Check(within, {
              label,
              about,
              isChecked: Option.isSome(cellOf(row)),
              onToggle: (isOn) =>
                tell({
                  ...form.whole.value,
                  entries: isOn
                    ? [...entries, Predicate.isNumber(row) ? blank : begun(row, products)]
                    : Array.filter(entries, (_, place) => place !== placeOf(row)),
                }),
            });
          }),
      },
      { name: own.source, cell: (row) => two(sourceOf(row)) },
      {
        name: titles.Customer,
        cell: (row) =>
          ticked(row, (cell) =>
            box.children(
              CustomerField(h, { texts, words }, form, Form.at(cell, "customerId"), { label: titles.Customer }),
            ),
          ),
      },
      { name: titles.Product, cell: (row) => ticked(row, (cell) => box.children(PlanField(row, cell))) },
      {
        name: sales.nextDue,
        cell: (row) =>
          ticked(row, (cell) => box.children(fields.optionalDay(Form.at(cell, "nextDue"), { label: sales.nextDue }))),
      },
      {
        name: sales.price,
        cell: (row) =>
          ticked(row, (cell) =>
            box.children(
              ChosenCustomer(h, {
                props: { chosen: cell.value.customerId },
                view: ({ card }) =>
                  fields.optionalAmount(
                    Form.at(cell, "price"),
                    Option.match(AsyncResult.value(card), { onNone: () => currency, onSome: Struct.get("currency") }),
                    { label: sales.price, none: own.listed },
                  ),
              }),
            ),
          ),
      },
    ],
  });
};

export const EnterHoldings = Html.component({
  name: "EnterHoldings",
  props: Schema.Struct({ route: StaffRoute.subset(["EnterHoldings"]) }),
  /** What could not be entered the last time, and why. */
  model: Schema.Struct({ left: EntriesResult.fields.left }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { all: { query: FindUnentered, args: () => ({}) } },
})
  .make({
    init: () => ({ left: [] }),
    update: {
      Entered: ($, { result: { entered, left } }) => {
        const { texts, words } = $.reads;
        return $.set({ left }).send(ToastProvider, toastOf(texts.sales.unentered.entered(words.format.count(entered))));
      },
      Again: ($) => $.run(ReadAgain.make({}).pipe(Command.asNoop)),
    },
    view: (h, { left }) => {
      const { texts, words } = h.reads;
      const { format, naming } = words;
      const { titles } = texts;
      const own = texts.sales.unentered;

      return LoadedPage(h, words, h.queries.all, (all) =>
        Page(h, {
          props: { title: titles.EnterHoldings },
          view: (page) =>
            h.div.class("stack stack-l").children(
              EnteringForm(h, {
                key: DateTime.formatIso(all.at),
                props: {
                  subject: Array.map(all.found, thingOf),
                  initial: { entries: [], isAligned: false, isMailed: false, hidesOthers: false },
                },
                onEmit: { Sent: ({ result }) => Message.Entered({ result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { entries } = form.whole.value;
                  return fields.sections(
                    h.section.class("stack").children(
                      Head(h, {
                        title: page.title(h.h1),
                        actions: [
                          Submit(
                            h,
                            own.submit(format.count(entries.length)),
                            form.submission,
                            "main",
                            Array.isReadonlyArrayEmpty(entries),
                          ),
                          Button(h, { label: own.again, icon: "renew", onPress: Message.Again() }),
                          form.control(h, "added", (within, tell) =>
                            Button(within, {
                              label: own.add,
                              icon: "add",
                              onPress: tell(Form.added(fields.cell("entries"), blank)),
                            }),
                          ),
                        ],
                      }),
                      Outcome(h, words, form.submission),
                      ...Array.map(all.silent, ({ source, trouble }) => {
                        const name = source._tag === "Server" ? source.name : moduleName(source.name, naming);
                        return h.p.key(name).class("notice notice-bad").children(`${name} · ${trouble.detail}`);
                      }),
                      Array.isReadonlyArrayNonEmpty(left) &&
                        h.div
                          .class("notice notice-bad")
                          .attr("role", "status")
                          .children(
                            h.div(own.left),
                            ...Array.map(left, ({ entry, name, ...refusal }) =>
                              h.div
                                .key(`${entry}`)
                                .children(
                                  Array.join(
                                    [...(name === "" ? [] : [name]), explain(new Refused(refusal), words)],
                                    " · ",
                                  ),
                                ),
                            ),
                          ),
                    ),
                    h.div.class("parts", "entering").children(EntryTable(h, { texts, words }, form, all)),
                    h.section
                      .class("stack")
                      .children(
                        fields.checkbox(fields.cell("isAligned"), { label: own.aligns, isSwitch: true }),
                        fields.checkbox(fields.cell("isMailed"), { label: own.mails, isSwitch: true }),
                        fields.checkbox(fields.cell("hidesOthers"), { label: own.hides, isSwitch: true }),
                      ),
                  );
                },
              }),
              Array.isReadonlyArrayNonEmpty(all.hidden) &&
                Part(
                  h,
                  { title: own.hidden },
                  Rows(h, words, {
                    rows: all.hidden,
                    key: (one) => keyOf(thingOf(one)),
                    isNarrow: true,
                    columns: [
                      {
                        name: own.object,
                        cell: (one) =>
                          one._tag === "Domain"
                            ? format.host(one.name)
                            : one.account.domain === null
                              ? one.account.username
                              : format.host(one.account.domain),
                      },
                      {
                        name: own.source,
                        cell: (one) => (one._tag === "Domain" ? moduleName(one.registrar, naming) : one.server.name),
                      },
                      {
                        name: null,
                        cell: (one) =>
                          ShowButton(h, {
                            key: keyOf(thingOf(one)),
                            props: { subject: thingOf(one), label: own.show, look: "text" },
                          }),
                      },
                    ],
                  }),
                ),
            ),
        }),
      );
    },
  })
  .pipe(Component.provide([FindUnentered.layer, EnterAll.layer, Hide.layer, customerQueries]));
