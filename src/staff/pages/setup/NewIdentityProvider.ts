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
import type { ProviderKind } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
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

/** Only the operator knows what one is called that is not among those that wsctl knows. */
const blank = (kind: ProviderKind, name: string): Values => ({
  kind,
  name: kind === "oidc" ? "" : name,
  slug: kind === "oidc" ? "" : kind,
  issuer: null,
  clientId: "",
  secretEndsOn: null,
});

const Message = UiSchema.TaggedEnum({ Added: { id: IdentityProviderId } });

const { IdentityProvider: address } = Router.navigable(StaffRoute);

export const NewIdentityProvider = Html.component({
  name: "NewIdentityProvider",
  props: Schema.Struct({ route: StaffRoute.subset(["NewIdentityProvider"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    // There is the address that the service has to be told before anybody is offered to sign in with it.
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { kind } = h.props.route.params;
      const service = words.messages.vocabulary.providerKind[kind];
      return Page(h, {
        props: { title: texts.titles.NewIdentityProvider },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1), about: service }),
            AddForm(h, {
              key: kind,
              props: { subject: null, initial: blank(kind, service) },
              onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
              view: (form) =>
                IdentityProviderInputs(h, words, texts, form, {
                  back: StaffRoute.NewConnection.href(),
                  isStored: false,
                  site: visit.site,
                }),
            }),
          ),
      });
    },
  })
  .pipe(Component.provide(AddProvider.layer));
