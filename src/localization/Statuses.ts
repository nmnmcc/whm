/** What the status of a ticket or a project is called. */
import type { ProjectStatus } from "#domain/Projects";
import type { TicketStatus } from "#domain/TicketStatus";

import type { SharedMessages } from "./Messages.ts";
import type { Words } from "./Words.ts";

/** The name that the operator gave to a status, or else the word of wsctl for it. */
export const statusName = (
  { find, messages }: Pick<Words<Pick<SharedMessages, "vocabulary">>, "find" | "messages">,
  { id, name }: Pick<TicketStatus, "id" | "name">,
): string => {
  const usual: Readonly<Record<string, string>> = messages.vocabulary.ticketStatus;
  return find(name)?.text ?? usual[id] ?? "";
};

/** The same for the status of a project. */
export const projectStatusName = (
  { find, messages }: Pick<Words<Pick<SharedMessages, "vocabulary">>, "find" | "messages">,
  { id, name }: Pick<ProjectStatus, "id" | "name">,
): string => {
  const usual: Readonly<Record<string, string>> = messages.vocabulary.projectStatus;
  return find(name)?.text ?? usual[id] ?? "";
};
