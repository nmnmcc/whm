/** What the tests of projects begin with. */
import { CalendarDate } from "#domain/CalendarDate";
import type { ProjectInput } from "#domain/Projects";

/** A project that nobody is given and nobody pays for. */
export const blank: ProjectInput = {
  title: "Website relaunch",
  customerId: null,
  assigneeId: null,
  status: "open",
  startsOn: CalendarDate.make("2025-01-15"),
  dueOn: null,
  serviceId: null,
  draft: null,
  costs: { terms: { _tag: "Hours", rate: null }, hours: null },
  ticketId: null,
  tasks: [],
};
