/** Whoever has forgotten their password gets a link with which to choose another, unless the operator has none sent. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Page } from "#components/Page";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { ResetRequest } from "#domain/Credentials";

import { StaffRoute } from "../../routes.ts";
import { Visit } from "../../Visit.ts";

class AskForReset extends UiHttpApi.CommandService<AskForReset>()("staff/AskForReset", {
  ...shared,
  group: "entrance",
  endpoint: "requestReset",
}) {}

const AddressForm = Form.make("AddressForm", {
  input: ResetRequest,
  command: AskForReset,
  args: (payload) => ({ params: { realm: "staff" } as const, payload }),
  isFleeting: true,
});

export const ForgotPassword = Html.component({
  name: "ForgotPassword",
  props: Schema.Struct({ route: StaffRoute.subset(["ForgotPassword"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { visit: Visit, words: Words },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { visit, words } = h.reads;
      const { forgotten: texts, signIn } = words.messages.entrance;
      return Page(h, {
        props: { title: texts.title },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            visit.site.staffReset
              ? AddressForm(h, {
                  props: { success: null, subject: null, initial: { email: "" } },
                  view: (form) => {
                    // It stays, as people read it again while they wait for the mail.
                    if (form.submission._tag === "Done") {
                      return h.p.class("notice notice-good").attr("role", "status").children(texts.sent);
                    }
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.text(fields.cell("email"), {
                        label: signIn.email,
                        type: "email",
                        autocomplete: "username",
                      }),
                      fields.submit(texts.send),
                    );
                  },
                })
              : h.p(words.messages.rule.reset_closed),
            h.p(h.a.attr("href", StaffRoute.SignIn.href()).children(words.messages.common.signIn)),
          ),
      });
    },
  })
  .pipe(Component.provide(AskForReset.layer));
