/** What the staff plan and note down among themselves. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import {
  CalendarEventInput,
  CalendarEventView,
  CalendarWindow,
  DayEntries,
  EventTime,
  PlacedEvent,
} from "../Calendar.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import {
  ActivityId,
  CalendarEventId,
  SavedViewId,
  StaffNoteId,
  StaffNoteVersionId,
  TodoId,
  TodoStepId,
} from "../Ids.ts";
import { ActivityEntry } from "../Logs.ts";
import {
  PinnedNote,
  StaffNoteFilter,
  StaffNoteInput,
  StaffNotes,
  StaffNoteText,
  StaffNoteVersion,
  StaffNoteView,
  TickedBox,
} from "../Notes.ts";
import { Page } from "../Page.ts";
import { RoleName } from "../Reader.ts";
import { SavedViewEntry, SavedViewInput, ViewConditions, ViewedList, ViewMatches } from "../SavedViews.ts";
import { Refusals, some } from "../Several.ts";
import { Colleague } from "../Support.ts";
import { StepDone, TodoFilter, TodoInput, TodosDone, TodoView } from "../Todos.ts";
import { QueueLook } from "../Vocabulary.ts";
import {
  AssigneeFilter,
  Assigning,
  DoneFilter,
  Planning,
  QueueCounts,
  QueueCountsFilter,
  QueueEntry,
  QueueFilter,
  QueueOrder,
  QueueRefusals,
} from "../Workbench.ts";
import { AreaOfStaff, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Calendar } from "./Files.ts";

const error = [Refused, NotFound];
const todo = { id: TodoId };
const event = { id: CalendarEventId };
const note = { id: StaffNoteId };
const view = { id: SavedViewId };

export class PlanningApi extends HttpApiGroup.make("planning")
  .add(
    /** What is to be done, by the day until which, or what is done, the latest first. */
    HttpApiEndpoint.get("todos", "/todos", { query: TodoFilter, success: Page(TodoView), error }),
    /** One to-do. */
    HttpApiEndpoint.get("todo", "/todos/:id", { params: todo, success: TodoView, error }),
    /** What was done with a to-do, the latest first. */
    HttpApiEndpoint.get("todoLog", "/todos/:id/log", {
      params: todo,
      query: { before: Schema.optionalKey(ActivityId) },
      success: Page(ActivityEntry),
      error,
    }),
    /** Adds a to-do, which can be about a record and consist of steps. */
    HttpApiEndpoint.post("addTodo", "/todos", { payload: TodoInput, success: TodoId, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * Changes a to-do. A step that has its ID stays done if it was, one without is new, and one that is missing goes. Whoever
     * gets the to-do by this has a mail about it.
     */
    HttpApiEndpoint.put("editTodo", "/todos/:id", { params: todo, payload: TodoInput, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Says that some to-dos are done, or are not after all. */
    HttpApiEndpoint.put("settleTodos", "/queue/todos", { payload: TodosDone, error }).annotate(NeedsOfStaff, "any"),
    /** Says that a step of a to-do is done, or is not after all. */
    HttpApiEndpoint.put("settleStep", "/todos/:id/steps/:stepId", {
      params: { ...todo, stepId: TodoStepId },
      payload: StepDone,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Deletes a to-do. */
    HttpApiEndpoint.delete("removeTodo", "/todos/:id", { params: todo, error }).annotate(NeedsOfStaff, "any"),
    /**
     * What each day has, from one day to another: events and planned work,
     * what the staff have to do by then, what the daily work does, and the
     * services and domains that are renewed or expire. Days that have nothing
     * are left out.
     */
    HttpApiEndpoint.get("calendar", "/calendar", {
      query: CalendarWindow,
      success: Schema.Array(DayEntries),
      error,
    }),
    /** An event of the calendar. */
    HttpApiEndpoint.get("event", "/calendar-events/:id", { params: event, success: CalendarEventView, error }),
    /** Adds an event to the calendar, or publishes it as planned work instead. */
    HttpApiEndpoint.post("addEvent", "/calendar-events", {
      payload: CalendarEventInput,
      success: PlacedEvent,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Changes an event of the calendar, or publishes it as planned work, which takes its place. */
    HttpApiEndpoint.put("editEvent", "/calendar-events/:id", {
      params: event,
      payload: CalendarEventInput,
      success: PlacedEvent,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Moves an event to another time. One that comes again is moved with all of its repetitions. */
    HttpApiEndpoint.put("moveEvent", "/calendar-events/:id/time", {
      params: event,
      payload: EventTime,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Deletes an event of the calendar. */
    HttpApiEndpoint.delete("removeEvent", "/calendar-events/:id", { params: event, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Those to whom something can be given, or something that waits of a kind that not everybody sees. */
    HttpApiEndpoint.get("assignees", "/assignees", {
      query: AssigneeFilter,
      success: Schema.Array(Colleague),
      error,
    }),
    /**
     * What waits for the one who asks, of every kind that they may see: what is due first, and then what waits longest.
     * All invoices that are late are one entry for each administrator who looks after some, unless only invoices are
     * asked for.
     */
    HttpApiEndpoint.get("queue", "/queue", { query: QueueFilter, success: QueueOrder.Part(QueueEntry), error }),
    /** How much of each kind waits for the one who asks. */
    HttpApiEndpoint.get("queueCounts", "/queue/counts", { query: QueueCountsFilter, success: QueueCounts, error }),
    /** What the staff did on a day, the latest first, as far as the one who asks may see it. */
    HttpApiEndpoint.get("queueDone", "/queue/done", { query: DoneFilter, success: Page(ActivityEntry), error }),
    /**
     * Gives some of what waits to an administrator who may see it, or to nobody. What does not wait any more is left as
     * it is. It needs what it takes to do that work, such as `support.change` for a ticket. To-dos need nothing.
     */
    HttpApiEndpoint.put("assignWork", "/queue/assignee", {
      payload: Assigning,
      success: QueueRefusals,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Says until which day some of what waits has to be done. It needs what it takes to do that work. */
    HttpApiEndpoint.put("scheduleWork", "/queue/due", {
      payload: Planning,
      success: QueueRefusals,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Whether the one who asks goes through what waits as a list alone, or with the entry that they are at beside it. */
    HttpApiEndpoint.put("lookAtQueue", "/queue/look", { payload: Schema.Struct({ look: QueueLook }), error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * The views of a list that the one who asks has kept, and those that others have made for them, with how many entries
     * they see in each. Whoever may not see the list may not see its views.
     */
    HttpApiEndpoint.get("views", "/views", {
      query: { list: ViewedList },
      success: Schema.Array(SavedViewEntry),
      error: [...error, Forbidden],
    }),
    /** Keeps what a list is narrowed down to under a name. It needs the right to see the list. */
    HttpApiEndpoint.post("addView", "/views", {
      payload: SavedViewInput,
      success: SavedViewId,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Changes a view. */
    HttpApiEndpoint.put("editView", "/views/:id", {
      params: view,
      payload: SavedViewInput,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /** Deletes a view, and nothing of what is in it. */
    HttpApiEndpoint.delete("removeView", "/views/:id", { params: view, error }).annotate(NeedsOfStaff, "any"),
    /** How many entries a view would have. It changes nothing. */
    HttpApiEndpoint.post("matches", "/view-matches", {
      payload: ViewConditions,
      success: ViewMatches,
      error: [...error, Forbidden],
    }).annotate(NeedsOfStaff, "any"),
    /**
     * The notes that the one who asks may read: the pinned ones, and then what was saved last. What a colleague alone reads
     * is in it only for who may do everything, and only if notes of that author are asked for.
     */
    HttpApiEndpoint.get("notes", "/notes", { query: StaffNoteFilter, success: StaffNotes, error }),
    /** The names of all roles, as a note or a view can be for those who have one of them. */
    HttpApiEndpoint.get("roleNames", "/role-names", {
      success: Schema.Array(RoleName),
      error,
    }),
    /** A note with its text and a list of its versions. */
    HttpApiEndpoint.get("note", "/notes/:id", { params: note, success: StaffNoteView, error }),
    /** What a note said at some time, and what it said before that. It is only there for whoever may change the note. */
    HttpApiEndpoint.get("noteVersion", "/notes/:id/versions/:version", {
      params: { ...note, version: StaffNoteVersionId },
      success: StaffNoteVersion,
      error,
    }),
    /** Writes a note, for the one who does so alone, for a role or for everyone. */
    HttpApiEndpoint.post("addNote", "/notes", { payload: StaffNoteInput, success: StaffNoteId, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * Changes a note with who reads it and all else that is up to whoever
     * wrote it. Only they do that, and whoever may do everything. If it says
     * something else then, what it said is kept as a version.
     */
    HttpApiEndpoint.put("editNote", "/notes/:id", { params: note, payload: StaffNoteInput, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /**
     * Changes what a note says, and nothing else of it. Those who read it may
     * do that if its author lets them. What it said is kept as a version.
     */
    HttpApiEndpoint.put("writeNote", "/notes/:id/text", { params: note, payload: StaffNoteText, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Puts a note before all others, or back among them. Only whoever wrote it does that, and whoever may do everything. */
    HttpApiEndpoint.put("pinNote", "/notes/:id/pin", { params: note, payload: PinnedNote, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Ticks one of the boxes in a note, or takes the tick away. It makes no version. */
    HttpApiEndpoint.put("tickBox", "/notes/:id/box", { params: note, payload: TickedBox, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Deletes some notes with their versions. Answers those that belong to others, which stay. */
    HttpApiEndpoint.post("removeNotes", "/notes/removal", {
      payload: Schema.Struct({ notes: some(StaffNoteId) }),
      success: Refusals(StaffNoteId),
      error,
    }).annotate(NeedsOfStaff, "any"),
  )
  .annotate(AreaOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The calendar of an administrator for calendar programs, which are signed in nowhere. */
export class CalendarProgramsApi extends HttpApiGroup.make("calendarPrograms").add(
  /** The calendar as iCalendar, with the last month and the next year. */
  HttpApiEndpoint.get("calendar", "/calendars/staff/:token", {
    params: { token: Schema.Redacted(Schema.String) },
    success: Calendar,
    error,
  }),
) {}
