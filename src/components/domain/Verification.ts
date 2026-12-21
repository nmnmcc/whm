/** Whether the registrant of a domain still has to confirm something, which nobody can do for them. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { DomainId } from "#domain/Ids";

import * as Action from "../Action.ts";
import { asked, told } from "../RegistrarClient.ts";
import { Words } from "../Words.ts";

class GetVerification extends UiHttpApi.QueryService<GetVerification>()("registrar/GetVerification", {
  ...asked,
  endpoint: "verification",
}) {}
class ResendVerification extends UiHttpApi.CommandService<ResendVerification>()("registrar/ResendVerification", {
  ...told,
  endpoint: "resendVerification",
}) {}

const ResendButton = Action.make("ResendButton", DomainId, {
  command: ResendVerification,
  needs: "services.commands",
  args: (id) => ({ params: { id } }),
});

/** Says nothing where nothing is to be done, or while the registrar does not answer. */
export const Verification = Html.component({
  name: "DomainVerification",
  props: Schema.Struct({ id: DomainId, email: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: { verification: { query: GetVerification, args: ({ props: { id } }) => ({ params: { id } }) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { verification: own } = h.reads.words.messages.registry;
      const { email, id } = h.props;
      const { isChanging, isVerified } = Option.getOrElse(AsyncResult.value(h.queries.verification), () => ({
        isChanging: false,
        isVerified: null,
      }));
      return h.div
        .attr("role", "status")
        .children(
          (isChanging || isVerified === false) &&
            h.div
              .class("notice notice-warn row")
              .children(
                h.p(isChanging ? own.changing : own.waiting(email)),
                ResendButton(h, { props: { subject: id, label: own.resend, success: own.sent } }),
              ),
        );
    },
  })
  .pipe(Component.provide([GetVerification.layer, ResendVerification.layer]));
