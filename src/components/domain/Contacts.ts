/** The contacts of a domain, as the registry has them and as they shall be. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { Address } from "#domain/Address";
import { DomainOutcome } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { ContactsInput, type Registrant, Role } from "#domain/Registrant";
import { HostName } from "#domain/Text";

import { WrittenAddress } from "../Address.ts";
import { type Effect, Effects } from "../Effects.ts";
import * as Fields from "../Fields.ts";
import * as Form from "../Form.ts";
import { Loaded } from "../Loaded.ts";
import { Part } from "../Record.ts";
import { RegistrantFields } from "../Registrant.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Table } from "../Table.ts";
import * as Toasts from "../Toasts.ts";
import { type Wording, Words } from "../Words.ts";
import { ChangeMany, Outcomes } from "./Outcomes.ts";

class GetContacts extends UiHttpApi.QueryService<GetContacts>()("registrar/GetContacts", {
  ...asked,
  endpoint: "contacts",
}) {}
class SetContacts extends UiHttpApi.CommandService<SetContacts>()("registrar/SetContacts", {
  ...told,
  endpoint: "setContacts",
}) {}

const Wanted = Schema.Struct({
  contacts: ContactsInput,
  /** The other domains that get the same ones. */
  also: Schema.Array(DomainId),
});

/** One domain needs fewer rights than several at once, and says by itself why it was refused. */
const Give: Form.Sender<
  typeof Wanted.Type & { readonly id: DomainId },
  ReadonlyArray<DomainOutcome> | void,
  ChangeMany | SetContacts
> = {
  success: Schema.Union([ChangeMany.success, SetContacts.success]),
  make: ({ also, contacts, id }) =>
    Array.isReadonlyArrayEmpty(also)
      ? SetContacts.make({ params: { id }, payload: contacts })
      : ChangeMany.make({ payload: { ids: [id, ...also], change: { _tag: "Contacts", contacts } } }),
};

const ContactsForm = Form.about("ContactsForm", DomainId, {
  input: Wanted,
  command: Give,
  needs: "services.commands",
  args: (wanted, id) => ({ ...wanted, id }),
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

const Message = UiSchema.TaggedEnum({ Sent: { outcomes: Schema.Array(DomainOutcome) } });

export const Contacts = Html.component({
  name: "DomainContacts",
  props: Schema.Struct({
    id: DomainId,
    /** Other domains of the same customer that can get the same contacts. */
    beside: Schema.Array(Schema.Struct({ id: DomainId, name: HostName })),
  }),
  /** How it went with each, if any of several was refused. */
  model: Schema.Struct({ outcomes: Schema.Array(DomainOutcome) }),
  message: Message,
  reads: { words: Words },
  queries: { contacts: { query: GetContacts, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => ({ outcomes: [] }),
    update: {
      Sent: ($, { outcomes }) =>
        Array.some(outcomes, ({ refused }) => refused !== null)
          ? { outcomes }
          : $.set({ outcomes: [] }).send(ToastProvider, Toasts.told($.reads.words.messages.registry.contacts.saved)),
    },
    view: (h, { outcomes }) => {
      const { words } = h.reads;
      const { beside, id } = h.props;
      const { registry } = words.messages;
      const own = registry.contacts;
      return Loaded(h, words, h.queries.contacts, ({ contacts, hasOthers }) =>
        ContactsForm(h, {
          props: { subject: id, initial: { contacts, also: [] }, success: null },
          onEmit: { Sent: ({ result }) => Message.Sent({ outcomes: result ?? [] }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const wanted = fields.cell("contacts");
            const { registrant } = wanted.value;
            const before = form.known.contacts.registrant;
            const effects = consequencesOf(words, before, registrant);
            return fields.beside(
              h.div.class("form form-sheet form-pairs").children(
                fields.group(
                  "who",
                  { label: own.role.registrant },
                  RegistrantFields(h, words, fields, Form.at(wanted, "registrant")),
                ),
                hasOthers &&
                  fields.group(
                    "others",
                    { label: own.others },
                    ...Array.map(others, (role) => {
                      const cell = Form.at(wanted, role);
                      return fields.checkbox(
                        {
                          path: `${cell.path}.isOther`,
                          value: cell.value !== null,
                          set: (isOther) => cell.set(isOther ? registrant : null),
                        },
                        { label: own.other[role] },
                      );
                    }),
                  ),
                ...Array.map(others, (role) => {
                  const cell = Form.at(wanted, role);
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
              ),
              h.aside.class("stack stack-l sum").children(
                h.div.attr("role", "status").children(outcomes.length > 0 && Outcomes(h, words, outcomes)),
                Differences(h, words, before, registrant),
                beside.length > 0 &&
                  h.div
                    .class("card")
                    .children(
                      fields.group(
                        "also",
                        { label: own.also },
                        ...Array.map(beside, (other) =>
                          fields.member(fields.cell("also"), other.id, { label: words.format.host(other.name) }),
                        ),
                      ),
                    ),
                Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
                // In a narrow window all of this stands below the fields, and is to be read before.
                fields.save(),
              ),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetContacts.layer, SetContacts.layer, ChangeMany.layer]));
