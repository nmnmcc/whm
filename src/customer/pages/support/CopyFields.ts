/** Who gets copies of the answers in a ticket: contacts of the account by a press, and anybody by their address. */
import { Array, Predicate } from "effect";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { contactName, type ContactView } from "#domain/Accounts";
import { maxCopies } from "#domain/Support";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

export const CopyFields = <M, Whole extends object>(
  h: Html.H<M>,
  { format }: Wording,
  texts: CustomerTexts,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ReadonlyArray<string>, Whole>,
  contacts: ReadonlyArray<ContactView>,
) => {
  const { copies: own } = texts.support.ticket;
  const isContact = (copy: string) => Array.some(contacts, ({ email }) => email === copy);
  return h.div.class("stack").children(
    Array.isReadonlyArrayNonEmpty(contacts) &&
      fields.composed(
        { ...cell, path: "contacts" },
        { label: texts.titles.Contacts },
        ...Array.map(contacts, (contact) =>
          fields.member(cell, contact.email, {
            label: contactName(contact),
            about: contact.name === null ? undefined : contact.email,
          }),
        ),
      ),
    fields.entries(cell, {
      label: own.addresses,
      hint: own.count(format.number(cell.value.length), format.number(maxCopies)),
      add: own.add,
      blank: "",
      isShown: Predicate.not(isContact),
      entry: (address) => fields.text(address, { label: own.address, type: "email" }),
    }),
  );
};
