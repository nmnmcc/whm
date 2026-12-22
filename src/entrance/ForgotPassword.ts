/** Whoever has forgotten their password gets a link with which to choose another. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { ResetRequest } from "#domain/Credentials";

class AskForReset extends UiHttpApi.CommandService<AskForReset>()("entrance/AskForReset", {
  ...shared,
  group: "entrance",
  endpoint: "requestReset",
}) {}

const AddressForm = Form.about("AddressForm", Realm, {
  input: ResetRequest,
  command: AskForReset,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
});

export const ForgotPassword = Html.component({
  name: "ForgotPassword",
  props: Schema.Struct({
    realm: Realm,
    signIn: Schema.String,
    /** Whether they can have a link sent by themselves. */
    isOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { words } = h.reads;
      const { forgotten: texts, signIn } = words.messages.entrance;
      return Page(h, {
        props: { title: texts.title },
        view: (page) =>
          h.section.class("entrance stack").children(
            page.title(h.h1),
            h.p(h.props.isOpen ? texts.intro : words.messages.rule.reset_closed),
            h.props.isOpen &&
              AddressForm(h, {
                props: { success: null, subject: h.props.realm, initial: { email: "" } },
                view: (form) => {
                  // It stays, as people read it again while they wait for the mail.
                  if (form.submission._tag === "Done") {
                    return h.p.class("notice notice-good").attr("role", "status").children(texts.sent);
                  }
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.text(fields.cell("email"), { label: signIn.email, type: "email", autocomplete: "username" }),
                    fields.submit(texts.send),
                  );
                },
              }),
            h.p(h.a.attr("href", h.props.signIn).children(words.messages.common.signIn)),
          ),
      });
    },
  })
  .pipe(Component.provide(AskForReset.layer));
