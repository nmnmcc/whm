import { Array, Number, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CurrencyEdit, CurrencyInput, type CurrencyView, type ExchangeView } from "#domain/Currencies";
import { usualDecimals } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { CurrencyCode } from "#domain/Text";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { DefaultCurrency } from "./DefaultCurrency.ts";
import { GetSettings, GetSettingsDraft } from "./Parts.ts";
import { DraftSettings, filled, saying, SectionForm } from "./SectionForm.ts";
import { SectionHead } from "./SectionHead.ts";

const group = "setup";

class AddCurrency extends UiHttpApi.CommandService<AddCurrency>()("staff/AddCurrency", {
  ...commands,
  group,
  endpoint: "addCurrency",
}) {}
class EditCurrency extends UiHttpApi.CommandService<EditCurrency>()("staff/EditCurrency", {
  ...commands,
  group,
  endpoint: "editCurrency",
}) {}
class GetExchange extends UiHttpApi.QueryService<GetExchange>()("staff/GetExchange", {
  ...queries,
  group,
  endpoint: "exchange",
}) {}
class LookUpRates extends UiHttpApi.CommandService<LookUpRates>()("staff/LookUpRates", {
  ...commands,
  group,
  endpoint: "lookUpRates",
}) {}
class TakeRates extends UiHttpApi.CommandService<TakeRates>()("staff/TakeRates", {
  ...commands,
  group,
  endpoint: "takeRates",
}) {}
class RemoveCurrency extends UiHttpApi.CommandService<RemoveCurrency>()("staff/RemoveCurrency", {
  ...commands,
  group,
  endpoint: "removeCurrency",
}) {}

const AddForm = Form.make("AddForm", {
  input: CurrencyInput,
  command: AddCurrency,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", CurrencyCode, {
  input: CurrencyEdit,
  command: EditCurrency,
  args: (payload, code) => ({ params: { code }, payload }),
});
const blank: typeof CurrencyInput.Encoded = { code: "", decimals: 2, rate: noNumber };

const Menu = More.make("Menu", CurrencyCode, {
  remove: More.doing({ command: RemoveCurrency, needs: "settings.delete", args: (code) => ({ params: { code } }) }),
});

const LookUpButton = Action.make("LookUpButton", Schema.Null, { command: LookUpRates, args: () => ({}) });
const TakeButton = Action.make("TakeRatesButton", Schema.Null, { command: TakeRates, args: () => ({}) });

const { Currencies: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

/** What one of the default currency is worth, as exactly as somebody reads it. */
const exactly = Number.round(6);

export const Currencies = Html.component({
  name: "Currencies",
  props: Schema.Struct({ route: StaffRoute.subset(["Currencies"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    exchange: { query: GetExchange, args: () => ({}) },
    settings: { query: GetSettings, args: () => ({}) },
    draft: { query: GetSettingsDraft, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.currencies;
      const { format } = words;
      const { common, vocabulary } = words.messages;
      const { edit, standard } = h.props.route.search;
      const decimals = { label: own.decimals, hint: own.decimalsHint };
      const said = saying(texts);
      const rateText = (rate: number) => format.decimal(exactly(rate));

      const forms = (currencies: ExchangeView["currencies"], main: CurrencyView) => {
        const rate = { label: own.rate, hint: own.rateHint(main.code) };
        return Editing(
          h,
          edit,
          Array.map(currencies, (currency) => ({ id: currency.code, ...currency })),
          {
            adding: {
              title: own.add,
              form: () =>
                AddForm(h, {
                  props: { subject: null, initial: blank },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const { whole } = form;
                    return fields.form(
                      fields.text(
                        {
                          ...fields.cell("code"),
                          set: (typed) => {
                            const code = String.toUpperCase(typed);
                            // The standard knows the decimals of each currency.
                            return Schema.is(CurrencyCode)(code)
                              ? { ...whole.value, code, decimals: usualDecimals(code) }
                              : { ...whole.value, code };
                          },
                        },
                        { label: own.code, hint: own.codeHint },
                      ),
                      fields.decimal(fields.cell("rate"), rate),
                      fields.integer(fields.cell("decimals"), decimals),
                      fields.finish(common.save, StaffRoute.Currencies.href()),
                    );
                  },
                }),
            },
            changing: {
              title: own.currency,
              form: ({ code, decimals: digits, isDefault, rate: worth }) =>
                EditForm(h, {
                  props: { subject: code, initial: { decimals: digits, rate: worth } },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      h.p(h.strong(format.currency(code))),
                      !isDefault && fields.decimal(fields.cell("rate"), rate),
                      fields.integer(fields.cell("decimals"), decimals),
                      fields.finish(common.save, StaffRoute.Currencies.href()),
                    );
                  },
                }),
            },
          },
        );
      };

      const list = ({ currencies, publishedOn }: ExchangeView, main: CurrencyView) =>
        Table(h, words, {
          rows: currencies,
          key: ({ code }) => code,
          empty: { add: null },
          columns: [
            {
              name: own.currency,
              cell: ({ code }) =>
                h.a.attr("href", StaffRoute.Currencies.href({ search: { edit: code } })).children(code),
            },
            { name: setup.name, cell: ({ code }) => format.currency(code) },
            { name: titles.Customers, isNumber: true, cell: ({ customers }) => format.number(customers) },
            { name: `1 ${main.code}`, isNumber: true, cell: ({ rate }) => rateText(rate) },
            ...(publishedOn === null
              ? []
              : [
                  {
                    name: own.published(format.day(publishedOn)),
                    isNumber: true,
                    cell: ({ published }: ExchangeView["currencies"][number]) =>
                      published === null ? "–" : rateText(published),
                  },
                ]),
            {
              name: own.standard,
              cell: ({ code, isDefault }) =>
                isDefault
                  ? Status(h, "good", own.standard)
                  : Opening(h, {
                      key: code,
                      props: {
                        label: own.makeStandard,
                        href: StaffRoute.Currencies.href({ search: { standard: code } }),
                        look: "text",
                      },
                    }),
            },
            {
              name: null,
              cell: ({ code, isDefault }) =>
                !isDefault &&
                Menu(h, {
                  key: code,
                  props: {
                    subject: code,
                    label: format.currency(code),
                    entries: [
                      {
                        name: "remove",
                        label: common.remove,
                        icon: "delete",
                        isBad: true,
                        doubt: { question: catalog.question(code), consequence: catalog.consequence },
                      },
                    ],
                  },
                }),
            },
          ],
        });

      /** The products of which taking the rates would change the price, with a pair of columns for each currency. */
      const followers = ({ currencies, prices, repriced }: ExchangeView) => {
        const changing = Array.filter(currencies, ({ code }) =>
          Array.some(prices, ({ changes }) => Array.some(changes, ({ now }) => now.currency.code === code)),
        );
        const cell =
          (code: CurrencyCode, which: "next" | "now") =>
          ({ changes }: ExchangeView["prices"][number]) =>
            Option.match(
              Array.findFirst(changes, ({ now }) => now.currency.code === code),
              { onNone: () => null, onSome: (change) => format.money(change[which]) },
            );
        return (
          Array.isReadonlyArrayNonEmpty(prices) &&
          Part(
            h,
            { title: own.prices },
            Table(h, words, {
              rows: prices,
              key: ({ productId }) => productId,
              empty: { add: null },
              isFixed: true,
              columns: [
                {
                  name: own.product,
                  cell: ({ name, productId }) =>
                    h.a
                      .attr("href", StaffRoute.Product.href({ params: { id: productId } }))
                      .children(words.translate(name)),
                },
                { name: own.cycle, cell: ({ cycle }) => vocabulary.cycle[cycle] },
                ...Array.flatMap(changing, ({ code }) => [
                  { name: code, isNumber: true, cell: cell(code, "now") },
                  { name: own.next(code), isNumber: true, cell: cell(code, "next") },
                ]),
              ],
            }),
            repriced > prices.length && h.p.class("faint").children(own.more(format.count(repriced - prices.length))),
          )
        );
      };

      const changes = Option.match(AsyncResult.value(h.queries.draft), {
        onNone: () => [],
        onSome: (draft) => draft.changes,
      });
      const isLate = Option.exists(
        AsyncResult.value(h.queries.exchange),
        ({ currencies, prices }) =>
          Array.isReadonlyArrayNonEmpty(prices) ||
          Array.some(currencies, ({ published, rate }) => published !== null && published !== rate),
      );
      const needed = AsyncResult.all({ draft: h.queries.draft, settings: h.queries.settings });

      return Page(h, {
        props: { title: titles.Currencies },
        view: (page) =>
          h.section.class("stack stack-l").children(
            SectionHead(h, words, texts, {
              title: page.title(h.h1),
              section: "currencies",
              changes,
              more: [
                isLate &&
                  TakeButton(h, { props: { subject: null, label: own.take, success: own.taken, look: "main" } }),
                LookUpButton(h, { props: { subject: null, label: own.lookUp, success: own.lookedUp } }),
                Opening(h, {
                  props: {
                    label: own.add,
                    href: StaffRoute.Currencies.href({ search: { edit: "new" } }),
                    look: "side",
                    icon: "add",
                  },
                }),
              ],
            }),
            Loaded(h, words, h.queries.exchange, (exchange) => {
              const { currencies } = exchange;
              return h.div.children(
                Option.match(
                  Array.findFirst(currencies, ({ isDefault }) => isDefault),
                  {
                    onNone: () => null,
                    onSome: (main) => {
                      const next = Array.findFirst(
                        currencies,
                        ({ code, isDefault }) => code === standard && !isDefault,
                      );
                      return h.div.class("stack stack-l").children(
                        forms(currencies, main),
                        Front(h, {
                          props: {
                            title: Option.match(next, {
                              onNone: () => null,
                              onSome: ({ code }) => own.question(code),
                            }),
                            name: "standard",
                          },
                          slots: {
                            form: Option.match(next, {
                              onNone: () => null,
                              onSome: (to) => DefaultCurrency(h, { key: to.code, props: { from: main, to } }),
                            }),
                          },
                        }),
                        list(exchange, main),
                        followers(exchange),
                      );
                    },
                  },
                ),
              );
            }),
            Loaded(h, words, needed, ({ draft: { rules }, settings }) =>
              SectionForm(h, {
                props: { subject: { section: "currencies" }, initial: filled({ ...settings, ...rules }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form, "rows");
                  return fields.sheet(
                    fields.group(
                      "updates",
                      { label: own.updates },
                      fields.checkbox(fields.cell("ratesDaily"), said("ratesDaily")),
                      fields.checkbox(fields.cell("pricesFollowRates"), said("pricesFollowRates")),
                    ),
                    fields.save(isLate ? "side" : "main"),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetExchange.layer,
      GetSettings.layer,
      GetSettingsDraft.layer,
      DraftSettings.layer,
      AddCurrency.layer,
      EditCurrency.layer,
      RemoveCurrency.layer,
      LookUpRates.layer,
      TakeRates.layer,
    ]),
  );
