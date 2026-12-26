/** Erases a customer whose account has closed: what goes and what stays, and the name as the last word on whom it is about. */
import { Array, Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Status } from "#components/Show";
import { Finish, Submit } from "#components/Submission";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { AccountErasure } from "#domain/Accounts";
import { ErasureDay } from "#domain/Closing";
import { CustomerId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetErasure extends UiHttpApi.QueryService<GetErasure>()("staff/GetErasure", {
  ...queries,
  group: "customers",
  endpoint: "erasure",
}) {}
class EraseCustomer extends UiHttpApi.CommandService<EraseCustomer>()("staff/EraseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "erase",
}) {}
class EraseOn extends UiHttpApi.CommandService<EraseOn>()("staff/EraseCustomerOn", {
  ...commands,
  group: "customers",
  endpoint: "eraseOn",
}) {}

const EraseForm = Form.about("EraseCustomerForm", CustomerId, {
  input: AccountErasure,
  command: EraseCustomer,
  needs: "customers.delete",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo: () => StaffRoute.Customers.href(),
  isOnceOnly: true,
});

const DayForm = Form.about("ErasureDayForm", CustomerId, {
  input: ErasureDay,
  command: EraseOn,
  needs: "customers.delete",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo: (id) => StaffRoute.Customer.href({ params: { id } }),
});

export const Erasing = Html.component({
  name: "Erasing",
  props: Schema.Struct({ id: CustomerId, name: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { erasure: { query: GetErasure, args: ({ props }) => ({ params: { id: props.id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { customers, titles } = texts;
      const { erase: own } = customers;
      const { id, name } = h.props;
      return Loaded(h, words, h.queries.erasure, ({ copiesUntil, gone, kept, people }) =>
        EraseForm(h, {
          props: { subject: id, initial: { name: "", withUsers: people.length > 0 }, success: own.done },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const goes = (what: string, many: number) => ({ what, many: format.number(many), becomes: own.goes });
            const stays = (what: string, many: number) => ({ what, many: format.number(many), becomes: own.stays });
            const typed = form.whole.value.name;
            return fields.form(
              Rows(h, words, {
                rows: [
                  goes(own.person, 1 + gone.contacts),
                  goes(own.tickets, gone.tickets),
                  goes(own.mails, gone.mails),
                  goes(own.papers, gone.papers),
                  goes(titles.CustomerPayMethods, gone.payMethods),
                  goes(own.log, gone.activities),
                  ...(copiesUntil === null
                    ? []
                    : [{ what: own.copies, many: "–", becomes: own.until(format.day(copiesUntil)) }]),
                  stays(titles.Invoices, kept.invoices),
                  stays(titles.Transactions, kept.payments),
                ],
                key: ({ what }) => what,
                isNarrow: true,
                columns: [
                  { name: own.what, cell: ({ what }) => what },
                  { name: words.messages.document.quantity, cell: ({ many }) => many, isNumber: true },
                  { name: own.becomes, cell: ({ becomes }) => becomes },
                ],
              }),
              Array.isReadonlyArrayNonEmpty(people) &&
                fields.checkbox(fields.cell("withUsers"), { label: own.signIns(format.list(people)) }),
              fields.text(fields.cell("name"), { label: own.name, hint: name }),
              Status(h, "bad", own.final),
              Finish(
                h,
                words,
                StaffRoute.Customer.href({ params: { id } }),
                Submit(h, own.submit, form.submission, "bad", String.trim(typed) !== name),
                own.submit,
              ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetErasure.layer, EraseCustomer.layer]));

/** The day on which that is done by itself. */
export const ErasureOn = Html.component({
  name: "ErasureOn",
  props: Schema.Struct({ id: CustomerId, day: ErasureDay.fields.day }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { customers } = texts;
      const { day, id } = h.props;
      return DayForm(h, {
        props: { subject: id, initial: { day }, success: customers.erase.dayDone },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            fields.optionalDay(fields.cell("day"), { label: customers.closure.erasesOn }),
            fields.finish(words.messages.common.save, StaffRoute.Customer.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EraseOn.layer));
