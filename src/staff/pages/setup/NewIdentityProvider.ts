/** One more service with which customers can sign in. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { Head } from "#components/Record";
import { Words } from "#components/Words";
import { gathered } from "#domain/Completed";
import { ProviderEdit, ProviderInput } from "#domain/Identities";
import { IdentityProviderId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { IdentityProviderInputs, type Values } from "./IdentityProviderForm.ts";

class AddProvider extends UiHttpApi.CommandService<AddProvider>()("staff/AddProvider", {
  ...commands,
  group: "identityProviders",
  endpoint: "add",
}) {}

const AddForm = Form.make("AddForm", {
  input: gathered(ProviderEdit, ProviderInput),
  command: AddProvider,
  args: (payload) => ({ payload }),
});

const blank: Values = { kind: "google", name: "Google", slug: "google", issuer: null, clientId: "", enabled: true };

const Message = UiSchema.TaggedEnum({ Added: { id: IdentityProviderId } });

const { IdentityProvider: address } = Router.navigable(StaffRoute);

export const NewIdentityProvider = Html.component({
  name: "NewIdentityProvider",
  props: Schema.Struct({ route: StaffRoute.subset(["NewIdentityProvider"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    // There is the address that the service has to be told.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      return Page(h, {
        props: { title: texts.titles.NewIdentityProvider },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            AddForm(h, {
              props: { subject: null, initial: blank },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) =>
                IdentityProviderInputs(h, words, texts, form, {
                  back: StaffRoute.NewConnection.href(),
                  isStored: false,
                }),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddProvider.layer));
