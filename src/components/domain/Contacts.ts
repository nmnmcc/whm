/** The contacts of a domain, as the registry has them and as they shall be. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Address } from "#domain/Address";
import { DomainId } from "#domain/Ids";
import { ContactsInput, type Registrant, Role } from "#domain/Registrant";

import { WrittenAddress } from "../Address.ts";
import { type Effect, Effects } from "../Effects.ts";
import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { Part } from "../Record.ts";
import { RegistrantFields } from "../Registrant.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Table } from "../Table.ts";
import { type Wording, Words } from "../Words.ts";

class GetContacts extends UiHttpApi.QueryService<GetContacts>()("registrar/GetContacts", {
  ...asked,
  endpoint: "contacts",
}) {}
class SetContacts extends UiHttpApi.CommandService<SetContacts>()("registrar/SetContacts", {
  ...told,
  endpoint: "setContacts",
}) {}

const ContactsForm = Form.about("ContactsForm", DomainId, {
  input: ContactsInput,
  command: SetContacts,
  needs: "services.commands",
  args: (payload, id) => ({ params: { id }, payload }),
});

const others = Role.pick(["admin", "tech", "billing"]).literals;

type Written = typeof Registrant.Encoded;

/** Who it is to a registry. A change of these is one of the person, whatever became of the rest. */
const identity = ["givenName", "familyName", "organization", "email"] as const;
const parts = [...identity, "phone", "address"] as const;

const addressOf = Schema.decodeUnknownOption(Address);

/** What will be different, as it was and as it shall be. */
const Differences = <M>(h: Html.H<M>, words: Wording, before: Written, after: Written) => {
  const { common, registry } = words.messages;
  const { changes: own } = registry.contacts;
  const changed = Array.filter(parts, (part) => !Equal.equals(before[part], after[part]));
  const saidOf = (contact: Written, part: (typeof parts)[number]) =>
    part === "address"
      ? Option.match(addressOf(contact.address), {
          onNone: () => "–",
          onSome: (address) => WrittenAddress(h, { props: { address, names: [] } }),
        })
      : contact[part] || "–";
  return Part(
    h,
    { title: own.title },
    Table(h, words, {
      rows: changed,
      key: (part) => part,
      empty: { add: null },
      columns: [
        { name: own.field, cell: (part) => (part === "address" ? common.address : registry.person[part]) },
        { name: own.before, cell: (part) => saidOf(before, part) },
        { name: own.after, cell: (part) => saidOf(after, part) },
      ],
    }),
  );
};

/** What registries may do before they take somebody else, at the address that they know and at the new one. */
const consequencesOf = ({ messages }: Wording, before: Written, after: Written): ReadonlyArray<Effect> => {
  const { effects: own } = messages.registry.contacts;
  return Equal.equals(Struct.pick(before, identity), Struct.pick(after, identity))
    ? []
    : [
        ...Array.map(Array.dedupe([before.email, after.email]), (email) => ({
          icon: "mail" as const,
          name: own.consent,
          end: email,
        })),
        { icon: "lock", name: own.lock, end: own.lockedFor },
      ];
};

export const Contacts = Html.component({
  name: "DomainContacts",
  props: Schema.Struct({ id: DomainId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { contacts: { query: GetContacts, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { registry } = words.messages;
      const own = registry.contacts;
      return Loaded(h, words, h.queries.contacts, ({ contacts, hasOthers }) =>
        ContactsForm(h, {
          props: { subject: h.props.id, initial: contacts, success: own.saved },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { registrant } = form.whole.value;
            const effects = consequencesOf(words, form.known.registrant, registrant);
            return fields.beside(
              h.div.class("form form-sheet form-pairs").children(
                fields.group(
                  "who",
                  { label: own.role.registrant },
                  RegistrantFields(h, words, fields, fields.cell("registrant")),
                ),
                hasOthers &&
                  fields.group(
                    "others",
                    { label: own.others },
                    ...Array.map(others, (role) => {
                      const cell = fields.cell(role);
                      return fields.checkbox(
                        {
                          path: `${role}.isOther`,
                          value: cell.value !== null,
                          set: (isOther) => cell.set(isOther ? registrant : null),
                        },
                        { label: own.other[role] },
                      );
                    }),
                  ),
                ...Array.map(others, (role) => {
                  const cell = fields.cell(role);
                  const contact = cell.value;
                  return (
                    contact !== null &&
                    fields.group(
                      `${role}.who`,
                      { label: own.role[role] },
                      RegistrantFields(h, words, fields, { ...cell, value: contact }),
                    )
                  );
                }),
                fields.save(),
              ),
              h.aside
                .class("stack stack-l")
                .children(
                  Differences(h, words, form.known.registrant, registrant),
                  Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
                ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetContacts.layer, SetContacts.layer]));
