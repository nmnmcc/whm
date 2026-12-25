/** While somebody is on the phone: whether it is them, what they may do in the account, and what they have said. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Status } from "#components/Show";
import { Words } from "#components/Words";
import { contactName, CustomerView } from "#domain/Accounts";
import { NoteInput } from "#domain/CustomerNotes";
import { CustomerId, UserId } from "#domain/Ids";
import { ContactPermission } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { PinCheck } from "./PinCheck.ts";

class ListCallers extends UiHttpApi.QueryService<ListCallers>()("staff/ListCallers", {
  ...queries,
  group: "customers",
  endpoint: "contacts",
}) {}
class NoteCall extends UiHttpApi.CommandService<NoteCall>()("staff/NoteCall", {
  ...commands,
  group: "customerNotes",
  endpoint: "add",
}) {}

/** Whose call it was stands at the beginning of the note. */
const NoteForm = Form.about("CallNoteForm", Schema.Struct({ id: CustomerId, caller: Schema.String }), {
  input: Schema.Struct({ text: NoteInput.fields.text }),
  command: NoteCall,
  needs: "customers.change",
  args: ({ text }, { caller, id }) => ({ params: { id }, payload: { text: `${caller}: ${text}`, sticky: false } }),
  backTo: ({ id }) => StaffRoute.Customer.href({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Picked: { callerId: UserId } });

export const Calling = Html.component({
  name: "Calling",
  props: Schema.Struct({ customer: CustomerView.mapFields(({ id, owner }) => ({ id, owner })) }),
  model: Schema.Struct({ callerId: UserId }),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { contacts: { query: ListCallers, args: ({ props }) => ({ params: { id: props.customer.id } }) } },
})
  .make({
    init: ({ props }) => ({ callerId: props.customer.owner.id }),
    update: { Picked: (_, { callerId }) => ({ callerId }) },
    view: (h, { callerId }) => {
      const { texts, words } = h.reads;
      const { call: own, people } = texts.customers;
      const { id, owner } = h.props.customer;
      const { rights: labels, vocabulary } = words.messages;
      const self = { id: owner.id, name: owner.name, role: people.owner, permissions: ContactPermission.literals };
      return Loaded(h, words, h.queries.contacts, (contacts) => {
        // Nobody else has a PIN, or an address that is known to be theirs.
        const others = Array.flatMap(contacts, ({ rights, userId, ...contact }) =>
          userId === null
            ? []
            : [
                {
                  id: userId,
                  name: contactName(contact),
                  role: people.contact,
                  permissions: rights?.permissions ?? [],
                },
              ],
        );
        const callers = [self, ...others];
        const caller = Option.getOrElse(
          Array.findFirst(callers, (one) => one.id === callerId),
          () => self,
        );
        return h.div.class("stack stack-l").children(
          SelectField(h, words, {
            id: "caller",
            name: "caller",
            label: own.caller,
            isRequired: true,
            options: Array.map(callers, ({ id: value, name, role }) => ({
              value,
              label: `${name} · ${role}`,
            })),
            value: caller.id,
            onPick: (picked) => Message.Picked({ callerId: picked }),
          }),
          PinCheck(h, { key: `pin ${caller.id}`, props: { userId: caller.id } }),
          Part(
            h,
            { title: labels.permissions },
            h.ul
              .class("ticks ticks-wide")
              .children(
                ...Array.map(ContactPermission.literals, (permission) =>
                  h.li
                    .key(permission)
                    .children(
                      Status(
                        h,
                        Array.contains(caller.permissions, permission) ? "good" : "quiet",
                        vocabulary.contactPermission[permission],
                      ),
                    ),
                ),
              ),
          ),
          NoteForm(h, {
            key: `note ${caller.id}`,
            props: { subject: { id, caller: caller.name }, initial: { text: "" }, success: own.noted },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.area(fields.cell("text"), { label: own.note }),
                fields.finish(own.save, StaffRoute.Customer.href({ params: { id } })),
              );
            },
          }),
        );
      });
    },
  })
  .pipe(Component.provide([ListCallers.layer, NoteCall.layer]));
