/** How the test of a server that is not added yet went, and what to do about its certificate. */
import { Array, Duration, Option, Record, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Facts, Status } from "#components/Show";
import { Table } from "#components/Table";
import { type Wording, Words } from "#components/Words";
import { expects } from "#domain/Problem";
import { ServerAccess, ServerTrial, TrialStep } from "#domain/Servers";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Texts } from "../../Texts.ts";
import { TryServer } from "./ServerForm.ts";

/** Whoever trusts a certificate has compared it, as nobody else does. Then the same is tried once more. */
const TrustForm = Form.about("TrustForm", ServerAccess, {
  input: Schema.Struct({
    isSame: Schema.Boolean.check(Schema.makeFilter((isSame) => isSame, expects("confirmed"))),
  }),
  command: TryServer,
  args: (_, payload) => ({ payload }),
  isFleeting: true,
});

/** What was tried, and how far that came. */
export const Tried = Schema.Struct({ access: ServerAccess, trial: ServerTrial });
export type Tried = typeof Tried.Type;

/** The same once its certificate is trusted, whatever an authority says of it. */
const trusting = ({ access, trial: { certificate } }: Tried): ServerAccess => ({
  ...access,
  verified: false,
  fingerprint: certificate?.fingerprint ?? null,
});

/** How the test went, in a word. */
export const TrialState = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { setup: { servers } }: StaffTexts,
  { took, trouble }: ServerTrial,
) => {
  const own = servers.trial;
  return trouble === null
    ? Status(h, "good", took === null ? own.good : own.works(format.duration(Duration.millis(took))))
    : Status(h, "bad", own.bad);
};

/** What the usual codes of a failed connection mean. All others are shown as they are. */
const faults: Readonly<Record<string, keyof StaffTexts["setup"]["servers"]["trial"]["faults"]>> = {
  ENOTFOUND: "unknown",
  ECONNREFUSED: "refused",
  ETIMEDOUT: "silent",
  EHOSTUNREACH: "silent",
  DEPTH_ZERO_SELF_SIGNED_CERT: "selfSigned",
  SELF_SIGNED_CERT_IN_CHAIN: "selfSigned",
  CERT_HAS_EXPIRED: "expired",
  ERR_TLS_CERT_ALTNAME_INVALID: "otherName",
  UNABLE_TO_GET_ISSUER_CERT: "otherIssuer",
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: "otherIssuer",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "otherIssuer",
};

const Message = UiSchema.TaggedEnum({ Sent: { trial: ServerTrial } });
const Events = UiSchema.TaggedEnum({ Tried: Tried.fields });

export const TrialResult = Html.component({
  name: "TrialResult",
  props: Tried,
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($, { trial }) => $.emit(Events.Tried({ access: trusting($.props), trial })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { trial } = h.props;
      const { address, certificate, port, took, trouble } = trial;
      const own = texts.setup.servers.trial;
      const { format, messages } = words;
      const known: Readonly<Record<TrialStep, string | null>> = {
        resolve: address,
        connect: took === null ? null : own.reached(`${port}`, format.duration(Duration.millis(took))),
        certificate: certificate === null ? null : certificate.issuer,
        enter: null,
      };
      const stopped = trouble === null ? TrialStep.literals.length : TrialStep.literals.indexOf(trouble.step);
      const steps = Array.map(TrialStep.literals, (step, index) => ({ step, index }));
      return h.div.class("stack stack-l").children(
        Part(
          h,
          { title: own.title },
          Table(h, words, {
            rows: steps,
            key: ({ step }) => step,
            empty: { add: null },
            columns: [
              { name: own.step, cell: ({ step }) => own.steps[step] },
              {
                name: own.result,
                isShort: true,
                cell: ({ index, step }) =>
                  index < stopped
                    ? Status(h, "good", own.good)
                    : index > stopped
                      ? Status(h, "quiet", own.skipped)
                      : Status(
                          h,
                          "bad",
                          step === "certificate" ? messages.vocabulary.certificateState.invalid : own.bad,
                        ),
              },
              {
                name: own.value,
                cell: ({ index, step }) =>
                  trouble === null || index !== stopped
                    ? (known[step] ?? "–")
                    : Option.match(Record.get(faults, trouble.detail), {
                        onNone: () => h.code(trouble.detail),
                        onSome: (fault) => own.faults[fault],
                      }),
              },
            ],
          }),
        ),
        certificate !== null &&
          Part(
            h,
            { title: own.steps.certificate },
            Facts(h, [
              [own.issuer, certificate.issuer],
              [
                own.validity,
                own.between(format.instant(certificate.validFrom), format.instant(certificate.validUntil)),
              ],
              ["SHA-256", h.code(certificate.fingerprint)],
            ]),
            trouble?.step === "certificate" &&
              TrustForm(h, {
                key: certificate.fingerprint,
                props: { subject: trusting(h.props), initial: { isSame: false }, success: null },
                onEmit: { Sent: ({ result }) => Message.Sent({ trial: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.checkbox(fields.cell("isSame"), { label: own.isSame }),
                    fields.submit(texts.setup.servers.connection.trust),
                  );
                },
              }),
          ),
      );
    },
  })
  .pipe(Component.provide(TryServer.layer));
