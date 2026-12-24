/** Who gets copies of the answers in a ticket: contacts of the account by a press, and anybody by their address. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import type * as Form from "#components/Form";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import { contactName, type ContactView } from "#domain/Accounts";
import { maxCopies, type TicketCopy } from "#domain/Support";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

export const CopyFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  fields: Fields<M, Whole>,
  cell: Form.Cell<ReadonlyArray<string>, Whole>,
  contacts: ReadonlyArray<ContactView>,
  /** Who gets them so far. */
  named: ReadonlyArray<TicketCopy>,
) => {
  const { format } = words;
  const { copies: own } = texts.support.ticket;
  const isContact = (copy: string) => Array.some(contacts, ({ email }) => email === copy);
  const offered: ReadonlyArray<TicketCopy> = [
    ...Array.map(contacts, (contact) => ({
      email: contact.email,
      name: contactName(contact),
      source: "contact" as const,
    })),
    ...Array.filter(named, ({ email }) => !isContact(email)),
  ];
  return h.div.class("stack").children(
    Array.isReadonlyArrayNonEmpty(offered) &&
      Rows(h, words, {
        key: ({ email }) => email,
        rows: offered,
        columns: [
          {
            name: own.address,
            cell: ({ email, name }) =>
              fields.member(cell, email, {
                label: name ?? email,
                about: name === null || name === email ? undefined : email,
              }),
          },
          { name: own.from, cell: ({ source }) => own.sources[source] },
        ],
      }),
    fields.entries(cell, {
      label: own.addresses,
      hint: own.count(format.number(cell.value.length), format.number(maxCopies)),
      add: own.add,
      blank: "",
      isShown: (address) => !Array.some(offered, ({ email }) => email === address),
      entry: (address) => fields.text(address, { label: own.address, type: "email" }),
    }),
  );
};
