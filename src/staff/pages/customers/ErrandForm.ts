/** How staff get into the account of a customer for a while: as whom, whether they may change something, how long and why. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { CustomerRoute } from "#customer/routes";
import { contactName, CustomerView } from "#domain/Accounts";
import { setOf } from "#domain/ContactRights";
import { ErrandRequest } from "#domain/Errands";
import { ContactId, CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListContacts } from "./CustomerContacts.ts";

class Act extends UiHttpApi.CommandService<Act>()("staff/ActForCustomer", {
  ...commands,
  invalidates: () => [],
  group: "customers",
  endpoint: "act",
}) {}

const Request = Form.about("ErrandRequest", CustomerId, {
  input: ErrandRequest,
  command: Act,
  needs: "customers.act",
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ GotIn: {} });

export const ErrandForm = Html.component({
  name: "ErrandForm",
  props: Schema.Struct({
    customer: CustomerView.mapFields(({ id, owner }) => ({ id, owner })),
    /** The member as whom they want to see it. Without one it is the owner. */
    as: Schema.NullOr(ContactId),
    mayChange: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { contacts: { query: ListContacts, args: ({ props }) => ({ params: { id: props.customer.id } }) } },
})
  .make({
    init: () => null,
    update: { GotIn: ($) => $.run(Leave.make({ to: CustomerRoute.Home.href() }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { as, customer, mayChange } = h.props;
      const { id, owner } = customer;
      const { errand: own } = texts.customers;
      const { rights, vocabulary } = words.messages;
      return Loaded(h, words, h.queries.contacts, (contacts) => {
        const members = Array.filter(contacts, ({ state }) => state === "member");
        const isMember = Array.some(members, (member) => member.id === as);
        return Request(h, {
          props: {
            subject: id,
            initial: { as: isMember ? as : null, mayChange, minutes: 30, reason: "" },
            success: null,
          },
          onEmit: { Sent: () => Message.GotIn() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const who = fields.cell("as");
            const access = fields.cell("mayChange");
            return fields.form(
              fields.radios(
                {
                  path: who.path,
                  value: who.value ?? "owner",
                  set: (value) => who.set(value === "owner" ? null : value),
                },
                {
                  label: own.who,
                  options: [
                    { value: "owner", label: owner.name, end: `${rights.owner} · ${rights.whole}` },
                    ...Array.map(members, (member) => ({
                      value: member.id,
                      label: contactName(member),
                      end: `${vocabulary.permissionSet[setOf(member.rights?.permissions ?? [])]} · ${member.rights?.website ?? rights.whole}`,
                    })),
                  ],
                },
              ),
              fields.radios(
                {
                  path: access.path,
                  value: access.value ? "change" : "look",
                  set: (value: "change" | "look") => access.set(value === "change"),
                },
                {
                  label: own.access,
                  options: [
                    { value: "look", label: own.readOnly },
                    { value: "change", label: own.mayChange },
                  ],
                },
              ),
              h.div
                .class("form-pairs")
                .children(
                  h.div
                    .class("stack")
                    .children(
                      fields.integer(fields.cell("minutes"), { label: own.time, unit: own.minutes }),
                      fields.text(fields.cell("reason"), { label: own.reason, hint: own.reasonHint }),
                    ),
                ),
              fields.finish(own.open, StaffRoute.Customer.href({ params: { id } })),
            );
          },
        });
      });
    },
  })
  .pipe(Component.provide([ListContacts.layer, Act.layer]));
