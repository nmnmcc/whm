/** Lets somebody else into the control panel of a website for a while, and shows who has or had that. */
import { Array, Duration, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Moment, Status } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { PassId, ServiceId } from "#domain/Ids";
import { PassHours, PassInput } from "#domain/Passes";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

const group = "services";

class ListPasses extends UiHttpApi.QueryService<ListPasses>()("customer/ListPasses", {
  ...queries,
  group,
  endpoint: "passes",
}) {}
class GivePass extends UiHttpApi.CommandService<GivePass>()("customer/GivePass", {
  ...commands,
  group,
  endpoint: "givePass",
}) {}
class WithdrawPass extends UiHttpApi.CommandService<WithdrawPass>()("customer/WithdrawPass", {
  ...commands,
  group,
  endpoint: "withdrawPass",
}) {}

const PassForm = Form.about("PassForm", ServiceId, {
  input: Schema.Struct({
    ...PassInput.fields,
    /** A choice in a form is a text. */
    hours: Schema.FiniteFromString.pipe(Schema.decodeTo(PassHours)),
  }),
  command: GivePass,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
  names: ({ email }) => email,
});
const WithdrawButton = Action.make("WithdrawPassButton", Schema.Struct({ id: ServiceId, pass: PassId }), {
  command: WithdrawPass,
  args: (params) => ({ params }),
});

export const Passes = Html.component({
  name: "Passes",
  props: Schema.Struct({
    id: ServiceId,
    /** Whether whoever looks can give one now. */
    gives: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: { passes: { query: ListPasses, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { passes: own } = texts.services;
      const { from, until } = messages.common.spans;
      const { gives, id } = h.props;
      return Part(
        h,
        { title: own.title },
        gives &&
          PassForm(h, {
            props: {
              subject: id,
              initial: { email: "", hours: "24" },
              success: own.sent,
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.div.class("columns columns-s").children(
                  fields.text(fields.cell("email"), {
                    label: own.email,
                    hint: own.hint,
                    type: "email",
                  }),
                  fields.select(fields.cell("hours"), {
                    label: own.duration,
                    options: Array.map(PassHours.literals, (hours) => ({
                      value: `${hours}`,
                      label: format.duration(Duration.hours(hours)),
                    })),
                  }),
                ),
                fields.submit(own.send, "side"),
              );
            },
          }),
        Loaded(h, words, h.queries.passes, (passes) =>
          Table(h, words, {
            rows: passes,
            key: (pass) => pass.id,
            empty: { add: null },
            columns: [
              { name: own.email, cell: ({ email }) => h.b(email) },
              { name: from, cell: (pass) => Moment(h, words, pass.from) },
              { name: until, cell: (pass) => Moment(h, words, pass.until) },
              { name: own.uses, cell: ({ uses }) => format.number(uses), isNumber: true },
              {
                name: messages.common.payMethods.state,
                cell: ({ isOpen }) => (isOpen ? Status(h, "good", own.open) : Status(h, "quiet", own.over)),
              },
              {
                name: null,
                cell: ({ email, id: pass, isOpen }) =>
                  isOpen &&
                  WithdrawButton(h, {
                    key: pass,
                    props: {
                      subject: { id, pass },
                      label: own.withdraw,
                      look: "text",
                      object: email,
                      success: own.withdrawn,
                    },
                  }),
              },
            ],
          }),
        ),
      );
    },
  })
  .pipe(Component.provide([ListPasses.layer, GivePass.layer, WithdrawPass.layer]));
