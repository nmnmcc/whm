/** Makes one account of two: which of them remains, whose words count where they say different things, and what comes of it. */
import { Array, Number, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { keptText } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day } from "#components/Show";
import { Finish } from "#components/Submission";
import { Rows, Table } from "#components/Table";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { FieldKey } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { endonyms } from "#domain/Language";
import {
  type AccountComparison,
  AccountMerger,
  answersApart,
  type ComparedAccount,
  factsApart,
  type MergerFact,
  type MergerSide,
} from "#domain/Mergers";
import type { Money } from "#domain/Money";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { CustomerLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { productsIn } from "./Holdings.ts";

/** Asked only once, as one of the two is gone when they are one. */
class CompareCustomers extends UiHttpApi.QueryService<CompareCustomers>()("staff/CompareCustomers", {
  ...queries,
  tags: [],
  group: "customers",
  endpoint: "compare",
}) {}
class ForeseeMerger extends UiHttpApi.QueryService<ForeseeMerger>()("staff/ForeseeMerger", {
  ...queries,
  tags: [],
  group: "customers",
  endpoint: "foreseeMerger",
}) {}
class Merge extends UiHttpApi.CommandService<Merge>()("staff/MergeCustomers", {
  ...commands,
  group: "customers",
  endpoint: "merge",
}) {}

/** Both accounts are chosen here, as whoever has found two of them may have begun with the wrong one. */
const Two = Schema.Struct({ id: CustomerId, ...AccountMerger.fields });
type Values = typeof Two.Encoded;

const MergeForm = Form.make("MergeCustomersForm", {
  input: Two,
  command: Merge,
  needs: "customers.delete",
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
  backTo: (_, remaining) => StaffRoute.Customer.href({ params: { id: remaining } }),
  isOnceOnly: true,
});

const chosen = Schema.decodeUnknownOption(Schema.Struct({ id: CustomerId, otherId: CustomerId }));

/** The two that were chosen, as they are beside each other. */
const Compared = Html.component({
  name: "ComparedCustomers",
  /** A form holds an empty text as long as nobody is chosen. */
  props: Schema.Struct({ id: Schema.String, otherId: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    both: {
      query: CompareCustomers,
      args: ({ props }) => Option.getOrUndefined(Option.map(chosen(props), (params) => ({ params }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ both: p.queries.both }),
});

const MergerEffects = Html.component({
  name: "MergerEffects",
  props: Schema.Struct({ id: CustomerId, merger: AccountMerger }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeMerger,
      args: ({ props: { id, merger } }) => ({ params: { id }, payload: merger }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide([ForeseeMerger.layer]));

const read = Schema.decodeUnknownOption(Two);
const sides: ReadonlyArray<MergerSide> = ["this", "other"];
const currencyOf = ({ customer }: ComparedAccount): string => customer.currency;
const invoicesOf = ({ totals: { money } }: ComparedAccount) =>
  money && Number.sumAll(Array.map(money.invoices, Struct.get("count")));

export const MergeCustomers = Html.component({
  name: "MergeCustomers",
  props: Schema.Struct({ route: StaffRoute.subset(["MergeCustomers"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { customers, titles } = texts;
      const { fields: labels, merge: own } = customers;
      const { common } = messages;
      const { params, search } = h.props.route;
      const back = StaffRoute.Customer.href({ params });

      const names: { readonly [Fact in MergerFact]: string } = {
        name: labels.name,
        company: labels.company,
        address: labels.address,
        phone: labels.phone,
        taxId: labels.taxId,
        email: messages.entrance.signIn.email,
        language: labels.language,
        timeZone: labels.timeZone,
        groupId: labels.group,
        marketing: labels.consents,
      };
      const factOf = (fact: MergerFact, { customer }: ComparedAccount): string => {
        const written: { readonly [Fact in MergerFact]: () => string } = {
          name: () => customer.name,
          company: () => customer.company,
          address: () => Array.join(customer.postal, ", "),
          phone: () => (customer.phone === null ? "" : format.phone(customer.phone)),
          taxId: () => customer.taxId,
          email: () => customer.email,
          language: () => endonyms[customer.language],
          timeZone: () => customer.timeZone ?? labels.timeZoneNone,
          groupId: () => customer.group?.name ?? "",
          marketing: () => messages.vocabulary.newsChoice[customer.marketing],
        };
        return written[fact]();
      };

      /** A line for what is told of both, and what it comes to. Whoever may not see it gets none. */
      const sumOf = (name: string, both: AccountComparison, of: (account: ComparedAccount) => Money | undefined) => {
        const [one, other] = [of(both.this), of(both.other)];
        if (one === undefined || other === undefined) return [];
        const after = { ...one, amount: Amount.sum(one.amount, other.amount) };
        return [{ name, this: format.money(one), other: format.money(other), after: format.money(after) }];
      };
      const countOf = (name: string, both: AccountComparison, of: (account: ComparedAccount) => number | undefined) => {
        const [one, other] = [of(both.this), of(both.other)];
        if (one === undefined || other === undefined) return [];
        return [{ name, this: format.number(one), other: format.number(other), after: format.number(one + other) }];
      };

      const counts = (both: AccountComparison) =>
        Part(
          h,
          { title: own.counts },
          Table(h, words, {
            rows: [
              ...countOf(titles.Services, both, ({ totals }) => totals.services?.all),
              ...countOf(titles.Domains, both, ({ totals }) => totals.domains?.all),
              ...countOf(titles.Invoices, both, invoicesOf),
              ...countOf(titles.Tickets, both, ({ totals }) => totals.tickets?.all),
              ...countOf(titles.CustomerMails, both, Struct.get("mails")),
              ...sumOf(customers.totals.received, both, ({ totals }) => totals.money?.received),
              ...sumOf(labels.credit, both, ({ customer }) => customer.money?.credit),
            ],
            key: ({ name }) => name,
            empty: { add: null },
            isNarrow: true,
            columns: [
              { name: own.kind, cell: ({ name }) => name },
              { name: own.this, cell: ({ this: one }) => one, isNumber: true },
              { name: own.other, cell: ({ other }) => other, isNumber: true },
              { name: own.after, cell: ({ after }) => h.strong(after), isNumber: true },
            ],
          }),
        );

      /** Two that cannot be one, with what tells whether they were meant. */
      const apart = (both: AccountComparison) => {
        const of = (account: ComparedAccount) => {
          const { createdAt, money } = account.customer;
          const invoices = invoicesOf(account);
          return {
            name: CustomerLink(h, words, visit, account.customer),
            currency: h.span.class("late").children(currencyOf(account)),
            products: account.products === undefined ? null : format.list(productsIn(words, account.products)),
            invoices: invoices === undefined ? null : format.number(invoices),
            unpaid: money === undefined ? null : format.money(money.unpaid),
            credit: money === undefined ? null : format.money(money.credit),
            since: Day(h, words, format.dayOf(createdAt)),
          };
        };
        const [one, other] = [of(both.this), of(both.other)];
        const rows = {
          name: labels.name,
          currency: labels.currency,
          products: titles.Products,
          invoices: titles.Invoices,
          unpaid: labels.unpaid,
          credit: labels.credit,
          since: labels.since,
        };
        const told = Array.filter(Struct.keys(rows), (row) => one[row] !== null);
        return Part(
          h,
          { title: own.comparison },
          Table(h, words, {
            rows: told,
            key: (row) => row,
            empty: { add: null },
            columns: [
              { name: own.fact, cell: (row) => rows[row] },
              { name: own.this, cell: (row) => one[row] },
              { name: own.other, cell: (row) => other[row] },
            ],
          }),
        );
      };

      return Page(h, {
        props: { title: titles.MergeCustomers },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            MergeForm(h, {
              props: {
                subject: null,
                initial: { id: params.id, otherId: search.other ?? "", remains: "this", facts: {}, answers: {} },
                success: own.done,
              },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const { value } = form.whole;
                const asked = Option.getOrNull(read(value));

                /** Where the two say different things: nothing is chosen until somebody does, and the one that remains is right. */
                const choices = (both: AccountComparison) => {
                  const facts = Array.map(factsApart(both), (fact) => ({
                    key: `facts.${fact}`,
                    name: names[fact],
                    texts: { this: factOf(fact, both.this), other: factOf(fact, both.other) },
                    value: value.facts[fact] ?? value.remains,
                    set: (side: MergerSide): Values => ({ ...value, facts: { ...value.facts, [fact]: side } }),
                  }));
                  const answers = Array.map(answersApart(both), (field) => {
                    const { key, name }: { readonly key: FieldKey; readonly name: typeof field.this.name } = field.this;
                    return {
                      key: `answers.${key}`,
                      name: words.translate(name),
                      texts: { this: keptText(words, field.this), other: keptText(words, field.other) },
                      value: value.answers[key] ?? value.remains,
                      set: (side: MergerSide): Values => ({ ...value, answers: { ...value.answers, [key]: side } }),
                    };
                  });
                  const which = {
                    key: "remains",
                    name: own.remains,
                    texts: { this: both.this.customer.name, other: both.other.customer.name },
                    value: value.remains,
                    set: (remains: MergerSide): Values => ({ ...value, remains }),
                  };
                  return Part(
                    h,
                    { title: own.facts },
                    form.control(h, "remains", (within, tell) =>
                      Rows(within, words, {
                        rows: [which, ...facts, ...answers],
                        key: ({ key }) => key,
                        isNarrow: true,
                        columns: [
                          { name: own.fact, cell: ({ name }) => name },
                          ...Array.map(sides, (side) => ({
                            name: own[side],
                            cell: (row: typeof which) =>
                              within.label.class("check cell-field").children(
                                within.input
                                  .attrs({
                                    type: "radio",
                                    name: form.id(row.key),
                                    value: side,
                                    "aria-label": `${row.name}, ${own[side]}: ${row.texts[side] || common.notGiven}`,
                                  })
                                  .checked(row.value === side)
                                  .on("change", () => tell(row.set(side))),
                                within.span.class("check-text").children(row.texts[side] || common.notGiven),
                              ),
                          })),
                        ],
                      }),
                    ),
                  );
                };

                return Compared(h, {
                  props: { id: value.id, otherId: value.otherId },
                  view: ({ both }) => {
                    const found = Option.getOrNull(AsyncResult.value(both));
                    const currencies =
                      found === null ? [] : Array.dedupe([currencyOf(found.this), currencyOf(found.other)]);
                    const isApart = currencies.length > 1;
                    return fields.sections(
                      h.section.class("columns").children(
                        CustomerField(h, { texts, words }, form, fields.cell("id"), { label: own.this }),
                        CustomerField(h, { texts, words }, form, fields.cell("otherId"), {
                          label: own.other,
                          refused: isApart ? own.currencies(format.list(currencies)) : undefined,
                        }),
                      ),
                      asked !== null &&
                        Loaded(h, words, both, (compared) =>
                          isApart
                            ? apart(compared)
                            : h.div
                                .class("parts")
                                .children(
                                  h.div
                                    .class("stack stack-l")
                                    .children(
                                      choices(compared),
                                      h.p.class("notice").children(own.consequence[asked.remains]),
                                      MergerEffects(h, { props: { id: asked.id, merger: Struct.omit(asked, ["id"]) } }),
                                    ),
                                  counts(compared),
                                ),
                        ),
                      // Nobody merges two accounts before both are seen. Without a second one the form says what is missing.
                      isApart || (found === null && asked !== null)
                        ? Finish(h, words, back, Button(h, { label: own.submit, look: "main", isOff: true }))
                        : fields.finish(own.submit, back),
                    );
                  },
                });
              },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([CompareCustomers.layer, Merge.layer, customerQueries]));
