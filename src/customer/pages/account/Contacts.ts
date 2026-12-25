/** Who gets which mails of an account, to whom its invoices are written, and where everything about it is sent. */
import { Array, Effect, Option, Schema } from "effect";
import { HttpApiClientError } from "effect/http-api";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { blankAddress } from "#components/Address";
import { copiedKinds, DetailFields } from "#components/Contact";
import { Editing, Heading } from "#components/Editing";
import { changing } from "#components/Everything";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Menu as Links, MenuLink } from "#components/Menu";
import * as More from "#components/More";
import { Page } from "#components/Page";
import { Part } from "#components/Record";
import { Cut } from "#components/Show";
import { Table } from "#components/Table";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { ContactDetails, contactName, type Recipients } from "#domain/Accounts";
import { isCopied, mayRead } from "#domain/ContactRights";
import { ContactId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { AccountMailKind } from "#domain/Vocabulary";

import { commands, CustomerClient, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { RemoveContact } from "./MemberData.ts";

const group = "account";

class GetRecipients extends UiHttpApi.QueryService<GetRecipients>()("customer/GetRecipients", {
  ...queries,
  group,
  endpoint: "recipients",
}) {}
class AddContact extends UiHttpApi.CommandService<AddContact>()("customer/AddContact", {
  ...commands,
  group,
  endpoint: "addContact",
}) {}
class EditContact extends UiHttpApi.CommandService<EditContact>()("customer/EditContact", {
  ...commands,
  group,
  endpoint: "editContact",
}) {}
class ChooseCopies extends UiHttpApi.CommandService<ChooseCopies>()("customer/ChooseCopies", {
  ...commands,
  group,
  endpoint: "chooseCopies",
}) {}
class ChooseMails extends UiHttpApi.CommandService<ChooseMails>()("customer/ChooseMails", {
  ...commands,
  group: "ownership",
  endpoint: "chooseMails",
}) {}

/** The mails of a kind for the address of the account, or for a contact. */
const Copies = Schema.Struct({ contactId: Schema.NullOr(ContactId), kind: AccountMailKind });
const CopiesBox = Toggle.make(
  "CopiesBox",
  Copies,
  ({ contactId, kind }, isWanted): Command.Unmatched<unknown, Failure, ChooseCopies | ChooseMails, "Effect"> => {
    const payload = { kind, isWanted };
    return contactId === null
      ? ChooseMails.make({ payload })
      : ChooseCopies.make({ params: { id: contactId }, payload });
  },
);

const AddForm = Form.make("AddForm", {
  input: ContactDetails,
  command: AddContact,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ContactId, {
  input: ContactDetails,
  command: EditContact,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ContactDetails);

/** To whom invoices are written, which is the customer or one of the contacts, and where everything is sent. */
const Correspondence = Schema.Struct({ payer: Schema.Union([Schema.Literal("customer"), ContactId]), email: Email });

/** Changes what is no more as it was, in one step. */
class Correspond extends Command.Service<Correspond>()("customer/Correspond", {
  args: { before: Schema.toType(Correspondence), after: Schema.toType(Correspondence) },
  error: Failure,
  ...changing,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      CustomerClient,
      ({ account, ownership }) =>
        ({ after: { email, payer }, before }) =>
          Effect.gen(function* () {
            if (payer !== before.payer)
              yield* account.choosePayer({ payload: { contactId: payer === "customer" ? null : payer } });
            if (email !== before.email) yield* ownership.changeEmail({ payload: { email } });
          }).pipe(HttpApiClientError.wrap),
    ),
  );
}
const CorrespondenceForm = Form.about("CorrespondenceForm", Schema.toType(Correspondence), {
  input: Correspondence,
  command: Correspond,
  args: (after, before) => ({ before, after }),
});

const about = (id: ContactId) => ({ params: { id } });
const Menu = More.make("Menu", ContactId, { remove: More.doing({ command: RemoveContact, args: about }) });

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Contacts: address } = Router.navigable(CustomerRoute);

type Contact = Recipients["contacts"][number];

/** Somebody who gets mails: a contact, or the address of the account itself, which is that of its owner. */
interface Recipient {
  readonly contact: Contact | null;
  readonly name: string;
  readonly said: string;
  readonly copies: ReadonlyArray<AccountMailKind>;
}

export const Contacts = Html.component({
  name: "Contacts",
  props: Schema.Struct({ route: CustomerRoute.subset(["Contacts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { recipients: { query: GetRecipients, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, rights, vocabulary } = words.messages;
      const { contacts: own, owner: handing, profile } = texts.account;
      const { edit } = h.props.route.search;
      const { session } = visit;
      const isOwner = session?.as._tag === "Owner";
      const mayBill = session !== null && mayAccess(session, "profile");

      const inputs = (form: Fields.Parts<typeof ContactDetails.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const { set, value } = form.whole;
        const payer = {
          ...fields.cell("isPayer"),
          // Nobody writes an invoice to somebody without an address.
          set: (isPayer: boolean) =>
            set({
              ...value,
              isPayer,
              address: isPayer ? (value.address ?? blankAddress(visit.reading.region)) : value.address,
            }),
        };
        return fields.form(
          fields.text(fields.cell("name"), { label: own.name }),
          ...DetailFields(
            h,
            words,
            fields,
            { path: "", value, set: (details) => set({ ...value, ...details }) },
            {
              labels: { ...profile, copies: own.kinds },
              payer: mayBill ? { cell: payer, label: own.isPayer } : null,
              region: visit.reading.region,
            },
          ),
          fields.finish(common.save, CustomerRoute.Contacts.href()),
        );
      };

      const recipients = ({ account, contacts }: Recipients): Array.NonEmptyReadonlyArray<Recipient> => [
        { ...account, contact: null, said: `${account.email} · ${rights.owner}` },
        ...Array.map(contacts, (contact) => ({
          contact,
          name: contactName(contact),
          said: `${contact.email} · ${contact.state === "copies" ? own.contact : own.member}`,
          copies: contact.copies,
        })),
      ];

      /** Whether the mails of a kind go to somebody. What nobody else gets goes to the account, and says so. */
      const copy = (
        { account, contacts, held }: Recipients,
        kind: AccountMailKind,
        { contact, copies, name }: Recipient,
      ) => {
        const isOn = Array.contains(copies, kind);
        const told = vocabulary.mailKind[kind];
        const isKept = contact === null && Array.contains(account.kept, kind);
        const isElsewhere = Array.some(contacts, (other) => Array.contains(other.copies, kind));
        const mayChange =
          contact === null
            ? isOwner && !isKept
            : contact.isChangeable && (isOn || (mayRead(held, kind) && isCopied(contact.rights)(kind)));
        const id = `copies ${contact?.id ?? "account"} ${kind}`;
        return CopiesBox(h, {
          key: id,
          props: {
            subject: { contactId: contact?.id ?? null, kind },
            id,
            isOn,
            isOff: !mayChange,
            isBox: true,
            isBare: true,
            label: !isKept ? own.goesTo(told, name) : isElsewhere ? own.always(told) : own.alone(told),
            told: { on: own.gets(name, told), off: own.getsNoMore(name, told) },
          },
        });
      };

      const menu = ({ contact, name }: Recipient) =>
        contact === null
          ? isOwner &&
            Links(h, {
              props: { id: "account-menu", label: name, icon: "more" },
              slots: {
                entries: [
                  MenuLink(h, { label: texts.titles.Account, icon: "customer", href: CustomerRoute.Account.href() }),
                  MenuLink(h, {
                    label: handing.title,
                    icon: "key",
                    href: CustomerRoute.Account.href({ search: { edit: "owner" } }),
                  }),
                ],
              },
            })
          : Menu(h, {
              key: contact.id,
              props: {
                subject: contact.id,
                label: name,
                entries: [
                  contact.isChangeable && {
                    label: common.edit,
                    icon: "edit",
                    href: CustomerRoute.Contacts.href({ search: { edit: contact.id } }),
                  },
                  // Whoever gets into the account is let out of it where that is said.
                  contact.state !== "copies" && {
                    label: texts.titles.Member,
                    icon: "team",
                    href: CustomerRoute.Member.href({ params: { id: contact.id } }),
                  },
                  contact.isChangeable &&
                    contact.state === "copies" && {
                      name: "remove",
                      label: common.remove,
                      icon: "delete",
                      isBad: true,
                      doubt: { question: own.question(name), consequence: own.consequence },
                    },
                ],
              },
            });

      const correspondence = ({ account, contacts }: Recipients) => {
        const payer = Array.findFirst(contacts, ({ isPayer }) => isPayer);
        const known = {
          payer: Option.match(payer, { onNone: () => "customer" as const, onSome: ({ id }) => id }),
          email: account.email,
        };
        return Part(
          h,
          { title: own.correspondence },
          CorrespondenceForm(h, {
            props: { subject: known, initial: known, success: own.saved },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                h.div.class("form-pairs").children(
                  h.div.class("stack").children(
                    fields.select(fields.cell("payer"), {
                      label: own.isPayer,
                      options: [
                        { value: "customer", label: account.name },
                        ...Array.flatMap(contacts, (contact) =>
                          contact.address === null ? [] : [{ value: contact.id, label: contactName(contact) }],
                        ),
                      ],
                    }),
                    isOwner && fields.text(fields.cell("email"), { label: own.email, type: "email" }),
                  ),
                ),
                fields.save("side"),
              );
            },
          }),
        );
      };

      return Page(h, {
        props: { title: texts.titles.Contacts },
        view: (page) =>
          h.section.class("stack").children(
            Heading(h, page.title(h.h1), {
              label: own.add,
              href: CustomerRoute.Contacts.href({ search: { edit: "new" } }),
            }),
            Loaded(h, words, h.queries.recipients, (found) =>
              h.div.class("stack stack-l").children(
                Editing(h, edit, found.contacts, {
                  adding: {
                    title: own.add,
                    form: () =>
                      AddForm(h, {
                        props: {
                          subject: null,
                          initial: {
                            name: "",
                            company: "",
                            email: "",
                            phone: null,
                            address: null,
                            taxId: "",
                            language: words.language,
                            copies: [],
                            isPayer: false,
                          },
                        },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                  changing: {
                    title: own.edit,
                    form: (contact) =>
                      EditForm(h, {
                        props: { subject: contact.id, initial: filled({ ...contact, name: contact.name ?? "" }) },
                        onEmit: { Sent: () => Message.Saved() },
                        view: inputs,
                      }),
                  },
                }),
                Table(h, words, {
                  rows: recipients(found),
                  key: ({ contact }) => contact?.id ?? "account",
                  columns: [
                    {
                      name: own.recipient,
                      cell: ({ name, said }) =>
                        h.div(
                          h.strong.class("cut").attr("title", name).children(name),
                          h.div.class("small faint").children(Cut(h, said)),
                        ),
                    },
                    ...Array.map(copiedKinds, (kind) => ({
                      name: vocabulary.mailKind[kind],
                      isBox: true,
                      cell: (recipient: Recipient) => copy(found, kind, recipient),
                    })),
                    { name: null, cell: menu },
                  ],
                }),
                mayBill && h.div.class("narrow").children(correspondence(found)),
              ),
            ),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      GetRecipients.layer,
      AddContact.layer,
      EditContact.layer,
      RemoveContact.layer,
      ChooseCopies.layer,
      ChooseMails.layer,
      Correspond.layer,
    ]),
  );
