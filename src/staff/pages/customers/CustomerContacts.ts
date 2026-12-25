/** The people besides the owner who may use an account. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { DetailFields, limitsIn, RightsFields, undecided } from "#components/Contact";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import * as More from "#components/More";
import { Opening } from "#components/Opening";
import { Status, Cut, Moment } from "#components/Show";
import { ContactBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { ContactForm, contactName } from "#domain/Accounts";
import { setOf } from "#domain/ContactRights";
import { ContactId, CustomerId } from "#domain/Ids";
import { ContactPermission } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";

export class ListContacts extends UiHttpApi.QueryService<ListContacts>()("staff/ListContacts", {
  ...queries,
  group: "customers",
  endpoint: "contacts",
}) {}
class AddContact extends UiHttpApi.CommandService<AddContact>()("staff/AddContact", {
  ...commands,
  group: "customers",
  endpoint: "addContact",
}) {}
class EditContact extends UiHttpApi.CommandService<EditContact>()("staff/EditContact", {
  ...commands,
  group: "customers",
  endpoint: "editContact",
}) {}
class RemoveContact extends UiHttpApi.CommandService<RemoveContact>()("staff/RemoveContact", {
  ...commands,
  group: "customers",
  endpoint: "removeContact",
}) {}
class InviteAgain extends UiHttpApi.CommandService<InviteAgain>()("staff/InviteAgain", {
  ...commands,
  group: "customers",
  endpoint: "inviteContact",
}) {}
class HandOver extends UiHttpApi.CommandService<HandOver>()("staff/HandOver", {
  ...commands,
  group: "customers",
  endpoint: "handOver",
}) {}

/** A contact is known only within the account. */
const Place = Schema.Struct({ id: CustomerId, contactId: ContactId });

const AddForm = Form.about("AddForm", CustomerId, {
  input: ContactForm,
  command: AddContact,
  needs: "customers.access",
  args: (payload, id) => ({ params: { id }, payload }),
});
const EditForm = Form.about("EditForm", Place, {
  input: ContactForm,
  command: EditContact,
  needs: "customers.access",
  args: (payload, params) => ({ params, payload }),
});
const filled = Form.filled(ContactForm);

class ChoosePayer extends UiHttpApi.CommandService<ChoosePayer>()("staff/ChoosePayer", {
  ...commands,
  group: "customers",
  endpoint: "choosePayer",
}) {}

const about = (params: typeof Place.Type) => ({ params });
const Menu = More.make("Menu", Place, {
  invite: More.doing({ command: InviteAgain, needs: "customers.access", args: about }),
  handOver: More.doing({
    command: HandOver,
    needs: "customers.access",
    args: ({ contactId, id }) => ({ params: { id }, payload: { contactId } }),
  }),
  bill: More.doing({ command: ChoosePayer, args: ({ contactId, id }) => ({ params: { id }, payload: { contactId } }) }),
  endBill: More.doing({ command: ChoosePayer, args: ({ id }) => ({ params: { id }, payload: { contactId: null } }) }),
  remove: More.doing({ command: RemoveContact, needs: "customers.access", args: about }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { CustomerContacts: address } = Router.navigable(StaffRoute);

export const CustomerContacts = Html.component({
  name: "CustomerContacts",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerContacts"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    contacts: { query: ListContacts, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: {
      Saved: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { contacts: own, fields: labels } = texts.customers;
      const { params, search } = h.props.route;

      const inputs = (form: Fields.Parts<typeof ContactForm.Encoded>) => {
        const fields = Fields.of(h, words, form);
        const { set, value } = form.whole;
        const rights = fields.cell("rights");
        return fields.form(
          fields.optionalText(fields.cell("name"), {
            label: labels.name,
            isDemanded: rights.value === null || value.address !== null,
          }),
          ...DetailFields(
            h,
            words,
            fields,
            { path: "", value, set: (details) => set({ ...value, ...details }) },
            { labels: { ...labels, copies: own.copies }, payer: null, region: visit.reading.region },
          ),
          fields.switched(rights, { label: own.canSignIn, start: undecided }, (cell) =>
            RightsFields(h, words, fields, cell, { held: ContactPermission.literals, websites: null }),
          ),
          fields.finish(common.save, StaffRoute.CustomerContacts.href({ params })),
        );
      };

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerContacts", (customer) =>
        h.div.class("stack").children(
          h.div.class("row").children(
            Opening(h, {
              props: {
                label: own.add,
                href: StaffRoute.CustomerContacts.href({ params, search: { edit: "new" } }),
                look: "main",
                needs: "customers.access",
              },
            }),
          ),
          Loaded(h, words, h.queries.contacts, (contacts) =>
            h.div.class("stack").children(
              Editing(h, search.edit, contacts, {
                adding: {
                  title: own.add,
                  form: () =>
                    AddForm(h, {
                      props: {
                        subject: customer.id,
                        initial: {
                          name: null,
                          company: "",
                          email: "",
                          phone: null,
                          address: null,
                          taxId: "",
                          language: customer.language,
                          rights: null,
                          copies: [],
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
                      props: { subject: { id: customer.id, contactId: contact.id }, initial: filled(contact) },
                      onEmit: { Sent: () => Message.Saved() },
                      view: inputs,
                    }),
                },
              }),
              Table(h, words, {
                rows: contacts,
                key: ({ id }) => id,
                empty: { add: null },
                columns: [
                  {
                    name: labels.name,
                    cell: (contact) =>
                      h.div(
                        h.a
                          .class("cut")
                          .attrs({
                            href: StaffRoute.CustomerContacts.href({ params, search: { edit: contact.id } }),
                            title: contactName(contact),
                          })
                          .children(contactName(contact)),
                        contact.name !== null && h.div.class("small faint").children(Cut(h, contact.email)),
                      ),
                  },
                  {
                    name: words.messages.rights.role,
                    cell: ({ rights }) =>
                      rights !== null &&
                      h.div(
                        words.messages.vocabulary.permissionSet[setOf(rights.permissions)],
                        h.div.class("small faint").children(Cut(h, limitsIn(words, rights))),
                      ),
                  },
                  {
                    name: own.state,
                    cell: ({ isPayer, isTwoStep, state }) =>
                      h.div
                        .class("row")
                        .children(
                          ContactBadge(h, words, state),
                          isTwoStep && Status(h, "good", own.twoStep),
                          isPayer && Status(h, "quiet", own.isPayer),
                        ),
                  },
                  {
                    name: labels.lastLogin,
                    cell: ({ lastLoginAt }) => (lastLoginAt === null ? labels.never : Moment(h, words, lastLoginAt)),
                  },
                  {
                    name: null,
                    cell: (contact) => {
                      const { address: place, id, isPayer, state, userId } = contact;
                      const name = contactName(contact);
                      return Menu(h, {
                        key: id,
                        props: {
                          subject: { id: customer.id, contactId: id },
                          label: name,
                          entries: [
                            userId !== null && {
                              label: own.person,
                              icon: "customer",
                              href: StaffRoute.User.href({ params: { id: userId } }),
                            },
                            userId !== null && {
                              name: "handOver",
                              label: own.handOver,
                              icon: "key",
                              doubt: { question: own.handOverQuestion(name), consequence: own.handOverConsequence },
                            },
                            (state === "invited" || state === "missed") && {
                              name: "invite",
                              label: own.inviteAgain,
                              icon: "send",
                              success: own.invited,
                            },
                            isPayer && { name: "endBill", label: own.endPayer, icon: "invoice" },
                            !isPayer && place !== null && { name: "bill", label: own.makePayer, icon: "invoice" },
                            {
                              name: "remove",
                              label: common.remove,
                              icon: "delete",
                              isBad: true,
                              doubt: { question: own.question(name), consequence: own.consequence },
                            },
                          ],
                        },
                      });
                    },
                  },
                ],
              }),
            ),
          ),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      ListContacts.layer,
      AddContact.layer,
      EditContact.layer,
      RemoveContact.layer,
      InviteAgain.layer,
      HandOver.layer,
      ChoosePayer.layer,
    ]),
  );
