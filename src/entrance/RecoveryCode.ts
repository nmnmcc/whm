/** Signs in with one of the recovery codes, for whoever has nothing else at hand. */
import { Redacted, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { isRefusal } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { Realm } from "#domain/Access";
import { RecoveryCode as Code } from "#domain/Password";

import { ShowSecondStep } from "./Begun.ts";

const CodeForm = Form.about("RecoveryForm", Realm, {
  input: Schema.Struct({ code: Code }),
  command: ShowSecondStep,
  args: (payload, realm) => ({ params: { realm }, payload }),
  isFleeting: true,
  blames: (failure, whole) => (isRefusal(failure, "totp_wrong") ? Form.at(whole, "code") : null),
});

const Entered = UiSchema.TaggedEnum({ Entered: {} });

export const RecoveryCode = Html.component({
  name: "RecoveryCode",
  props: Schema.Struct({
    realm: Realm,
    /** Where the way back leads if it stands in front of a page. */
    back: Schema.NullOr(Schema.String),
  }),
  model: Schema.Null,
  message: Entered,
  events: Entered,
  reads: { words: Words },
})
  .make({
    init: () => null,
    update: { Entered: ($) => $.emit(Entered.Entered()) },
    view: (h) => {
      const { words } = h.reads;
      const { back, realm } = h.props;
      const { common, entrance } = words.messages;
      return CodeForm(h, {
        props: { success: null, subject: realm, initial: { code: Redacted.make("") } },
        onEmit: { Sent: () => Entered.Entered() },
        view: (parts) => {
          const fields = Fields.of(h, words, parts);
          return fields.form(
            fields.password(fields.cell("code"), { label: entrance.second.recoveryCode, autocomplete: "off" }),
            back === null ? fields.submit(common.signIn) : fields.finish(common.signIn, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide(ShowSecondStep.layer));
