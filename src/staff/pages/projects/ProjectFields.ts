/** What a project is about, as staff write it when they begin one and when they change it. */
import { Array, Schema } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { serviceChoice, serviceChoices } from "#components/ServiceChoices";
import type { Wording } from "#components/Words";
import type { StaffSession } from "#domain/Access";
import { CustomerId } from "#domain/Ids";
import { ProjectEdit, type ProjectStatusView, type ProjectView } from "#domain/Projects";
import type { Colleague } from "#domain/Support";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { CustomerField } from "../../CustomerField.ts";
import { ServicesOf } from "../support/ServicesOf.ts";
import { statusesIn, workersIn } from "./Queries.ts";

/** The field for a customer holds an empty text as long as there is none. */
export const Customer = Schema.Union([Schema.Literal(""), CustomerId]);
export const customerOf = (customer: typeof Customer.Type): CustomerId | null => (customer === "" ? null : customer);

export const ProjectAbout = Schema.Struct({ ...ProjectEdit.fields, customerId: Customer });
export type ProjectAbout = typeof ProjectAbout.Encoded;

export interface Offered {
  /** The service that it is about by now, which may have ended. */
  readonly service: ProjectView["service"];
  readonly statuses: ReadonlyArray<ProjectStatusView>;
  readonly workers: ReadonlyArray<Colleague>;
}

export const ProjectFields = <M, Whole extends object>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording; readonly session: StaffSession | null },
  form: Fields.Parts<Whole>,
  about: Form.Cell<ProjectAbout, Whole>,
  { service, statuses, workers }: Offered,
) => {
  const { texts, words } = reads;
  const { project: shown } = words.messages.common;
  const { project: own } = texts.projects;
  const fields = Fields.of(h, words, form);
  return [
    fields.text(Form.at(about, "title"), { label: own.title }),
    ServicesOf(h, {
      props: { chosen: about.value.customerId },
      view: ({ services }) => {
        const choices = serviceChoices(words, services);
        const ended =
          service === null ||
          about.value.serviceId !== service.id ||
          Array.some(choices, ({ value }) => value === service.id)
            ? []
            : [serviceChoice(words, service)];
        const all = [...choices, ...ended];
        return h.div.class("stack").children(
          CustomerField(
            h,
            reads,
            form,
            {
              ...Form.at(about, "customerId"),
              // The services of one customer are not those of another.
              set: (customerId) => about.set({ ...about.value, customerId, serviceId: null }),
            },
            { label: own.customer },
          ),
          Array.isReadonlyArrayNonEmpty(all) &&
            fields.optionalSelect(Form.at(about, "serviceId"), {
              label: shown.service,
              none: words.messages.common.none,
              options: all,
            }),
        );
      },
    }),
    fields.optionalSelect(Form.at(about, "assigneeId"), {
      label: own.assignee,
      none: own.nobody,
      options: workersIn(workers, reads.session),
    }),
    fields.select(Form.at(about, "status"), { label: own.status, options: statusesIn(words, statuses) }),
    fields.optionalDay(Form.at(about, "dueOn"), { label: shown.dueOn }),
    fields.optionalText(Form.at(about, "draft"), { label: shown.draft, type: "url" }),
  ] as const;
};
