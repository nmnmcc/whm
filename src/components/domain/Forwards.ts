/** The addresses of a domain whose mail goes on to others, which are all sent together. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { ForwardsInput } from "#domain/Zone";

import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Breaking, Status } from "../Show.ts";
import { Words } from "../Words.ts";
import { OwnServers } from "./OwnServers.ts";

class GetForwards extends UiHttpApi.QueryService<GetForwards>()("registrar/GetForwards", {
  ...asked,
  endpoint: "forwards",
}) {}
class SetForwards extends UiHttpApi.CommandService<SetForwards>()("registrar/SetForwards", {
  ...told,
  endpoint: "setForwards",
}) {}

const ForwardsForm = Form.about("ForwardsForm", DomainId, {
  input: ForwardsInput,
  command: SetForwards,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ForwardsInput);

export const Forwards = Html.component({
  name: "DomainForwards",
  props: Schema.Struct({ id: DomainId, name: HostName }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { forwards: { query: GetForwards, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { id, name } = h.props;
      const { registry } = words.messages;
      const own = registry.forwards;

      return h.div.class("stack stack-l").children(
        Loaded(h, words, h.queries.forwards, ({ awaited, forwards, isServed }) =>
          h.div.class("stack stack-l").children(
            !isServed && OwnServers(h, { props: { id, name } }),
            // These come from the customer, and are not sent with the others.
            Array.isReadonlyArrayNonEmpty(awaited) &&
              h.ul.class("lines").children(
                ...Array.map(awaited, ({ mailbox, target, until }) =>
                  h.li
                    .key(`${mailbox} ${target}`)
                    .class("row-apart")
                    .children(
                      Breaking(h, `${mailbox}@${words.format.host(name)} → ${target}`),
                      Status(h, "warn", own.waits(words.format.instant(until))),
                    ),
                ),
              ),
            forwards !== null &&
              ForwardsForm(h, {
                props: { subject: id, initial: filled({ forwards }), success: own.saved },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.entries(fields.cell("forwards"), {
                      label: own.label,
                      hint: own.mailboxHint,
                      add: own.add,
                      blank: { mailbox: "", target: "" },
                      entry: (line) =>
                        h.div
                          .class("row")
                          .children(
                            fields.text(Form.at(line, "mailbox"), { label: own.mailbox(words.format.host(name)) }),
                            fields.text(Form.at(line, "target"), { label: own.target, type: "email" }),
                          ),
                    }),
                    fields.save(),
                  );
                },
              }),
          ),
        ),
      );
    },
  })
  .pipe(Component.provide([GetForwards.layer, SetForwards.layer]));
