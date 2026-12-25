/** What opens in front of the page on which somebody changes how they sign in. */
import { Array, Redacted, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Copyable } from "#components/Copyable";
import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Arriving } from "#components/Loaded";
import { QrCode } from "#components/QrCode";
import { failed, Finish, idle, Outcome, pending, Submission } from "#components/Submission";
import { Words } from "#components/Words";
import {
  CodesProposal,
  type CodesRenewal,
  hasSecondStep,
  PasswordChange,
  SignInPart,
  SignInView,
  TotpActivation,
  TotpProposal,
} from "#domain/Credentials";
import { RecoveryCodes } from "#domain/Password";
import { Device } from "#domain/Sessions";
import { inFours } from "#domain/Text";

import { FreshCodes } from "./FreshCodes.ts";
import { PasskeyDraft } from "./Passkeys.ts";

type Codes = typeof RecoveryCodes.Type;

/** The calls for them that a side has. */
export interface Calls<Change, Propose, Enable, Add, Draw, Renew> {
  readonly changePassword: Form.Sender<{ readonly payload: typeof PasswordChange.Type }, void, Change>;
  readonly proposeTotp: Form.Sender<{}, typeof TotpProposal.Type, Propose>;
  readonly enableTotp: Form.Sender<{ readonly payload: TotpActivation }, Codes, Enable>;
  readonly addPasskey: Form.Sender<{ readonly input: typeof PasskeyDraft.Type }, Codes, Add>;
  readonly proposeCodes: Form.Sender<{}, typeof CodesProposal.Type, Draw>;
  readonly renewCodes: Form.Sender<{ readonly payload: CodesRenewal }, void, Renew>;
}

const none = Redacted.make("");

const AuthenticatorMessage = UiSchema.TaggedEnum({
  Proposed: { proposal: TotpProposal },
  Failed: { failure: Failure },
  Enabled: { codes: RecoveryCodes },
});
/** The codes that came with it, if it is the first second step. */
const AuthenticatorEvents = UiSchema.TaggedEnum({ Enabled: { codes: RecoveryCodes } });

const RenewalMessage = UiSchema.TaggedEnum({
  Proposed: { proposal: CodesProposal },
  Failed: { failure: Failure },
  Kept: { proposal: CodesProposal.fields.proposal },
  Renewed: {},
});
const RenewalEvents = UiSchema.TaggedEnum({ Renewed: {} });

const Message = UiSchema.TaggedEnum({
  /** Something is different now, and new codes may have come with it. */
  Changed: { codes: RecoveryCodes },
  Kept: {},
});
/** Nothing is left to do in what is open in front of the page. */
const Events = UiSchema.TaggedEnum({ Finished: {} });

/** Makes them for one of the two sides. */
export const make = <Change, Propose, Enable, Add, Draw, Renew>(
  calls: Calls<Change, Propose, Enable, Add, Draw, Renew>,
) => {
  const PasswordForm = Form.make("PasswordForm", {
    input: PasswordChange,
    command: calls.changePassword,
    args: (payload) => ({ payload }),
    isOnceOnly: true,
  });
  const PasskeyForm = Form.make("PasskeyForm", {
    input: PasskeyDraft,
    command: calls.addPasskey,
    args: (input) => ({ input }),
    names: ({ name }) => name,
    isOnceOnly: true,
  });
  const EnableForm = Form.make("EnableForm", {
    input: TotpActivation,
    command: calls.enableTotp,
    args: (payload) => ({ payload }),
  });

  /** Asks for a secret as soon as it opens, and shows it to an authenticator. */
  const Authenticator = Html.component({
    name: "Authenticator",
    props: Schema.Struct({ back: Schema.String }),
    model: Schema.Struct({ proposal: Schema.NullOr(TotpProposal), submission: Submission }),
    message: AuthenticatorMessage,
    events: AuthenticatorEvents,
    reads: { words: Words },
  }).make({
    init: ($) =>
      $.set({ proposal: null, submission: pending }).run(
        calls.proposeTotp.make({}).pipe(
          Command.match({
            onSuccess: (proposal) => AuthenticatorMessage.Proposed({ proposal }),
            onFailure: (failure) => AuthenticatorMessage.Failed({ failure }),
          }),
        ),
      ),
    update: {
      Proposed: (_, { proposal }) => ({ proposal, submission: idle }),
      Failed: ($, { failure }) => ({ ...$.model, submission: failed(failure) }),
      Enabled: ($, { codes }) => $.emit(AuthenticatorEvents.Enabled({ codes })),
    },
    view: (h, { proposal, submission }) => {
      const { words } = h.reads;
      const { back } = h.props;
      const { totp } = words.messages.entrance.security;
      if (proposal === null) {
        return h.div
          .class("stack")
          .children(
            submission._tag === "Pending" ? Arriving(h, words) : Outcome(h, words, submission),
            Finish(h, words, back, null),
          );
      }
      const { secret, uri } = proposal;
      return h.div.class("stack").children(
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
              Copyable(h, { props: { text: Redacted.value(secret), label: words.messages.common.copy } }),
            ),
        ),
        EnableForm(h, {
          props: { success: null, subject: null, initial: { secret, code: none } },
          onEmit: { Sent: ({ result }) => AuthenticatorMessage.Enabled({ codes: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.digits(fields.cell("code"), { label: totp.confirm }),
              fields.finish(totp.turnOn, back),
            );
          },
        }),
      );
    },
  });

  /** Asks for other recovery codes as soon as it opens. Those of now stay until the others are kept. */
  const Renewal = Html.component({
    name: "Renewal",
    props: Schema.Struct({ email: Schema.String, company: Schema.String, left: Schema.Int, back: Schema.String }),
    model: Schema.Struct({ proposal: Schema.NullOr(CodesProposal), submission: Submission }),
    message: RenewalMessage,
    events: RenewalEvents,
    reads: { words: Words },
  }).make({
    init: ($) =>
      $.set({ proposal: null, submission: pending }).run(
        calls.proposeCodes.make({}).pipe(
          Command.match({
            onSuccess: (proposal) => RenewalMessage.Proposed({ proposal }),
            onFailure: (failure) => RenewalMessage.Failed({ failure }),
          }),
        ),
      ),
    update: {
      Proposed: (_, { proposal }) => ({ proposal, submission: idle }),
      Failed: ($, { failure }) => ({ ...$.model, submission: failed(failure) }),
      Kept: ($, { proposal }) =>
        $.set({ ...$.model, submission: pending }).run(
          calls.renewCodes.make({ payload: { proposal } }).pipe(
            Command.match({
              onSuccess: () => RenewalMessage.Renewed(),
              onFailure: (failure) => RenewalMessage.Failed({ failure }),
            }),
          ),
        ),
      Renewed: ($) => $.emit(RenewalEvents.Renewed()),
    },
    view: (h, { proposal, submission }) => {
      const { words } = h.reads;
      const { back, company, email, left } = h.props;
      const isPending = submission._tag === "Pending";
      return h.div.class("stack").children(
        proposal === null
          ? isPending && Arriving(h, words)
          : FreshCodes(h, {
              props: { codes: proposal.codes, company, email, instead: { left, back }, isBusy: isPending },
              onEmit: { Kept: () => RenewalMessage.Kept({ proposal: proposal.proposal }) },
            }),
        Outcome(h, words, submission),
        proposal === null && Finish(h, words, back, null),
      );
    },
  });

  return Html.component({
    name: "Sheets",
    props: Schema.Struct({
      signIn: SignInView,
      /** Which one is open. */
      open: Schema.NullOr(SignInPart),
      back: Schema.String,
      /** The browser that looks at the page. */
      device: Schema.NullOr(Device),
      /** At which company it is. */
      company: Schema.String,
    }),
    /** The codes that came with the first second step. They are secrets, so that the browser does not remember them. */
    model: Schema.Struct({ codes: RecoveryCodes }),
    message: Message,
    events: Events,
    reads: { words: Words },
  }).make({
    init: () => ({ codes: [] }),
    update: {
      // Codes that were not kept yet stay where they are, and what is open with them.
      Changed: ($, { codes: fresh }) => {
        const codes = Array.isReadonlyArrayNonEmpty(fresh) ? fresh : $.model.codes;
        const next = $.set({ codes });
        return Array.isReadonlyArrayNonEmpty(codes) ? next : next.emit(Events.Finished());
      },
      Kept: ($) => {
        const next = $.set({ codes: [] });
        return $.props.open === null ? next : next.emit(Events.Finished());
      },
    },
    view: (h, { codes: fresh }) => {
      const { words } = h.reads;
      const { back, company, device, open, signIn: own } = h.props;
      const { common, device: deviceName, entrance } = words.messages;
      const { choose, security } = entrance;
      const { codes, passkeys, password, totp } = security;
      const { email } = own;

      const told = () =>
        FreshCodes(h, {
          props: { codes: fresh, company, email, instead: null, isBusy: false },
          onEmit: { Kept: () => Message.Kept() },
        });

      const changePassword = () => {
        const isFirst = own.passwordSince === null;
        return PasswordForm(h, {
          props: { success: isFirst ? choose.done : password.done, subject: null, initial: { password: none } },
          onEmit: { Sent: () => Message.Changed({ codes: [] }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.newPassword(fields.cell("password"), password.next),
              fields.finish(isFirst ? choose.save : password.save, back),
            );
          },
        });
      };

      const addPasskey = () => {
        // What it is called as long as nobody says something else.
        const names = { ...passkeys.places, ...(device === null ? {} : { here: deviceName(device) }) };
        return PasskeyForm(h, {
          props: { success: passkeys.added, subject: null, initial: { name: names.here, place: "here" } },
          onEmit: { Sent: ({ result }) => Message.Changed({ codes: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const name = fields.cell("name");
            const place = fields.cell("place");
            return fields.form(
              fields.text(name, { label: security.name }),
              fields.radios(
                {
                  ...place,
                  set: (next) => ({
                    ...place.set(next),
                    ...(name.value === names[place.value] ? { name: names[next] } : {}),
                  }),
                },
                {
                  label: passkeys.place,
                  options: Array.map(PasskeyDraft.fields.place.literals, (value) => ({
                    value,
                    label: passkeys.places[value],
                  })),
                },
              ),
              fields.finish(common.add, back),
            );
          },
        });
      };

      const parts = {
        password: { title: password.title, form: changePassword },
        authenticator: {
          title: totp.title,
          form: () =>
            Authenticator(h, {
              props: { back },
              onEmit: { Enabled: ({ codes: first }) => Message.Changed({ codes: first }) },
            }),
        },
        passkey: { title: passkeys.add, form: addPasskey },
        codes: {
          title: codes.title,
          form: () =>
            Renewal(h, {
              props: { email, company, left: own.codesLeft, back },
              onEmit: { Renewed: () => Message.Changed({ codes: [] }) },
            }),
        },
      };
      const hasFresh = Array.isReadonlyArrayNonEmpty(fresh);
      const part = open === null || (open === "codes" && !hasSecondStep(own)) ? null : parts[open];

      return h.div.class("stack").children(
        // Whoever closes the window with codes that were not kept yet still finds them.
        h.div
          .attr("role", "status")
          .children(
            hasFresh &&
              part === null &&
              h.section.class("notice notice-good stack").children(h.h2(codes.title), told()),
          ),
        Front(h, {
          key: "sign-in",
          props: { title: part === null ? null : hasFresh ? codes.title : part.title, name: "edit" },
          slots: { form: part === null ? null : hasFresh ? told() : part.form() },
        }),
      );
    },
  });
};
