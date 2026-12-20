/** How someone signs in, and what makes that safer. Customers, contacts and staff have the same. */
import { Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { QrCode } from "#components/QrCode";
import { Words } from "#components/Words";
import { Confirmation, PasswordChange, TotpActivation, TotpProposal } from "#domain/Credentials";
import { minimumLength } from "#domain/Password";

interface Calls<Change, Propose, Enable, Disable> {
  readonly changePassword: Form.Sender<{ readonly payload: PasswordChange }, void, Change>;
  readonly proposeTotp: Form.Sender<{}, typeof TotpProposal.Type, Propose>;
  readonly enableTotp: Form.Sender<{ readonly payload: TotpActivation }, void, Enable>;
  readonly disableTotp: Form.Sender<{ readonly payload: typeof Confirmation.Type }, void, Disable>;
}

const none = Redacted.make("");

/** Makes it for one of the two sides, with its calls. */
export const make = <Change, Propose, Enable, Disable>(calls: Calls<Change, Propose, Enable, Disable>) => {
  const PasswordForm = Form.make("PasswordForm", {
    input: PasswordChange,
    command: calls.changePassword,
    args: (payload) => ({ payload }),
    isOnceOnly: true,
  });
  const ProposeButton = Action.make("ProposeButton", Schema.Null, { command: calls.proposeTotp, args: () => ({}) });
  const EnableForm = Form.make("EnableForm", {
    input: TotpActivation,
    command: calls.enableTotp,
    args: (payload) => ({ payload }),
  });
  const DisableForm = Form.make("DisableForm", {
    input: Confirmation,
    command: calls.disableTotp,
    args: (payload) => ({ payload }),
  });

  const Message = UiSchema.TaggedEnum({ Proposed: { proposal: TotpProposal }, Enabled: {} });

  return Html.component({
    name: "Security",
    props: Schema.Struct({ hasTotp: Schema.Boolean }),
    /** The proposal is a secret, which keeps the whole model out of what the browser remembers. */
    model: Schema.Struct({ proposal: Schema.NullOr(TotpProposal) }),
    message: Message,
    reads: { words: Words },
  }).make({
    init: () => ({ proposal: null }),
    update: {
      Proposed: (_, { proposal }) => ({ proposal }),
      Enabled: () => ({ proposal: null }),
    },
    view: (h, { proposal }) => {
      const { words } = h.reads;
      const { signIn } = words.messages.entrance;
      const { password, totp } = words.messages.entrance.security;

      const enabling = ({ secret, uri }: typeof TotpProposal.Type) =>
        h.div.class("stack").children(
          h.p(totp.scan),
          QrCode(h, { label: totp.picture, text: Redacted.value(uri) }),
          h.p(`${totp.key}: `, h.code(Redacted.value(secret))),
          h.p(totp.confirm),
          EnableForm(h, {
            props: { success: null, subject: null, initial: { secret, code: none, password: none } },
            onEmit: { Sent: () => Message.Enabled() },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.code(fields.cell("code"), { label: signIn.code }),
                fields.password(fields.cell("password"), {
                  label: password.current,
                  autocomplete: "current-password",
                }),
                fields.submit(totp.turnOn),
              );
            },
          }),
        );

      return h.div.class("stack-l stack").children(
        h.section.class("stack").children(
          h.h2(password.title),
          PasswordForm(h, {
            props: { success: password.done, subject: null, initial: { current: none, next: none } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.password(fields.cell("current"), { label: password.current, autocomplete: "current-password" }),
                fields.password(fields.cell("next"), {
                  label: password.next,
                  hint: words.messages.entrance.choose.hint(words.format.number(minimumLength)),
                  autocomplete: "new-password",
                }),
                fields.submit(password.save),
              );
            },
          }),
        ),
        h.section.class("stack").children(
          h.h2(totp.title),
          h.p(h.props.hasTotp ? totp.isOn : totp.isOff),
          h.props.hasTotp
            ? DisableForm(h, {
                props: { success: null, subject: null, initial: { password: none } },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.password(fields.cell("password"), {
                      label: password.current,
                      hint: totp.turnOffHint,
                      autocomplete: "current-password",
                    }),
                    fields.submit(totp.turnOff),
                  );
                },
              })
            : proposal === null
              ? ProposeButton(h, {
                  props: { subject: null, label: totp.start },
                  onEmit: { Done: ({ result }) => Message.Proposed({ proposal: result }) },
                })
              : enabling(proposal),
        ),
      );
    },
  });
};
