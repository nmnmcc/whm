/** The money that came to the operator's own bank accounts, and beside it the invoices that it can be for. */
import { Array, Number, Option, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BriefFilter, FilterChoice, FilterText } from "#components/Filter";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Empty, Pager, Status } from "#components/Show";
import { nextOf, Table } from "#components/Table";
import { Views } from "#components/Views";
import { Words } from "#components/Words";
import { BankEntryState, type BankEntryView } from "#domain/BankEntries";
import { BankEntryId } from "#domain/Ids";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { BankMatching, SetAside, SettingAside, Targets } from "./BankMatching.ts";
import { StatementUpload } from "./StatementUpload.ts";

const group = "bank";

class ListAccounts extends UiHttpApi.QueryService<ListAccounts>()("staff/ListBankAccounts", {
  ...queries,
  group,
  endpoint: "accounts",
}) {}
class ListEntries extends UiHttpApi.QueryService<ListEntries>()("staff/ListBankEntries", {
  ...queries,
  group,
  endpoint: "entries",
}) {}
class CountEntries extends UiHttpApi.QueryService<CountEntries>()("staff/CountBankEntries", {
  ...queries,
  group,
  endpoint: "counts",
}) {}

const Message = UiSchema.TaggedEnum({
  Chosen: { ids: Schema.Array(BankEntryId) },
  Settled: {},
});

/** Whether it is in the books. What is there is put right on the page of its payment. */
const isBooked = ({ payment }: BankEntryView): boolean => payment !== null;

export const BankEntries = Html.component({
  name: "BankEntries",
  props: Schema.Struct({ route: StaffRoute.subset(["BankEntries"]) }),
  /** The money that somebody is about to match. */
  model: Schema.Struct({ chosen: Schema.Array(BankEntryId) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    accounts: { query: ListAccounts, args: () => ({}) },
    counts: { query: CountEntries, args: () => ({}) },
    entries: {
      query: ListEntries,
      args: ({ props: { route } }) => ({ query: Struct.omit(route.search, ["do", "find"]) }),
    },
  },
})
  .make({
    init: () => ({ chosen: [] }),
    update: {
      Chosen: (_, { ids }) => ({ chosen: ids }),
      Settled: () => ({ chosen: [] }),
    },
    view: (h, model) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { billing, sales, titles } = texts;
      const { bank: own } = billing;
      const { search } = h.props.route;
      const { do: doing, find, ...filter } = search;
      const mayChange = visit.may("billing.change");
      const counts = AsyncResult.value(h.queries.counts);
      const accounts = Option.getOrElse(AsyncResult.value(h.queries.accounts), Array.empty);
      const upload = StaffRoute.BankEntries.href({ search: { ...search, do: "upload" } });
      const all = Option.map(counts, (each) => Number.sumAll(Record.values(each)));
      const hasNone = Option.contains(all, 0);

      const shown = Option.match(AsyncResult.value(h.queries.entries), {
        onNone: () => [],
        onSome: Struct.get("entries"),
      });
      const chosen = Array.filter(shown, (entry) => !isBooked(entry) && Array.contains(model.chosen, entry.id));

      const tab = (state: BankEntryState | undefined, label: string, count: Option.Option<number>) => ({
        label,
        count: Option.getOrUndefined(Option.map(count, format.number)),
        isCurrent: filter.state === state,
        href: StaffRoute.BankEntries.href({
          search: { ...Struct.omit(filter, ["before", "state"]), ...(state === undefined ? {} : { state }) },
        }),
      });

      /** What became of it. The payment in the books says all the rest. */
      const stateOf = ({ payment, settlement, state }: BankEntryView) => {
        if (settlement !== null) {
          return Status(h, "good", document.moved(moduleName(settlement.gateway, words.naming), settlement.reference));
        }
        if (payment === null) return Status(h, state === "ignored" ? "quiet" : "warn", own.states[state]);
        const numbers = Array.map(payment.invoices, ({ number }) => number ?? billing.invoices.draft);
        return h.a
          .attr("href", StaffRoute.Transaction.href({ params: { id: payment.id } }))
          .children(Status(h, "good", Array.isReadonlyArrayEmpty(numbers) ? own.credit : format.list(numbers)));
      };

      const list = h.section.class("stack").children(
        h.div
          .class("row-apart")
          .children(
            h.h2(titles.BankEntries),
            ...Array.map(Array.take(accounts, 1), ({ name, readAt }) =>
              h.span.class("faint small").children(own.readAt(name, format.instant(readAt))),
            ),
          ),
        BriefFilter(
          h,
          FilterText({ label: own.search, name: "search", value: filter.search }),
          accounts.length > 1 &&
            FilterChoice({
              label: own.account,
              name: "accountId",
              value: filter.accountId,
              options: Array.map(accounts, ({ id, name }) => ({ value: id, label: name })),
            }),
        ),
        Loaded(h, words, h.queries.entries, (page) =>
          h.div.class("stack").children(
            Table(h, words, {
              rows: page.entries,
              key: Struct.get("id"),
              isNarrow: true,
              empty: { text: common.notFound, add: null },
              ...(mayChange && {
                choosing: {
                  chosen,
                  onChosen: (rows: ReadonlyArray<BankEntryView>) =>
                    Message.Chosen({ ids: Array.map(rows, Struct.get("id")) }),
                  isOff: isBooked,
                  areAlike: (one: BankEntryView, other: BankEntryView) =>
                    one.state === other.state && one.amount.currency.code === other.amount.currency.code,
                  name: ({ party, text }: BankEntryView) => (party === "" ? text : party),
                },
              }),
              columns: [
                {
                  name: document.day,
                  isShort: true,
                  cell: ({ bookedOn }) =>
                    h.time
                      .attrs({ datetime: bookedOn, title: format.day(bookedOn) })
                      .children(format.dayInShort(bookedOn)),
                },
                {
                  name: own.payer,
                  isName: true,
                  cell: ({ party, text }) => h.div(party, text !== "" && h.div.class("faint small").children(text)),
                },
                { name: sales.state, cell: stateOf },
                { name: document.amount, isNumber: true, cell: ({ amount }) => format.money(amount) },
              ],
            }),
            Pager(h, words, filter.before, nextOf(page), (more) =>
              StaffRoute.BankEntries.href({ search: { ...Struct.omit(filter, ["before"]), ...more } }),
            ),
          ),
        ),
      );

      const isToMatch = chosen[0]?.state === "open";
      const lists = h.div.class("columns columns-l matching").children(
        list,
        h.section
          .class("stack")
          .children(
            h.h2(find === undefined ? own.unpaid : own.sought),
            BriefFilter(h, FilterText({ label: billing.invoices.search, name: "find", value: find })),
          ),
        isToMatch && Array.isReadonlyArrayNonEmpty(chosen)
          ? BankMatching(h, { props: { entries: chosen, find }, onEmit: { Settled: () => Message.Settled() } })
          : Targets(h, { props: { find } }),
        !isToMatch &&
          Array.isReadonlyArrayNonEmpty(chosen) &&
          SettingAside(h, {
            props: {
              subject: { entries: Array.map(chosen, Struct.get("id")), isIgnored: false },
              label: own.reopen,
              look: "main",
              success: own.states.open,
            },
            onEmit: { Done: () => Message.Settled() },
          }),
      );

      return Page(h, {
        props: { title: titles.BankEntries },
        view: (page) =>
          h.section.class("stack").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                !hasNone &&
                  Opening(h, { props: { label: own.upload, icon: "upload", needs: "billing.change", href: upload } }),
              ],
            }),
            hasNone
              ? Empty(h, { text: own.none, add: mayChange ? { label: own.upload, href: upload, look: "main" } : null })
              : h.div
                  .class("stack")
                  .children(
                    Views(h, billing.invoices.views, [
                      tab(undefined, common.all, all),
                      ...Array.map(BankEntryState.literals, (state) =>
                        tab(state, own.states[state], Option.map(counts, Struct.get(state))),
                      ),
                    ]),
                    lists,
                  ),
            Front(h, {
              props: { title: doing === "upload" && mayChange ? own.upload : null, name: "do" },
              slots: { form: StatementUpload(h, { props: { back: StaffRoute.BankEntries.href() } }) },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListAccounts.layer, ListEntries.layer, CountEntries.layer, SetAside.layer]));
