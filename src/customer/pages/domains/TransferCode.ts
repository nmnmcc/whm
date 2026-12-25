/** The code without which a domain that was ordered cannot come from its registrar, also when it came to nothing before. */
import { Redacted, Schema } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import type { PlannedTransfer } from "#domain/Domains";
import { DomainId } from "#domain/Ids";
import { Line } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { commands } from "../../Client.ts";

export class BeginTransfer extends UiHttpApi.CommandService<BeginTransfer>()("customer/BeginTransfer", {
  ...commands,
  group: "domains",
  endpoint: "beginTransfer",
}) {}

const CodeForm = Form.about("TransferCodeForm", DomainId, {
  input: Schema.Struct({ authCode: Schema.NullOr(Line) }),
  command: BeginTransfer,
  args: ({ authCode }, id) => ({
    params: { id },
    payload: { authCode: authCode === null ? null : Redacted.make(authCode) },
  }),
});

/** Whether it waits for something that only its owner can say or settle. */
export const isAsked = ({ failure, lacksCode }: PlannedTransfer): boolean => lacksCode || failure !== null;

export const TransferCode = <M>(
  h: Html.H<M>,
  words: Wording,
  { domains: { incoming: own }, store: { domain: shared } }: CustomerTexts,
  {
    id,
    isUrgent,
    transfer: { failure, isDue, needsCode },
  }: {
    readonly id: DomainId;
    /** Whether nothing else on the page is to be done before. */
    readonly isUrgent: boolean;
    readonly transfer: PlannedTransfer;
  },
) =>
  Part(
    h,
    { title: words.messages.vocabulary.domainKind.transfer },
    failure !== null &&
      h.div.class("notice notice-bad").children(
        h.p.children(h.strong(own.failed)),
        // The registrar wrote it, in whichever language it has.
        failure !== "" && h.p(failure),
      ),
    CodeForm(h, {
      props: { subject: id, initial: { authCode: null }, success: own.codeSaved },
      view: (form) => {
        const fields = Fields.of(h, words, form);
        return fields.form(
          fields.optionalText(fields.cell("authCode"), {
            label: shared.authCode,
            hint: shared.authCodeHint,
            isDemanded: needsCode,
          }),
          fields.submit(isDue ? own.begin : words.messages.common.save, isUrgent ? "main" : "side"),
        );
      },
    }),
  );
