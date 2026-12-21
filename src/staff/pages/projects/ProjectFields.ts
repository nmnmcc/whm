/** What a project is about, as staff write it when they begin one and when they change it. */
import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import { CustomerId } from "#domain/Ids";
import { ProjectEdit, type ProjectStatusView } from "#domain/Projects";
import type { Colleague } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { CustomerField } from "../../CustomerField.ts";
import { statusesIn, workersIn } from "./Queries.ts";

/** The field for a customer holds an empty text as long as there is none. */
export const Customer = Schema.Union([Schema.Literal(""), CustomerId]);
export const customerOf = (customer: typeof Customer.Type): CustomerId | null => (customer === "" ? null : customer);

export const ProjectAbout = Schema.Struct({ ...ProjectEdit.fields, customerId: Customer });
export type ProjectAbout = typeof ProjectAbout.Encoded;

export interface Offered {
  readonly statuses: ReadonlyArray<ProjectStatusView>;
  readonly workers: ReadonlyArray<Colleague>;
}

export const ProjectFields = <M, Whole extends object>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording; readonly session: StaffSession | null },
  form: Fields.Parts<Whole>,
  about: Form.Cell<ProjectAbout, Whole>,
  { statuses, workers }: Offered,
) => {
  const { texts, words } = reads;
  const { project: own } = texts.projects;
  const fields = Fields.of(h, words, form);
  return [
    fields.text(Form.at(about, "title"), { label: own.title }),
    CustomerField(h, reads, form, Form.at(about, "customerId"), { label: own.customer, hint: own.customerHint }),
    fields.optionalSelect(Form.at(about, "assigneeId"), {
      label: own.assignee,
      hint: own.assigneeHint,
      none: own.nobody,
      isExpected: true,
      options: workersIn(workers, reads.session),
    }),
    fields.select(Form.at(about, "status"), { label: own.status, options: statusesIn(words, statuses) }),
    fields.optionalDay(Form.at(about, "dueOn"), { label: words.messages.common.project.dueOn }),
  ] as const;
};
