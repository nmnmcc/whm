import { Array, Number, Option, Schema, String } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing, Heading } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { CurrencyEdit, CurrencyInput } from "#domain/Currencies";
import { usualDecimals } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { CurrencyCode } from "#domain/Text";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListCurrencies } from "../catalog/Parts.ts";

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
class MakeStandard extends UiHttpApi.CommandService<MakeStandard>()("staff/MakeStandard", {
  ...commands,
  group,
  endpoint: "makeStandard",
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

const args = (code: CurrencyCode) => ({ params: { code } });
const Menu = More.make("Menu", CurrencyCode, {
  standard: More.doing({ command: MakeStandard, args }),
  remove: More.doing({ command: RemoveCurrency, needs: "settings.delete", args }),
});

const TakeButton = Action.make("TakeRatesButton", Schema.Null, { command: TakeRates, args: () => ({}) });

const { Currencies: address } = Router.navigable(StaffRoute);

const Message = UiSchema.TaggedEnum({ Saved: {} });

export const Currencies = Html.component({
  name: "Currencies",
  props: Schema.Struct({ route: StaffRoute.subset(["Currencies"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { currencies: { query: ListCurrencies, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { catalog, setup, titles } = texts;
      const own = setup.currencies;
      const { format } = words;
      const { save } = words.messages.common;
      const decimals = { label: own.decimals, hint: own.decimalsHint };

      return Page(h, {
        props: { title: titles.Currencies },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Heading(
              h,
              page.title(h.h1),
              { label: own.add, href: StaffRoute.Currencies.href({ search: { edit: "new" } }) },
              setup.hub.about.Currencies,
            ),
            Loaded(h, words, h.queries.currencies, (currencies) => {
              const standard = Option.match(
                Array.findFirst(currencies, ({ isDefault }) => isDefault),
                { onNone: () => "", onSome: ({ code }) => code },
              );
              const rate = { label: own.rate, hint: own.rateHint(standard) };
              return h.div.class("stack").children(
                Editing(
                  h,
                  h.props.route.search.edit,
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
                              fields.finish(save, StaffRoute.Currencies.href()),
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
                              fields.finish(save, StaffRoute.Currencies.href()),
                            );
                          },
                        }),
                    },
                  },
                ),
                Table(h, words, {
                  rows: currencies,
                  key: ({ code }) => code,
                  empty: { add: null },
                  columns: [
                    {
                      name: own.currency,
                      cell: ({ code }) =>
                        h.a
                          .attr("href", StaffRoute.Currencies.href({ search: { edit: code } }))
                          .children(format.currency(code)),
                    },
                    { name: own.code, cell: ({ code }) => code },
                    {
                      name: own.rate,
                      isNumber: true,
                      needsName: true,
                      cell: ({ code, isDefault, rate: worth }) =>
                        isDefault
                          ? Badge(h, "good", own.standard)
                          : own.worth(standard, format.decimal(Number.round(worth, 6)), code),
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
                                name: "standard",
                                label: own.makeStandard,
                                icon: "star",
                                doubt: { question: own.question(code), consequence: own.consequence },
                              },
                              {
                                name: "remove",
                                label: words.messages.common.remove,
                                icon: "delete",
                                isBad: true,
                                doubt: { question: catalog.question(code), consequence: catalog.consequence },
                              },
                            ],
                          },
                        }),
                    },
                  ],
                }),
                currencies.length > 1 &&
                  h.div(TakeButton(h, { props: { subject: null, label: own.take, success: own.taken } })),
              );
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListCurrencies.layer,
      AddCurrency.layer,
      EditCurrency.layer,
      MakeStandard.layer,
      RemoveCurrency.layer,
      TakeRates.layer,
    ]),
  );
