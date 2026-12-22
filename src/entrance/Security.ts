/** How someone signs in, and what makes that safer. Customers, contacts and staff have the same. */
import { Button } from "@nmnmcc/material/Button";
import { Array, Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { QrCode } from "#components/QrCode";
import { Facts, Moment } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { PasswordChange, SignInView, TotpActivation, TotpProposal } from "#domain/Credentials";
import { PasskeyId } from "#domain/Ids";
import { PasskeyInput } from "#domain/Passkeys";
import { RecoveryCodes } from "#domain/Password";

type Codes = typeof RecoveryCodes.Type;

interface Calls<Change, Propose, Enable, Disable, Add, Remove, Renew> {
  readonly changePassword: Form.Sender<{ readonly payload: typeof PasswordChange.Type }, void, Change>;
  readonly proposeTotp: Form.Sender<{}, typeof TotpProposal.Type, Propose>;
  readonly enableTotp: Form.Sender<{ readonly payload: TotpActivation }, Codes, Enable>;
  readonly disableTotp: Form.Sender<{}, void, Disable>;
  readonly addPasskey: Form.Sender<{ readonly input: PasskeyInput }, Codes, Add>;
  readonly removePasskey: Form.Sender<{ readonly params: { readonly id: PasskeyId } }, void, Remove>;
  readonly renewCodes: Form.Sender<{}, Codes, Renew>;
}

const none = Redacted.make("");

const hasSecondStep = ({ hasTotp, passkeys }: SignInView): boolean =>
  hasTotp || Array.isReadonlyArrayNonEmpty(passkeys);

/** Says at the top of the page that someone has to set up a second step, if they were sent there for that. */
export const Demand = <M>(h: Html.H<M>, { messages: { entrance } }: Wording, signIn: SignInView) =>
  signIn.isDemanded && !hasSecondStep(signIn)
    ? h.p.class("notice notice-bad").children(entrance.security.demanded)
    : null;

/** Makes it for one of the two sides, with its calls. */
export const make = <Change, Propose, Enable, Disable, Add, Remove, Renew>(
  calls: Calls<Change, Propose, Enable, Disable, Add, Remove, Renew>,
) => {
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
  const DisableButton = Action.make("DisableButton", Schema.Null, { command: calls.disableTotp, args: () => ({}) });
  const PasskeyForm = Form.make("PasskeyForm", {
    input: PasskeyInput,
    command: calls.addPasskey,
    args: (input) => ({ input }),
    isOnceOnly: true,
  });
  const RemoveButton = Action.make("RemoveButton", PasskeyId, {
    command: calls.removePasskey,
    args: (id) => ({ params: { id } }),
  });
  const RenewButton = Action.make("RenewButton", Schema.Null, { command: calls.renewCodes, args: () => ({}) });

  const Message = UiSchema.TaggedEnum({
    Proposed: { proposal: TotpProposal },
    Enabled: { codes: RecoveryCodes },
    Told: { codes: RecoveryCodes },
    Kept: {},
  });

  return Html.component({
    name: "Security",
    props: Schema.Struct({
      signIn: SignInView,
      /** Where someone goes on who was sent here to set up a second step before anything else. */
      onward: Schema.NullOr(Schema.String),
    }),
    /** The proposal and the codes are secrets, which keeps the whole model out of what the browser remembers. */
    model: Schema.Struct({ proposal: Schema.NullOr(TotpProposal), codes: RecoveryCodes }),
    message: Message,
    reads: { words: Words },
  }).make({
    init: () => ({ proposal: null, codes: [] }),
    update: {
      Proposed: ($, { proposal }) => ({ ...$.model, proposal }),
      Enabled: (_, { codes }) => ({ proposal: null, codes }),
      // Whoever adds one more thing gets no new codes, and those from before still stand there.
      Told: ($, { codes }) => ({ ...$.model, codes: [...$.model.codes, ...codes] }),
      Kept: ($) => ({ ...$.model, codes: [] }),
    },
    view: (h, { codes: fresh, proposal }) => {
      const { words } = h.reads;
      const { onward, signIn: own } = h.props;
      const { entrance } = words.messages;
      const { choose, security } = entrance;
      const { codes, goOn, passkeys, password, ready, second, totp } = security;
      const isTwoStep = hasSecondStep(own);

      const enabling = ({ secret, uri }: typeof TotpProposal.Type) =>
        h.div.class("stack").children(
          h.p(totp.scan),
          QrCode(h, { label: totp.picture, text: Redacted.value(uri) }),
          h.p(`${totp.key}: `, h.code(Redacted.value(secret))),
          h.p(totp.confirm),
          EnableForm(h, {
            props: { success: null, subject: null, initial: { secret, code: none } },
            onEmit: { Sent: ({ result }) => Message.Enabled({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.code(fields.cell("code"), { label: entrance.signIn.code }),
                fields.submit(totp.turnOn),
              );
            },
          }),
        );

      const told = () =>
        h.section
          .class("notice notice-good stack")
          .children(
            h.h2(codes.fresh),
            h.p(codes.freshHint),
            h.ul(...Array.map(fresh, (code, index) => h.li.key(`${index}`).children(h.code(Redacted.value(code))))),
            Button(h, { label: codes.kept, color: "tonal", onPress: Message.Kept() }),
          );

      return h.div.class("stack-l stack").children(
        h.div.attr("role", "status").children(Array.isReadonlyArrayNonEmpty(fresh) && told()),
        onward !== null && isTwoStep && h.p(ready, " ", h.a.attrs({ href: onward, rel: "external" }).children(goOn)),
        h.section.class("stack").children(
          h.h2(password.title),
          PasswordForm(h, {
            props: {
              success: own.hasPassword ? password.done : choose.done,
              subject: null,
              initial: { password: none },
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.newPassword(fields.cell("password"), password.next),
                // Who came in by another service may have none yet.
                fields.submit(own.hasPassword ? password.save : choose.save),
              );
            },
          }),
        ),
        h.section.class("stack").children(
          h.h2(second.title),
          h.p(isTwoStep ? second.isOn : second.isOff),
          h.h3(totp.title),
          h.p(own.hasTotp ? totp.isOn : totp.isOff),
          own.hasTotp
            ? DisableButton(h, {
                props: {
                  subject: null,
                  label: totp.turnOff,
                  look: "bad",
                  doubt: { question: totp.question, consequence: totp.consequence },
                },
              })
            : proposal === null
              ? ProposeButton(h, {
                  props: { subject: null, label: totp.start },
                  onEmit: { Done: ({ result }) => Message.Proposed({ proposal: result }) },
                })
              : enabling(proposal),
          h.h3(passkeys.title),
          h.p(passkeys.intro),
          Array.isReadonlyArrayNonEmpty(own.passkeys) &&
            Table(h, words, {
              rows: own.passkeys,
              key: ({ id }) => id,
              columns: [
                { name: passkeys.name, cell: ({ name }) => name },
                { name: passkeys.since, cell: ({ createdAt }) => Moment(h, words, createdAt), needsName: true },
                {
                  name: passkeys.used,
                  cell: ({ lastUsedAt }) => (lastUsedAt === null ? passkeys.never : Moment(h, words, lastUsedAt)),
                  needsName: true,
                },
                {
                  name: null,
                  cell: ({ id, name }) =>
                    RemoveButton(h, {
                      key: id,
                      props: {
                        subject: id,
                        label: passkeys.remove,
                        look: "plain",
                        doubt: { question: passkeys.question(name), consequence: passkeys.consequence },
                      },
                    }),
                },
              ],
            }),
          PasskeyForm(h, {
            props: { success: passkeys.added, subject: null, initial: { name: "" } },
            onEmit: { Sent: ({ result }) => Message.Told({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: passkeys.name, hint: passkeys.nameHint }),
                fields.submit(passkeys.add),
              );
            },
          }),
        ),
        isTwoStep &&
          h.section.class("stack").children(
            h.h2(codes.title),
            h.p(codes.intro),
            Facts(h, [[codes.left, words.format.number(own.codesLeft)]]),
            RenewButton(h, {
              props: {
                subject: null,
                label: codes.renew,
                doubt: { question: codes.question, consequence: codes.consequence },
              },
              onEmit: { Done: ({ result }) => Message.Told({ codes: result }) },
            }),
          ),
      );
    },
  });
};
