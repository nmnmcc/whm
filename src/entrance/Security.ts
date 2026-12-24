/** How someone signs in, and what makes that safer. Customers, contacts and staff have the same. */
import { Array, Redacted, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Button, LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { QrCode } from "#components/QrCode";
import { KeptOnes, Settings } from "#components/Settings";
import { Finish } from "#components/Submission";
import { type Wording, Words } from "#components/Words";
import { PasswordChange, SignInPart, SignInView, TotpActivation, TotpProposal } from "#domain/Credentials";
import { PasskeyId } from "#domain/Ids";
import { PasskeyInput } from "#domain/Passkeys";
import { RecoveryCodes } from "#domain/Password";
import { inFours } from "#domain/Text";

import { Step } from "./Step.ts";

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

const hasSecondStep = ({ passkeys, totpSince }: SignInView): boolean =>
  totpSince !== null || Array.isReadonlyArrayNonEmpty(passkeys);

/** Says at the top of the page that someone has to set up a second step, if they were sent there for that. */
export const Demand = <M>(h: Html.H<M>, { messages: { entrance } }: Wording, signIn: SignInView) =>
  signIn.isDemanded && !hasSecondStep(signIn)
    ? h.p.class("notice notice-bad").children(entrance.security.demanded)
    : null;

/** Where each part opens. */
export const linksBy = (href: (part: SignInPart) => string): Readonly<Record<SignInPart, string>> => ({
  password: href("password"),
  totp: href("totp"),
  passkeys: href("passkeys"),
  codes: href("codes"),
});

/** Nothing is left to do in what is open in front of the page. */
const Events = UiSchema.TaggedEnum({ Finished: {} });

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
    /** Something is different now, and new codes may have come with it. */
    Changed: { codes: RecoveryCodes },
    Kept: {},
  });

  return Html.component({
    name: "Security",
    props: Schema.Struct({
      signIn: SignInView,
      /** Which part is open. */
      open: Schema.NullOr(SignInPart),
      /** Where each of them opens, and where none does. */
      links: Schema.Record(SignInPart, Schema.String),
      back: Schema.String,
      /** Where someone goes on who was sent here to set up a second step before anything else. */
      onward: Schema.NullOr(Schema.String),
    }),
    /** The proposal and the codes are secrets, which keeps the whole model out of what the browser remembers. */
    model: Schema.Struct({ proposal: Schema.NullOr(TotpProposal), codes: RecoveryCodes }),
    message: Message,
    events: Events,
    reads: { words: Words },
  }).make({
    init: () => ({ proposal: null, codes: [] }),
    update: {
      Proposed: ($, { proposal }) => ({ ...$.model, proposal }),
      // Codes that were not kept yet stay where they are, and what is open with them.
      Changed: ($, { codes: fresh }) => {
        const codes = Array.isReadonlyArrayNonEmpty(fresh) ? fresh : $.model.codes;
        const next = $.set({ proposal: null, codes });
        return Array.isReadonlyArrayNonEmpty(codes) ? next : next.emit(Events.Finished());
      },
      Kept: ($) => {
        const next = $.set({ ...$.model, codes: [] });
        return $.props.open === null ? next : next.emit(Events.Finished());
      },
    },
    view: (h, { codes: fresh, proposal }) => {
      const { words } = h.reads;
      const { back, links, onward, open, signIn: own } = h.props;
      const { format, messages } = words;
      const { choose, security } = messages.entrance;
      const { codes, goOn, passkeys, password, ready, totp } = security;
      const isTwoStep = hasSecondStep(own);
      const dayOf = (at: typeof own.totpSince & {}) => format.day(format.dayOf(at));

      const told = () =>
        h.div
          .class("stack")
          .children(
            h.p(codes.freshHint),
            h.ul(...Array.map(fresh, (code, index) => h.li.key(`${index}`).children(h.code(Redacted.value(code))))),
            Button(h, { label: codes.kept, look: "main", onPress: Message.Kept() }),
          );

      const changePassword = () =>
        PasswordForm(h, {
          props: {
            success: own.hasPassword ? password.done : choose.done,
            subject: null,
            initial: { password: none },
          },
          onEmit: { Sent: () => Message.Changed({ codes: [] }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.newPassword(fields.cell("password"), password.next),
              // Who came in by another service may have none yet.
              fields.finish(own.hasPassword ? password.save : choose.save, back),
            );
          },
        });

      const enabling = ({ secret, uri }: typeof TotpProposal.Type) =>
        h.div.class("stack").children(
          h.div.class("scanned").children(
            h.div.class("only-wide").children(QrCode(h, { label: totp.picture, text: Redacted.value(uri) })),
            // A telephone cannot scan itself.
            h.div
              .class("only-narrow")
              .children(LinkButton(h, { label: totp.open, icon: "external", href: Redacted.value(uri) })),
            h.div
              .class("stack stack-s")
              .children(
                h.h3.class("small").children(totp.key),
                h.code.children(inFours(Redacted.value(secret))),
                Copyable(h, { props: { text: Redacted.value(secret), label: messages.common.copy } }),
              ),
          ),
          EnableForm(h, {
            props: { success: null, subject: null, initial: { secret, code: none } },
            onEmit: { Sent: ({ result }) => Message.Changed({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.digits(fields.cell("code"), { label: totp.confirm }),
                fields.finish(totp.turnOn, back),
              );
            },
          }),
        );

      const changeTotp = () =>
        own.totpSince !== null
          ? h.div.class("stack").children(
              h.p(totp.isOn(dayOf(own.totpSince))),
              Finish(
                h,
                words,
                back,
                DisableButton(h, {
                  props: {
                    subject: null,
                    label: totp.turnOff,
                    look: "bad",
                    doubt: { question: totp.question, consequence: totp.consequence },
                  },
                  onEmit: { Done: () => Message.Changed({ codes: [] }) },
                }),
              ),
            )
          : proposal === null
            ? h.div.class("stack").children(
                h.p(totp.intro),
                Finish(
                  h,
                  words,
                  back,
                  ProposeButton(h, {
                    props: { subject: null, label: totp.start, look: "main" },
                    onEmit: { Done: ({ result }) => Message.Proposed({ proposal: result }) },
                  }),
                ),
              )
            : Step(h, { slots: { step: enabling(proposal) } });

      const changePasskeys = () =>
        h.div.class("stack").children(
          Array.isReadonlyArrayNonEmpty(own.passkeys) &&
            KeptOnes(
              h,
              passkeys.title,
              Array.map(own.passkeys, ({ createdAt, id, lastUsedAt, name }) => ({
                key: id,
                name,
                icon: "key",
                state: passkeys.about(dayOf(createdAt), lastUsedAt === null ? null : dayOf(lastUsedAt)),
                action: RemoveButton(h, {
                  key: id,
                  props: {
                    subject: id,
                    label: passkeys.remove,
                    look: "text",
                    doubt: { question: passkeys.question(name), consequence: passkeys.consequence },
                  },
                  onEmit: { Done: () => Message.Changed({ codes: [] }) },
                }),
              })),
            ),
          PasskeyForm(h, {
            props: { success: passkeys.added, subject: null, initial: { name: "" } },
            onEmit: { Sent: ({ result }) => Message.Changed({ codes: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("name"), { label: passkeys.name, hint: passkeys.nameHint }),
                fields.finish(passkeys.add, back),
              );
            },
          }),
        );

      const changeCodes = () =>
        h.div.class("stack").children(
          h.p(codes.intro),
          h.p(codes.left(format.number(own.codesLeft))),
          Finish(
            h,
            words,
            back,
            RenewButton(h, {
              props: {
                subject: null,
                label: codes.renew,
                doubt: { question: codes.question, consequence: codes.consequence },
              },
              onEmit: { Done: ({ result }) => Message.Changed({ codes: result }) },
            }),
          ),
        );

      const parts = {
        password: { title: password.title, form: changePassword },
        totp: { title: totp.title, form: changeTotp },
        passkeys: { title: passkeys.title, form: changePasskeys },
        codes: { title: codes.title, form: changeCodes },
      };
      const hasFresh = Array.isReadonlyArrayNonEmpty(fresh);
      const part = open === null || (open === "codes" && !isTwoStep) ? null : parts[open];

      return h.div.class("stack").children(
        // Whoever closes the window with codes that were not kept yet still finds them.
        h.div
          .attr("role", "status")
          .children(
            hasFresh &&
              part === null &&
              h.section.class("notice notice-good stack").children(h.h2(codes.fresh), told()),
          ),
        onward !== null && isTwoStep && h.p(ready, " ", h.a.attrs({ href: onward, rel: "external" }).children(goOn)),
        Settings(h, words, security.how, [
          {
            name: password.title,
            icon: "key",
            state: own.hasPassword ? password.isSet : password.isMissing,
            href: links.password,
          },
          {
            name: totp.title,
            icon: "lock",
            state: own.totpSince === null ? totp.isOff : totp.isOn(dayOf(own.totpSince)),
            href: links.totp,
          },
          {
            name: passkeys.title,
            icon: "key",
            state: Array.isReadonlyArrayNonEmpty(own.passkeys)
              ? format.list(Array.map(own.passkeys, ({ name }) => name))
              : passkeys.none,
            href: links.passkeys,
          },
          isTwoStep && {
            name: codes.title,
            icon: "key",
            state: codes.left(format.number(own.codesLeft)),
            href: links.codes,
          },
        ]),
        Front(h, {
          key: "sign-in",
          props: { title: part === null ? null : hasFresh ? codes.fresh : part.title, name: "edit" },
          slots: { form: part === null ? null : hasFresh ? told() : part.form() },
        }),
      );
    },
  });
};
