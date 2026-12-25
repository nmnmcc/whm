/** What is asked for one name in front of the search: a domain that comes here, or what its registry says of it. */
import { Effect, Schema } from "effect";
import { Command } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Arriving } from "#components/Loaded";
import { Outcome, Submit } from "#components/Submission";
import type { Wording } from "#components/Words";
import type { KeptDomain } from "#domain/Cart";
import type { Look } from "#domain/Store";
import { HostName } from "#domain/Text";

import { DomainForm, ExtraFields, TermFields } from "./Domains.ts";
import type { StoreTexts } from "./Shelf.ts";
import { isStuck, RegistryRecord, TransferChecks } from "./TransferChecks.ts";

/** Whoever has a domain elsewhere sees at once whether it can come here. Its code can follow after the order. */
export const TransferEntry = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StoreTexts,
  {
    look,
    name,
    onSent,
  }: {
    readonly look: Look;
    /** The one that is meant, as far as that is known. */
    readonly name: string;
    readonly onSent: (domains: ReadonlyArray<KeptDomain>) => M;
  },
) => {
  const { domain } = texts;
  return DomainForm(h, {
    key: name,
    props: {
      success: null,
      subject: look,
      initial: { name, kind: "transfer", years: 1, authCode: null, extras: [], nameservers: [], language: null },
    },
    onEmit: { Sent: ({ result }) => onSent(result.domains) },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      const written = fields.cell("name");
      return fields.form(
        fields.text(written, { label: domain.name, hint: domain.nameHint }),
        RegistryRecord(h, {
          key: "checks",
          props: { name: written.value },
          view: (found) =>
            h.div
              .attr("aria-live", "polite")
              .children(
                found.waiting ? Arriving(h, words) : TransferChecks(h, words, texts, found, form.whole.value.years),
              ),
        }),
        TermFields(h, words, texts, fields, look, {
          kind: "transfer",
          name: written.value,
          years: fields.cell("years"),
          authCode: fields.cell("authCode"),
          language: fields.cell("language"),
        }),
        ExtraFields(h, words, texts, fields, look, { name: written.value, extras: fields.cell("extras") }),
        RegistryRecord(h, {
          key: "way",
          props: { name: written.value },
          view: (found) =>
            h.div
              .class("stack")
              .children(
                Outcome(h, words, form.submission),
                Submit(h, domain.add, form.submission, "main", isStuck(found, words.today)),
              ),
        }),
      );
    },
  });
};

/** Nobody has to be asked whether a name can be looked up. */
export class TakeName extends Command.Service<TakeName>()("customer/TakeName", {
  args: { name: HostName },
  success: Schema.toType(HostName),
  error: Failure,
}) {
  static readonly layer = this.toLayer(({ name }) => Effect.succeed(name));
}

const NameForm = Form.make("NameForm", {
  input: Schema.Struct({ name: HostName }),
  command: TakeName,
  args: ({ name }) => ({ name }),
  isFleeting: true,
});

/** Leads to the record of a name, for whoever knows which one they want to know about. */
export const RecordEntry = <M>(h: Html.H<M>, words: Wording, { domain }: StoreTexts, onSent: (name: HostName) => M) =>
  NameForm(h, {
    props: { subject: null, success: null, initial: { name: "" } },
    onEmit: { Sent: ({ result }) => onSent(result) },
    view: (form) => {
      const fields = Fields.of(h, words, form);
      return fields.form(
        fields.text(fields.cell("name"), { label: domain.name, hint: domain.nameHint }),
        fields.submit(words.messages.common.search),
      );
    },
  });
