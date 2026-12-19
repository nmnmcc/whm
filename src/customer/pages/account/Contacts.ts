/** The people who may use the account besides its owner. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { languages } from "#components/Profile";
import { Moment } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactInput } from "#domain/Accounts";
import { ContactId } from "#domain/Ids";
import { ContactMailKind, ContactPermission } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListContacts extends UiHttpApi.QueryService<ListContacts>()("customer/ListContacts", {
  ...queries,
  group: "account",
  endpoint: "contacts",
}) {}
class AddContact extends UiHttpApi.CommandService<AddContact>()("customer/AddContact", {
  ...commands,
  group: "account",
  endpoint: "addContact",
}) {}
class EditContact extends UiHttpApi.CommandService<EditContact>()("customer/EditContact", {
  ...commands,
  group: "account",
  endpoint: "editContact",
}) {}
class RemoveContact extends UiHttpApi.CommandService<RemoveContact>()("customer/RemoveContact", {
  ...commands,
  group: "account",
  endpoint: "removeContact",
}) {}

const AddForm = Form.make("AddForm", {
  input: ContactInput,
  command: AddContact,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", ContactId, {
  input: ContactInput,
  command: EditContact,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(ContactInput);

const RemoveButton = Action.make("RemoveButton", ContactId, {
  command: RemoveContact,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Contacts: address } = Router.navigable(CustomerRoute);

export const Contacts = Html.component({
  name: "Contacts",
  props: Schema.Struct({ route: CustomerRoute.subset(["Contacts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { contacts: { query: ListContacts, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push().pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { contacts: own, profile } = texts.account;
      const { edit } = h.props.route.search;

      const inputs = (fields: Fields.Fields<typeof Message.Type, typeof ContactInput.Encoded>) =>
        fields.form(
          fields.text(fields.cell("name"), { label: profile.name }),
          fields.text(fields.cell("email"), { label: words.messages.entrance.signIn.email, type: "email" }),
          fields.optionalText(fields.cell("phone"), { label: profile.phone, hint: profile.phoneHint, type: "tel" }),
          fields.select(fields.cell("language"), { label: profile.language, options: languages }),
          fields.checkbox(fields.cell("canSignIn"), { label: own.canSignIn, hint: own.canSignInHint }),
          fields.checks(fields.cell("permissions"), {
            label: own.permissions,
            options: Array.map(ContactPermission.literals, (value) => ({
              value,
              label: vocabulary.contactPermission[value],
            })),
          }),
          fields.checks(fields.cell("copies"), {
            label: own.copies,
            options: Array.map(ContactMailKind.literals, (value) => ({ value, label: vocabulary.mailKind[value] })),
          }),
          h.div
            .class("row")
            .children(
              fields.submit(common.save),
              h.a.class("button").attr("href", CustomerRoute.Contacts.href()).children(common.cancel),
            ),
        );

      const adding = h.section.class("card stack").children(
        h.h2(own.add),
        AddForm(h, {
          props: {
            subject: null,
            initial: {
              name: "",
              email: "",
              phone: null,
              language: words.language,
              canSignIn: false,
              permissions: [],
              copies: [],
            },
          },
          onEmit: { Sent: () => Message.Saved() },
          view: (form) => inputs(Fields.of(h, words, form)),
        }),
      );

      return Page(h, {
        props: { title: texts.titles.Contacts },
        view: (page) =>
          h.section.class("stack").children(
            h.div.class("row-apart").children(
              page.title(h.h1),
              edit !== "new" &&
                h.a
                  .class("button button-primary")
                  .attr("href", CustomerRoute.Contacts.href({ search: { edit: "new" } }))
                  .children(own.add),
            ),
            h.p(own.intro),
            edit === "new" && adding,
            Loaded(h, words, h.queries.contacts, (contacts) =>
              h.div.class("stack").children(
                Option.match(
                  Array.findFirst(contacts, ({ id }) => id === edit),
                  {
                    onNone: () => null,
                    onSome: (contact) =>
                      h.section
                        .key(contact.id)
                        .class("card stack")
                        .children(
                          h.h2(own.edit),
                          EditForm(h, {
                            props: { subject: contact.id, initial: filled(contact) },
                            onEmit: { Sent: () => Message.Saved() },
                            view: (form) => inputs(Fields.of(h, words, form)),
                          }),
                        ),
                  },
                ),
                Table(h, words, {
                  rows: contacts,
                  key: ({ id }) => id,
                  columns: [
                    {
                      name: profile.name,
                      cell: ({ email, name }) => h.div(name, h.div.class("small faint").children(email)),
                    },
                    {
                      name: own.permissions,
                      cell: ({ canSignIn, permissions }) =>
                        canSignIn
                          ? words.format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]))
                          : common.none,
                    },
                    {
                      name: own.lastLogin,
                      cell: ({ lastLoginAt }) => (lastLoginAt === null ? own.never : Moment(h, words, lastLoginAt)),
                    },
                    {
                      name: null,
                      cell: ({ id, name }) =>
                        h.div.class("row").children(
                          h.a
                            .class("button button-plain")
                            .attr("href", CustomerRoute.Contacts.href({ search: { edit: id } }))
                            .children(common.edit),
                          RemoveButton(h, {
                            props: {
                              subject: id,
                              label: common.remove,
                              look: "plain",
                              doubt: { question: own.question(name), consequence: own.consequence },
                            },
                          }),
                        ),
                    },
                  ],
                }),
              ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListContacts.layer, AddContact.layer, EditContact.layer, RemoveContact.layer]));
