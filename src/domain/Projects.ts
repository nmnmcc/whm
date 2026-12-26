/**
 * Work for a customer, or for nobody yet: what is to be done in it, the time
 * that was worked, what was said and kept there, and what it was billed.
 */
import { Array, DateTime, Duration, Number, Record, Schema, Struct } from "effect";

import * as Amount from "./Amount.ts";
import { costOf, Hours } from "./Billables.ts";
import { CalendarDate } from "./CalendarDate.ts";
import { DueBy } from "./DueBy.ts";
import {
  AdminId,
  BillableId,
  CustomerId,
  InvoiceId,
  OwnProjectStatusId,
  ProductId,
  ProjectFileId,
  ProjectId,
  ProjectMessageId,
  ProjectTaskId,
  ServiceId,
  TaskListId,
  TicketId,
  TimeEntryId,
} from "./Ids.ts";
import { Currency, Money } from "./Money.ts";
import { ordering } from "./Page.ts";
import { expects, fitting } from "./Problem.ts";
import { CustomerName, InvoiceName, ServiceName } from "./Reference.ts";
import { Colleague, TicketNumber } from "./Support.ts";
import * as Tax from "./Tax.ts";
import { Body, Line, Notes, OptionalLine, WebAddress } from "./Text.ts";
import { TicketStatus } from "./TicketStatus.ts";
import { TranslatedLine, TranslatedNotes } from "./Translated.ts";
import {
  Hue,
  Invoicing,
  PriceInvoicing,
  ProjectMeaning,
  ProjectPart,
  TaskState,
  UsualProjectStatus,
} from "./Vocabulary.ts";
import { RestDays, workday, type WorkTime, WorkWeek } from "./WorkTime.ts";

export const ProjectStatusId = Schema.Union([UsualProjectStatus, OwnProjectStatusId]);
export type ProjectStatusId = typeof ProjectStatusId.Type;

/** The status of a project, with all that is shown of it. */
export const ProjectStatus = Schema.Struct({
  id: ProjectStatusId,
  /** Is empty if wsctl has a word for it. */
  name: TranslatedNotes,
  hue: Schema.NullOr(Hue),
  meaning: ProjectMeaning,
});
export type ProjectStatus = typeof ProjectStatus.Type;

const looks = Struct.pick(ProjectStatus.fields, ["hue", "meaning"]);

/** A status that the operator adds. */
export const ProjectStatusInput = Schema.Struct({ name: TranslatedLine, ...looks });
export type ProjectStatusInput = typeof ProjectStatusInput.Type;

/** What can be changed of any status. One that wsctl gives by itself can do without a name, and keeps its meaning. */
export const ProjectStatusEdit = Schema.Struct({ name: TranslatedNotes, ...looks });
export type ProjectStatusEdit = typeof ProjectStatusEdit.Type;

/** How many projects have a status. */
export const ProjectStatusCount = Schema.Struct({ id: ProjectStatusId, projects: Schema.Int });
export type ProjectStatusCount = typeof ProjectStatusCount.Type;

/** What a status can mean. Those that wsctl gives by itself mean what their names say. */
export const meaningsOf = (id: ProjectStatusId): ReadonlyArray<ProjectMeaning> =>
  id === "open" ? ["open"] : id === "done" ? ["done"] : ProjectMeaning.literals;

/** What a customer pays for a project, in their currency. */
export const ProjectTerms = Schema.TaggedUnion({
  /** One price for all of it, however long it takes. */
  Fixed: { amount: Amount.Price, invoicing: PriceInvoicing },
  /** The time that is worked on it. Without a rate, an hour costs what the operator usually takes. */
  Hours: { rate: Schema.NullOr(Amount.Price) },
  Free: {},
  /** It is part of what they have ordered, and paid with that. */
  Ordered: {},
});
export type ProjectTerms = typeof ProjectTerms.Type;

export const ProjectCosts = Schema.Struct({
  terms: ProjectTerms,
  /** How many hours are agreed on. No more than they come to is billed of the time that is worked. */
  hours: Schema.NullOr(Hours),
});
export type ProjectCosts = typeof ProjectCosts.Type;

/** How the projects are billed that begin with a task list. */
export const ProjectWay = Schema.Literals(["Fixed", "Hours", "Free"]);
export type ProjectWay = typeof ProjectWay.Type;

/**
 * What may be billed at most of the time that is worked, if hours and what one of them costs are agreed on.
 *
 * **Example** (Eight hours at 43.00)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { Amount } from "#domain/Amount";
 * import { limitOf } from "#domain/Projects";
 *
 * const rate = Amount.make(4300);
 * deepStrictEqual(limitOf({ terms: { _tag: "Hours", rate }, hours: 8 }), 34_400);
 * deepStrictEqual(limitOf({ terms: { _tag: "Hours", rate }, hours: null }), null);
 * ```
 */
export const limitOf = ({ hours, terms }: ProjectCosts): Amount.Amount | null =>
  terms._tag === "Hours" && terms.rate !== null && hours !== null
    ? costOf({ _tag: "Hours", hours, rate: terms.rate })
    : null;

const usually = {
  currency: Currency,
  /** What an hour usually costs them. */
  rate: Schema.NullOr(Amount.Price),
};

/** Somebody who pays for a project, for staff who are about to begin one. */
export const ProjectPayer = Schema.Struct({
  ...usually,
  /** What a project costs them that begins with a list, if the list has a product that costs something once. */
  prices: Schema.Array(Schema.Struct({ taskListId: TaskListId, price: Amount.Price })),
});
export type ProjectPayer = typeof ProjectPayer.Type;

const about = {
  title: Line,
  customerId: Schema.NullOr(CustomerId),
  /** Who sees to it that it gets done. */
  assigneeId: Schema.NullOr(AdminId),
  status: ProjectStatusId,
  startsOn: CalendarDate,
  dueOn: Schema.NullOr(CalendarDate),
  /** The service of the customer that it is about. */
  serviceId: Schema.NullOr(ServiceId),
  /** Where the customer sees how far the work is, before everybody does. */
  draft: Schema.NullOr(WebAddress),
};

interface Span {
  readonly startsOn: CalendarDate;
  readonly dueOn: CalendarDate | null;
}

/** Nothing is due before it begins. */
export const dueAfterStart = fitting<Span>(
  "dueOn",
  "end_after_start",
  ({ dueOn, startsOn }) => dueOn === null || dueOn >= startsOn,
);

/** All that is said of what a project is about. */
export const ProjectBrief = Schema.Struct(about);
export type ProjectBrief = typeof ProjectBrief.Type;

/** What staff change of that. What is left out stays as it is. */
export const ProjectEdit = ProjectBrief.mapFields(Struct.map(Schema.optionalKey));
export type ProjectEdit = typeof ProjectEdit.Type;

/** What the customer of a project sees of it. */
export const ProjectParts = Schema.Array(ProjectPart);
export type ProjectParts = typeof ProjectParts.Type;

/** How many of the tasks are done. */
export const Progress = Schema.Struct({ tasks: Schema.Int, done: Schema.Int });
export type Progress = typeof Progress.Type;

/** A timer that runs, and whose it is. */
export const RunningTimer = Schema.Struct({ admin: Schema.NullOr(Colleague), startedAt: Schema.DateTimeUtc });
export type RunningTimer = typeof RunningTimer.Type;

const worked = {
  /** How many minutes were worked, without timers that run. */
  minutes: Schema.Int,
  /** Everyone has one at most. */
  timers: Schema.Array(RunningTimer),
};

/** What its line in the list and its own page both say of a project. */
const everywhere = {
  id: ProjectId,
  title: Schema.String,
  customer: Schema.NullOr(CustomerName),
  assignee: Schema.NullOr(Colleague),
  status: ProjectStatus,
  dueOn: Schema.NullOr(CalendarDate),
  progress: Progress,
  createdAt: Schema.DateTimeUtc,
};

/** A line in the list of projects. */
export const ProjectEntry = Schema.Struct({
  ...everywhere,
  /** Whether it goes on, and one of its tasks is up to the customer. */
  isWaiting: Schema.Boolean,
  ...worked,
  /**
   * What is not billed yet: the price of it, or the time that was worked. There is none without a customer, and none as
   * long as nobody has said what an hour costs.
   */
  unbilled: Schema.NullOr(Money),
});
export type ProjectEntry = typeof ProjectEntry.Type;

/** How a project stands: it goes on, it goes on and waits for its customer, or it is over. */
export const ProjectStanding = Schema.Literals(["unfinished", "waiting", "finished"]);
export type ProjectStanding = typeof ProjectStanding.Type;

/** The projects in the order that staff ask for. Those that are due on no day come after the rest. */
export const ProjectOrder = ordering({
  traits: { title: "text", customer: "text", dueOn: "number", begun: "age" },
  usual: { by: "begun", isDescending: true },
});

export const ProjectFilter = Schema.Struct({
  /** Part of the title, of what the customer is found by, or of a linked ticket. */
  search: Schema.optionalKey(OptionalLine),
  /** How it stands, or a status of the operator. */
  state: Schema.optionalKey(Schema.Union([ProjectStanding, ProjectStatusId])),
  /** Only those that the reader is given, has a task of, or watches. */
  only: Schema.optionalKey(Schema.Literal("mine")),
  /** Who is responsible. */
  assigneeId: Schema.optionalKey(AdminId),
  /** Only those that go on, and are due by then. */
  due: Schema.optionalKey(DueBy),
  /** Only those whose price, or time that was worked, is not billed yet. */
  billing: Schema.optionalKey(Schema.Literal("unbilled")),
  customerId: Schema.optionalKey(CustomerId),
  ticketId: Schema.optionalKey(TicketId),
  invoiceId: Schema.optionalKey(InvoiceId),
  ...ProjectOrder.fields,
});
export type ProjectFilter = typeof ProjectFilter.Type;

/** Who does a task: somebody who works on projects, or the customer. */
export const TaskHolder = Schema.Union([Schema.Literal("customer"), AdminId]);
export type TaskHolder = typeof TaskHolder.Type;

/** A task that is still to be done, on a project that goes on. */
export const ProjectTaskEntry = Schema.Struct({
  id: ProjectTaskId,
  title: Schema.String,
  project: Schema.Struct({ id: ProjectId, title: Schema.String }),
  assignee: Schema.NullOr(Colleague),
  /** Whether the customer does it. */
  isForCustomer: Schema.Boolean,
  dueOn: Schema.NullOr(CalendarDate),
  ...worked,
});
export type ProjectTaskEntry = typeof ProjectTaskEntry.Type;

/** What is due first comes first, and what is due on no day after the rest. */
export const ProjectTaskOrder = ordering({
  traits: { dueOn: "number" },
  usual: { by: "dueOn", isDescending: false },
});

export const ProjectTaskFilter = Schema.Struct({
  /** Words of what is to be done, or of the title of the project. */
  search: Schema.optionalKey(OptionalLine),
  /** Only those of the reader. */
  only: Schema.optionalKey(Schema.Literal("mine")),
  /** Who does them. */
  holder: Schema.optionalKey(TaskHolder),
  projectId: Schema.optionalKey(ProjectId),
  due: Schema.optionalKey(DueBy),
  ...ProjectTaskOrder.fields,
});
export type ProjectTaskFilter = typeof ProjectTaskFilter.Type;

/** How many projects, and how many tasks still to be done, whoever asks finds in some usual views of them. */
export const ProjectCounts = Schema.Struct({
  projects: Schema.Struct({
    unfinished: Schema.Int,
    mine: Schema.Int,
    waiting: Schema.Int,
    late: Schema.Int,
    unbilled: Schema.Int,
    finished: Schema.Int,
  }),
  tasks: Schema.Struct({ all: Schema.Int, mine: Schema.Int, late: Schema.Int, week: Schema.Int }),
});
export type ProjectCounts = typeof ProjectCounts.Type;

export const TaskInput = Schema.Struct({
  title: Line,
  assigneeId: Schema.NullOr(TaskHolder),
  dueOn: Schema.NullOr(CalendarDate),
  /** What the customer goes through before they confirm it. */
  checklist: Schema.Array(Line).check(Schema.isMaxLength(30), Schema.isUnique()),
});
export type TaskInput = typeof TaskInput.Type;

export const TaskView = Schema.Struct({
  id: ProjectTaskId,
  title: Schema.String,
  assignee: Schema.NullOr(Colleague),
  /** Whether the customer does it, who confirms it or gives it back. */
  isForCustomer: Schema.Boolean,
  checklist: Schema.Array(Schema.String),
  dueOn: Schema.NullOr(CalendarDate),
  doneAt: Schema.NullOr(Schema.DateTimeUtc),
  /** How long was worked on it. */
  minutes: Schema.Int,
});
export type TaskView = typeof TaskView.Type;

/**
 * How a task stands.
 *
 * **Example** (Work has begun once there is time of it)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { stateOfTask } from "#domain/Projects";
 *
 * const task = { doneAt: null, isForCustomer: false, minutes: 0 };
 * deepStrictEqual(stateOfTask(task), "open");
 * deepStrictEqual(stateOfTask({ ...task, minutes: 15 }), "begun");
 * deepStrictEqual(stateOfTask({ ...task, isForCustomer: true }), "waiting");
 * ```
 */
export const stateOfTask = ({
  doneAt,
  isForCustomer,
  minutes,
}: Pick<TaskView, "doneAt" | "isForCustomer" | "minutes">): TaskState =>
  doneAt !== null ? "done" : isForCustomer ? "waiting" : minutes > 0 ? "begun" : "open";

/** What a customer has said of a task of theirs. */
export const TaskAnswer = Schema.Struct({
  /** Its title at that time. */
  task: Schema.String,
  /** Whether they have confirmed it. Otherwise they have given it back. */
  isConfirmed: Schema.Boolean,
  checklist: Schema.Array(Schema.Struct({ text: Schema.String, isTicked: Schema.Boolean })),
  /** When they would like it to happen. */
  wishedFor: Schema.NullOr(Schema.DateTimeUtc),
});
export type TaskAnswer = typeof TaskAnswer.Type;

/** Not everything has to be ticked for a task to be confirmed. Whoever gives it back says why. */
export const TaskAnswerInput = Schema.Struct({
  isConfirmed: Schema.Boolean,
  /** The lines of its list that are ticked. */
  ticked: Schema.UniqueArray(Line),
  wishedFor: Schema.NullOr(Schema.DateTimeUtc),
  note: Notes,
}).check(fitting("note", "some_text", ({ isConfirmed, note }) => isConfirmed || /\S/.test(note)));
export type TaskAnswerInput = typeof TaskAnswerInput.Type;

export const ProjectInput = Schema.Struct({
  ...about,
  /**
   * What its customer pays, which only those can say who may bill projects. Without it, that is what its task list says,
   * whose fixed price is that of its product, and without a list the time that is worked.
   */
  costs: Schema.NullOr(ProjectCosts),
  /** The ticket that it comes from, whose customer it is for. */
  ticketId: Schema.NullOr(TicketId),
  /** The list that it begins with. Its tasks are among those of the project as far as staff want them. */
  taskListId: Schema.NullOr(TaskListId),
  /** The tasks that it begins with, in the order in which they stand. */
  tasks: Schema.Array(TaskInput).check(Schema.isMaxLength(100)),
}).check(dueAfterStart);
export type ProjectInput = typeof ProjectInput.Type;

/** The tasks of a project in the order in which they stand from now on. */
export const TaskOrder = Schema.Struct({ tasks: Schema.Array(ProjectTaskId).check(Schema.isUnique()) });
export type TaskOrder = typeof TaskOrder.Type;

/** Whole minutes from one moment to another, as time is shown and billed. */
export const minutesBetween = (start: DateTime.Utc, end: DateTime.Utc): number =>
  Math.round(Duration.toMinutes(DateTime.distance(start, end)));

/** How many minutes somebody can enter at once, so that a day that was typed wrong is seen. */
const mostAtOnce = 24 * 60;

const Clock = Schema.TaggedStruct("Clock", { startedAt: Schema.DateTimeUtc, endedAt: Schema.DateTimeUtc });

/** When somebody has worked: from one moment to another, or some minutes of a day if nobody has written down when. */
export const TimeSpan = Schema.Union([
  Clock.check(
    fitting("endedAt", "end_after_start", ({ endedAt, startedAt }) => minutesBetween(startedAt, endedAt) > 0),
    fitting("endedAt", "one_day", ({ endedAt, startedAt }) => minutesBetween(startedAt, endedAt) <= mostAtOnce),
  ),
  Schema.TaggedStruct("Day", {
    day: CalendarDate,
    minutes: Schema.Int.check(
      Schema.isGreaterThan(0),
      Schema.makeFilter((minutes) => minutes <= mostAtOnce, expects("one_day")),
    ),
  }),
]);
export type TimeSpan = typeof TimeSpan.Type;

/** Time that was worked, entered afterwards. */
export const TimeInput = Schema.Struct({
  adminId: AdminId,
  taskId: Schema.NullOr(ProjectTaskId),
  span: TimeSpan,
  /** What was done, which only staff read. */
  note: Notes,
  /** Whether it is billed where the time of a project is. Otherwise it counts, and costs nothing. */
  isCharged: Schema.Boolean,
});
export type TimeInput = typeof TimeInput.Type;

/** A timer that begins now. */
export const TimerInput = Schema.Struct({ taskId: Schema.NullOr(ProjectTaskId) });
export type TimerInput = typeof TimerInput.Type;

/** When somebody has worked, or since when they do. */
export const EntrySpan = Schema.TaggedUnion({
  Clock: { startedAt: Schema.DateTimeUtc, endedAt: Schema.DateTimeUtc },
  Day: { day: CalendarDate, minutes: Schema.Int },
  /** The timer still runs. */
  Running: { startedAt: Schema.DateTimeUtc },
});
export type EntrySpan = typeof EntrySpan.Type;

/** How long that is. What still runs counts until now. */
export const minutesIn = (span: EntrySpan, now: DateTime.Utc): number =>
  EntrySpan.match(span, {
    Clock: ({ endedAt, startedAt }) => minutesBetween(startedAt, endedAt),
    Day: ({ minutes }) => minutes,
    // Whoever looks may have a clock that is behind.
    Running: ({ startedAt }) => Math.max(0, minutesBetween(startedAt, now)),
  });

export const TimeEntryView = Schema.Struct({
  id: TimeEntryId,
  /** Is not known if the account of whoever worked does not exist any more. */
  admin: Schema.NullOr(Colleague),
  taskId: Schema.NullOr(ProjectTaskId),
  span: EntrySpan,
  note: Schema.String,
  isCharged: Schema.Boolean,
  /** What it was billed as, and what of that falls on it. Time that was billed does not change any more. */
  billed: Schema.NullOr(Schema.Struct({ billableId: BillableId, amount: Amount.Amount })),
});
export type TimeEntryView = typeof TimeEntryView.Type;

/** How an entry of time stands where time is billed. */
export const TimeState = Schema.Literals(["running", "unbilled", "billed", "free"]);
export type TimeState = typeof TimeState.Type;

export const stateOfTime = ({
  billed,
  isCharged,
  span,
}: Pick<TimeEntryView, "billed" | "isCharged" | "span">): TimeState =>
  billed !== null ? "billed" : !isCharged ? "free" : span._tag === "Running" ? "running" : "unbilled";

/** Time that becomes billable items, one for each task. */
export const TimeBilling = Schema.Struct({
  entries: Schema.Array(TimeEntryId).check(Schema.isMinLength(1), Schema.isUnique()),
  /** What an hour costs, in the currency of the customer. */
  rate: Amount.Price,
  taxable: Schema.Boolean,
  invoicing: Invoicing,
});
export type TimeBilling = typeof TimeBilling.Type;

/**
 * Hours with two decimals, as billable items count them, for some minutes.
 *
 * **Example** (A minute is not given away)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { hoursOf } from "#domain/Projects";
 *
 * deepStrictEqual(hoursOf(90), 1.5);
 * deepStrictEqual(hoursOf(1), 0.02);
 * deepStrictEqual(hoursOf(20), 0.34);
 * ```
 */
export const hoursOf = (minutes: number): number => Math.ceil((minutes * 100) / 60) / 100;

/** For how long timers have run in whole minutes, as time is shown and billed. */
export const runningFor = (timers: ReadonlyArray<RunningTimer>, now: DateTime.Utc): number =>
  Number.sumAll(Array.map(timers, ({ startedAt }) => minutesBetween(startedAt, now)));

/** What the minutes of some tasks come to. Those of each are billed together. */
export const costOfTasks = (minutes: ReadonlyArray<number>, rate: Amount.Amount): Amount.Amount =>
  Amount.sumAll(Array.map(minutes, (each) => costOf({ _tag: "Hours", hours: hoursOf(each), rate })));

/** Some time, and what it comes to. */
export interface Worked {
  readonly minutes: number;
  readonly amount: Amount.Amount;
}

/**
 * How much time was worked, and what it costs. A timer that runs counts until now. Each task is one item, as time is
 * billed.
 *
 * **Example** (Twice ten minutes of a task are twenty)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { DateTime } from "effect";
 *
 * import { Amount } from "#domain/Amount";
 * import { EntrySpan, workedIn } from "#domain/Projects";
 *
 * const at = (time: string) => DateTime.makeUnsafe(`2026-05-04T${time}Z`);
 * const { Clock, Running } = EntrySpan.cases;
 * const time = [
 *   { taskId: null, span: Clock.make({ startedAt: at("09:00"), endedAt: at("09:10") }) },
 *   { taskId: null, span: Running.make({ startedAt: at("10:00") }) },
 * ];
 * deepStrictEqual(workedIn(time, Amount.make(6000), at("10:10")), { minutes: 20, amount: 2040 });
 * ```
 */
export const workedIn = (
  time: ReadonlyArray<Pick<TimeEntryView, "span" | "taskId">>,
  rate: Amount.Amount,
  now: DateTime.Utc,
): Worked => {
  const tasks = Array.map(Record.values(Array.groupBy(time, ({ taskId }): string => taskId ?? "")), (entries) =>
    Number.sumAll(Array.map(entries, ({ span }) => minutesIn(span, now))),
  );
  return {
    minutes: Number.sumAll(tasks),
    amount: costOfTasks(tasks, rate),
  };
};

export const ProjectMessageInput = Schema.Struct({
  message: Body,
  /** Whether the customer reads it too, as far as the operator shows them messages. Otherwise only staff do. */
  toCustomer: Schema.Boolean,
});
export type ProjectMessageInput = typeof ProjectMessageInput.Type;

/** What a customer writes about a project. */
export const OwnProjectMessage = Schema.Struct({ message: Body });
export type OwnProjectMessage = typeof OwnProjectMessage.Type;

/** Who has written something in a project, or has put it there. */
const by = {
  /** Whether it was the operator, and not the customer. */
  isStaff: Schema.Boolean,
  /** What they are called, unless they are gone. */
  name: Schema.NullOr(Schema.String),
};

const written = {
  id: ProjectMessageId,
  ...by,
  message: Schema.String,
  /** What the customer has said of a task with it. */
  answer: Schema.NullOr(TaskAnswer),
  createdAt: Schema.DateTimeUtc,
};

export const OwnProjectMessageView = Schema.Struct(written);
export type OwnProjectMessageView = typeof OwnProjectMessageView.Type;

export const ProjectMessageView = Schema.Struct({
  ...written,
  /** Whether customer and staff both read it. Otherwise it stays among staff, with its files. */
  toCustomer: Schema.Boolean,
  /** What came with it. */
  files: Schema.Array(Schema.Struct({ id: ProjectFileId, name: Schema.String, size: Schema.Int })),
});
export type ProjectMessageView = typeof ProjectMessageView.Type;

export const ProjectFileView = Schema.Struct({
  id: ProjectFileId,
  name: Schema.String,
  size: Schema.Int,
  /** Who has added it. */
  by: Schema.Struct(by),
  createdAt: Schema.DateTimeUtc,
});
export type ProjectFileView = typeof ProjectFileView.Type;

export const ProjectTicket = Schema.Struct({
  id: TicketId,
  number: TicketNumber,
  subject: Schema.String,
  status: TicketStatus,
});
export type ProjectTicket = typeof ProjectTicket.Type;

export const ProjectInvoice = Schema.Struct({
  ...InvoiceName.fields,
  total: Money,
  issuedOn: Schema.NullOr(CalendarDate),
  /** Whether staff linked it, which they can undo. Otherwise it has time of the project on it. */
  isLinked: Schema.Boolean,
});
export type ProjectInvoice = typeof ProjectInvoice.Type;

export const TicketLink = Schema.Struct({ ticketId: TicketId });
export type TicketLink = typeof TicketLink.Type;

export const InvoiceLink = Schema.Struct({ invoiceId: InvoiceId });
export type InvoiceLink = typeof InvoiceLink.Type;

export const ProjectView = Schema.Struct({
  ...everywhere,
  startsOn: CalendarDate,
  service: Schema.NullOr(ServiceName),
  draft: Schema.NullOr(Schema.String),
  /** What its customer sees of it. None if there is no customer, or if the operator shows them no projects. */
  shown: Schema.NullOr(ProjectParts),
  watchers: Schema.Array(Colleague),
  tasks: Schema.Array(TaskView),
  time: Schema.Array(TimeEntryView),
  /** The newest first. */
  messages: Schema.Array(ProjectMessageView),
  files: Schema.Array(
    Schema.Struct({
      ...ProjectFileView.fields,
      /** The member of staff who has added it. They may remove it again. */
      adminId: Schema.NullOr(AdminId),
      /** Whether it came with a note, which the customer does not see. */
      isNote: Schema.Boolean,
    }),
  ),
  /** None for those who may not see tickets. */
  tickets: Schema.NullOr(Schema.Array(ProjectTicket)),
  /** None for those who may not see invoices, and for a project without a customer. */
  invoices: Schema.NullOr(Schema.Array(ProjectInvoice)),
  costs: ProjectCosts,
  /** What was billed so far, if there is a customer to bill it to, in their currency. */
  billing: Schema.NullOr(
    Schema.Struct({
      ...usually,
      billed: Amount.Amount,
      /** How many billable items that makes. */
      items: Schema.Int,
      /** When they get their next invoice, if anything is invoiced to them by itself. */
      nextInvoiceOn: Schema.NullOr(CalendarDate),
      /** Whether the price of all of it was billed, which cannot change any more then. */
      isPriceBilled: Schema.Boolean,
      /** What they pay on it. */
      taxes: Tax.Policy,
    }),
  ),
});
export type ProjectView = typeof ProjectView.Type;

/** What a customer pays for a project. */
export const ProjectFee = Schema.Struct({
  currency: Currency,
  /** What all of it costs, however long it takes. Time is not billed then. */
  price: Schema.NullOr(Amount.Amount),
  /** What an hour costs, and what may be billed at most. */
  rate: Schema.NullOr(Amount.Amount),
  limit: Schema.NullOr(Amount.Amount),
  /** What was billed so far, and for how many minutes. */
  billed: Amount.Amount,
  minutes: Schema.Int,
});
export type ProjectFee = typeof ProjectFee.Type;

/** A project as its customer sees it in the list. */
export const OwnProjectEntry = Schema.Struct({
  id: ProjectId,
  title: Schema.String,
  /** Who sees to it that it gets done. */
  assignee: Schema.NullOr(Schema.String),
  service: Schema.NullOr(ServiceName),
  status: ProjectStatus,
  startsOn: CalendarDate,
  dueOn: Schema.NullOr(CalendarDate),
  progress: Progress,
  /** The tasks that wait for the customer, if the operator shows them tasks. */
  waiting: Schema.Array(Schema.Struct({ id: ProjectTaskId, title: Schema.String, dueOn: Schema.NullOr(CalendarDate) })),
  /** None as long as nothing was agreed on or billed. */
  fee: Schema.NullOr(ProjectFee),
});
export type OwnProjectEntry = typeof OwnProjectEntry.Type;

export const OwnProjectFilter = Schema.Struct({
  state: Schema.optionalKey(Schema.Literals(["open", "done"])),
  before: Schema.optionalKey(ProjectId),
});
export type OwnProjectFilter = typeof OwnProjectFilter.Type;

/** How many projects of a customer go on, and how many are done. */
export const OwnProjectSummary = Schema.Struct({ open: Schema.Int, done: Schema.Int });
export type OwnProjectSummary = typeof OwnProjectSummary.Type;

/** A task as the customer sees it. */
export const OwnTaskView = Schema.Struct({
  ...Struct.pick(TaskView.fields, ["id", "title", "isForCustomer", "checklist", "dueOn"]),
  /** Who of the staff does it. */
  assignee: Schema.NullOr(Schema.String),
  state: TaskState,
});
export type OwnTaskView = typeof OwnTaskView.Type;

/** A project as its customer sees it. Each part is there if the operator shows it to customers. */
export const OwnProjectView = Schema.Struct({
  ...OwnProjectEntry.fields,
  /** The day of the next invoice with anything that was billed for it, if one is still to come. */
  invoicedOn: Schema.NullOr(CalendarDate),
  draft: Schema.NullOr(Schema.String),
  tasks: Schema.NullOr(Schema.Array(OwnTaskView)),
  /** Time that was worked, without timers that run. */
  time: Schema.NullOr(
    Schema.Array(
      Schema.Struct({
        id: TimeEntryId,
        name: Schema.NullOr(Schema.String),
        task: Schema.NullOr(Schema.String),
        day: CalendarDate,
        minutes: Schema.Int,
      }),
    ),
  ),
  files: Schema.NullOr(Schema.Array(ProjectFileView)),
  /** What both sides have written to each other, the first message first. */
  messages: Schema.NullOr(Schema.Array(OwnProjectMessageView)),
  /** The tickets that it came from, as far as the reader sees tickets. */
  tickets: Schema.Array(Schema.Struct({ number: TicketNumber, subject: Schema.String, openedOn: CalendarDate })),
});
export type OwnProjectView = typeof OwnProjectView.Type;

export const TaskListItem = Schema.Struct({
  title: Line,
  /** How many working days after the project begins the task is due. Without a number it has no day. */
  days: Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 1000 }))),
  /** Who does it. Without anybody, it is whoever is responsible for the project. */
  assigneeId: Schema.NullOr(AdminId),
});
export type TaskListItem = typeof TaskListItem.Type;

/** Who is responsible for a project that begins with a list: somebody, or whoever has the fewest open ones. */
export const Responsible = Schema.Union([Schema.Literal("fewest"), AdminId]);
export type Responsible = typeof Responsible.Type;

/** Tasks that projects can begin with, or take later. */
export const TaskListInput = Schema.Struct({
  name: Line,
  /** Whoever orders this product gets a project that begins with the list. */
  productId: Schema.NullOr(ProductId),
  way: ProjectWay,
  responsible: Schema.NullOr(Responsible),
  tasks: Schema.Array(TaskListItem).check(Schema.isMinLength(1), Schema.isMaxLength(100)),
});
export type TaskListInput = typeof TaskListInput.Type;

export const TaskListView = Schema.Struct({
  id: TaskListId,
  ...TaskListInput.fields,
  /** How many projects have begun with it. */
  projects: Schema.Int,
  /** Who would be responsible for the next one. */
  nextId: Schema.NullOr(AdminId),
});
export type TaskListView = typeof TaskListView.Type;

/** A product that a task list can belong to, with its price if it costs something once. */
export const TaskListProduct = Schema.Struct({ id: ProductId, name: TranslatedLine, price: Schema.NullOr(Money) });
export type TaskListProduct = typeof TaskListProduct.Type;

/** On which days somebody works, from which the days of a task list are counted. */
export const Workdays = Schema.Struct({ week: WorkWeek, restDays: RestDays });
export type Workdays = typeof Workdays.Type;

/** When a task of a list is due in a project that begins on some day. */
export const dueOf = (
  { days }: Pick<TaskListItem, "days">,
  startsOn: CalendarDate,
  time: Pick<WorkTime, "restDays" | "week">,
): CalendarDate | null => (days === null ? null : workday(time, startsOn, days));

/**
 * The tasks of a list with the days on which they are due in a project that begins on some day.
 *
 * **Example** (A task that is due at once, and one that has no day)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { CalendarDate } from "#domain/CalendarDate";
 * import { laidOut } from "#domain/Projects";
 * import { always } from "#domain/WorkTime";
 *
 * const tasks = [
 *   { title: "Copy the files", days: 1, assigneeId: null },
 *   { title: "Tidy up", days: null, assigneeId: null },
 * ];
 *
 * deepStrictEqual(laidOut(tasks, CalendarDate.make("2026-03-06"), { week: always, restDays: [] }), [
 *   { title: "Copy the files", assigneeId: null, dueOn: "2026-03-07" },
 *   { title: "Tidy up", assigneeId: null, dueOn: null },
 * ]);
 * ```
 */
export const laidOut = (
  tasks: ReadonlyArray<TaskListItem>,
  startsOn: CalendarDate,
  time: Pick<WorkTime, "restDays" | "week">,
): ReadonlyArray<Pick<TaskInput, "dueOn"> & Pick<TaskListItem, "assigneeId" | "title">> =>
  Array.map(tasks, ({ assigneeId, days, title }) => ({
    title,
    assigneeId,
    dueOn: dueOf({ days }, startsOn, time),
  }));

/** The last of the days on which tasks are due, on which a project is due that has no other day. */
export const lastDay = <Day extends string>(days: ReadonlyArray<Day | null>): Day | null =>
  Array.reduce(days, null, (last: Day | null, day) => (day !== null && (last === null || day > last) ? day : last));

export const TaskListChoice = Schema.Struct({ taskListId: TaskListId });
export type TaskListChoice = typeof TaskListChoice.Type;

/** Keeps the tasks of a project as a list for others. */
export const TaskListOfProject = Schema.Struct({ name: Line });
export type TaskListOfProject = typeof TaskListOfProject.Type;
