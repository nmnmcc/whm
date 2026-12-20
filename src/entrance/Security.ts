/** How someone signs in, and what makes that safer. Customers, contacts and staff have the same. */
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
import { Confirmation, PasswordChange, SignInView, TotpActivation, TotpProposal } from "#domain/Credentials";
import type { PasskeyId } from "#domain/Ids";
import { PasskeyInput, PasskeyRemoval } from "#domain/Passkeys";
import { minimumLength, RecoveryCodes } from "#domain/Password";

interface Confirmed {
  readonly payload: typeof Confirmation.Type;
}

type Codes = typeof RecoveryCodes.Type;

interface Calls<Change, Propose, Enable, Disable, Add, Remove, Renew> {
  readonly changePassword: Form.Sender<{ readonly payload: PasswordChange }, void, Change>;
  readonly proposeTotp: Form.Sender<{}, typeof TotpProposal.Type, Propose>;
  readonly enableTotp: Form.Sender<{ readonly payload: TotpActivation }, Codes, Enable>;
  readonly disableTotp: Form.Sender<Confirmed, void, Disable>;
  readonly addPasskey: Form.Sender<{ readonly input: PasskeyInput }, Codes, Add>;
  readonly removePasskey: Form.Sender<Confirmed & { readonly params: { readonly id: PasskeyId } }, void, Remove>;
  readonly renewCodes: Form.Sender<Confirmed, Codes, Renew>;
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
  const DisableForm = Form.make("DisableForm", {
    input: Confirmation,
    command: calls.disableTotp,
    args: (payload) => ({ payload }),
  });
  const PasskeyForm = Form.make("PasskeyForm", {
    input: PasskeyInput,
    command: calls.addPasskey,
    args: (input) => ({ input }),
    isOnceOnly: true,
  });
  const RemovalForm = Form.make("RemovalForm", {
    input: PasskeyRemoval,
    command: calls.removePasskey,
    args: ({ id, password }) => ({ params: { id }, payload: { password } }),
    isOnceOnly: true,
  });
  const RenewalForm = Form.make("RenewalForm", {
    input: Confirmation,
    command: calls.renewCodes,
    args: (payload) => ({ payload }),
    isOnceOnly: true,
  });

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
      const { codes, goOn, passkeys, password, ready, second, totp } = entrance.security;
      const isTwoStep = hasSecondStep(own);

      const confirming = <Whole extends { readonly password: Redacted.Redacted }>(
        fields: ReturnType<typeof Fields.of<typeof Message.Type, Whole>>,
        hint?: string,
      ) =>
        fields.password(fields.cell("password"), { label: password.current, hint, autocomplete: "current-password" });

      const enabling = ({ secret, uri }: typeof TotpProposal.Type) =>
        h.div.class("stack").children(
          h.p(totp.scan),
          QrCode(h, { label: totp.picture, text: Redacted.value(uri) }),
          h.p(`${totp.key}: `, h.code(Redacted.value(secret))),
          h.p(totp.confirm),
          EnableForm(h, {
            props: { subject: null, initial: { secret, code: none, password: none } },
            onEmit: { Sent: ({ result }) => Message.Enabled({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.code(fields.cell("code"), { label: entrance.signIn.code }),
                confirming(fields),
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
            h.button.class("button").attr("type", "button").on("click", Message.Kept()).children(codes.kept),
          );

      return h.div.class("stack-l stack").children(
        h.div
          .class("outcome")
          .attr("role", "status")
          .children(Array.isReadonlyArrayNonEmpty(fresh) && told()),
        onward !== null && isTwoStep && h.p(ready, " ", h.a.attrs({ href: onward, rel: "external" }).children(goOn)),
        h.section.class("stack").children(
          h.h2(password.title),
          PasswordForm(h, {
            props: { subject: null, initial: { current: none, next: none } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.password(fields.cell("current"), {
                  label: password.current,
                  autocomplete: "current-password",
                }),
                fields.password(fields.cell("next"), {
                  label: password.next,
                  hint: entrance.choose.hint(words.format.number(minimumLength)),
                  autocomplete: "new-password",
                }),
                fields.submit(password.save, password.done),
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
            ? DisableForm(h, {
                props: { subject: null, initial: { password: none } },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(confirming(fields), fields.submit(totp.turnOff));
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
              ],
            }),
          PasskeyForm(h, {
            props: { subject: null, initial: { name: "", password: none } },
            onEmit: { Sent: ({ result }) => Message.Told({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: passkeys.name, hint: passkeys.nameHint }),
                confirming(fields),
                fields.submit(passkeys.add, passkeys.added),
              );
            },
          }),
          Array.match(own.passkeys, {
            onEmpty: () => null,
            onNonEmpty: (all) =>
              h.section.class("stack").children(
                h.h3(passkeys.removeTitle),
                RemovalForm(h, {
                  props: { subject: null, initial: { id: all[0].id, password: none } },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    return fields.form(
                      fields.select(fields.cell("id"), {
                        label: passkeys.which,
                        options: Array.map(all, ({ id, name }) => ({ value: id, label: name })),
                      }),
                      confirming(fields),
                      fields.submit(passkeys.remove),
                    );
                  },
                }),
              ),
          }),
        ),
        isTwoStep &&
          h.section.class("stack").children(
            h.h2(codes.title),
            h.p(codes.intro),
            Facts(h, [[codes.left, words.format.number(own.codesLeft)]]),
            RenewalForm(h, {
              props: { subject: null, initial: { password: none } },
              onEmit: { Sent: ({ result }) => Message.Told({ codes: result }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                return fields.form(confirming(fields, codes.renewHint), fields.submit(codes.renew));
              },
            }),
          ),
      );
    },
  });
};
