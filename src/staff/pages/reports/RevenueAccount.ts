/** The account for revenue at a rate of tax that has none, so that what was booked at it can be handed over. */
import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { fitting } from "#domain/Problem";
import { Rate } from "#domain/Rate";
import { AccountNumber, BookAccounts } from "#domain/Settings";
import { CountryCode } from "#domain/Text";

import { Texts } from "../../Texts.ts";
import { GetSettings } from "../setup/Parts.ts";
import { SaveSettings } from "../setup/SectionForm.ts";

const Revenue = Schema.Struct({ rate: Rate, country: Schema.NullOr(CountryCode) });

const Input = Schema.Struct({
  account: AccountNumber,
  /** So many digits as all others have. */
  digits: Schema.Int,
  /** Others at this rate then need an account of their own. */
  isOnlyThere: Schema.Boolean,
}).check(fitting("account", "same_length", ({ account, digits }) => account.length === digits));

const AccountForm = Form.about("RevenueAccountForm", Schema.Struct({ ...Revenue.fields, accounts: BookAccounts }), {
  input: Input,
  command: SaveSettings,
  args: ({ account, isOnlyThere }, { accounts, country, rate }) => ({
    payload: {
      note: "",
      bookAccounts: {
        ...accounts,
        revenue: [...accounts.revenue, { rate, account, ...(isOnlyThere && country !== null ? { country } : {}) }],
      },
    },
  }),
});

const Finished = UiSchema.TaggedEnum({ Finished: {} });

export const RevenueAccount = Html.component({
  name: "RevenueAccount",
  props: Schema.Struct({ ...Revenue.fields, back: Schema.String }),
  model: Schema.Null,
  message: Finished,
  events: Finished,
  reads: { words: Words, texts: Texts },
  queries: { settings: { query: GetSettings, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Finished.Finished()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { books: own } = texts.reports;
      const { format } = words;
      const { back, country, rate } = h.props;
      return Loaded(h, words, h.queries.settings, ({ bookAccounts }) => {
        if (bookAccounts === null) return h.p(own.notSetUp);
        const digits = bookAccounts.receivable.length;
        return AccountForm(h, {
          props: {
            subject: { accounts: bookAccounts, country, rate },
            initial: { account: "", digits, isOnlyThere: country !== null },
          },
          onEmit: { Sent: () => Finished.Finished() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(
                country === null
                  ? own.unplaced.at(format.rate(rate))
                  : own.unplaced.from(format.country(country), format.rate(rate)),
              ),
              fields.text(fields.cell("account"), { label: own.revenue, hint: own.digits(format.count(digits)) }),
              country !== null &&
                fields.checkbox(fields.cell("isOnlyThere"), { label: own.onlyFrom(format.country(country)) }),
              fields.finish(words.messages.common.save, back),
            );
          },
        });
      });
    },
  })
  .pipe(Component.provide([GetSettings.layer, SaveSettings.layer]));
