/** What the staff plan and note down among themselves. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { CalendarEventInput, CalendarEventView, CalendarWindow, DayEntries } from "../Calendar.ts";
import { Forbidden, NotFound, Refused } from "../Errors.ts";
import { ActivityId, AdminId, BoardNoteId, CalendarEventId, RoleId, SavedViewId, TodoId, TodoStepId } from "../Ids.ts";
import { ActivityEntry } from "../Logs.ts";
import { BoardFilter, BoardNoteInput, BoardNoteView, Notebook } from "../Notes.ts";
import { Page } from "../Page.ts";
import { SavedViewEntry, SavedViewInput, ViewConditions, ViewedList, ViewMatches } from "../SavedViews.ts";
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

const error = [Refused, NotFound];
const todo = { id: TodoId };
const event = { id: CalendarEventId };
const note = { id: BoardNoteId };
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
     * What each day has, from one day to another: events, to-dos, and the
     * services, add-ons and domains whose next period begins. Days that have
     * nothing are left out.
     */
    HttpApiEndpoint.get("calendar", "/calendar", {
      query: CalendarWindow,
      success: Schema.Array(DayEntries),
      error,
    }),
    /** An event of the calendar. */
    HttpApiEndpoint.get("event", "/calendar-events/:id", { params: event, success: CalendarEventView, error }),
    /** Adds an event to the calendar. */
    HttpApiEndpoint.post("addEvent", "/calendar-events", {
      payload: CalendarEventInput,
      success: CalendarEventId,
      error,
    }).annotate(NeedsOfStaff, "any"),
    /** Changes an event of the calendar. */
    HttpApiEndpoint.put("editEvent", "/calendar-events/:id", {
      params: event,
      payload: CalendarEventInput,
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
    /** The notes on the board that the one who asks may read. */
    HttpApiEndpoint.get("board", "/board", { query: BoardFilter, success: Schema.Array(BoardNoteView), error }),
    /** The names of all roles, as a note or a view can be for those who have one of them. */
    HttpApiEndpoint.get("roleNames", "/role-names", {
      success: Schema.Array(Schema.Struct({ id: RoleId, name: Schema.String })),
      error,
    }),
    /** Puts a note on the board, for all administrators or only for some roles. */
    HttpApiEndpoint.post("addNote", "/board", { payload: BoardNoteInput, success: BoardNoteId, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Changes a note on the board. */
    HttpApiEndpoint.put("editNote", "/board/:id", { params: note, payload: BoardNoteInput, error }).annotate(
      NeedsOfStaff,
      "any",
    ),
    /** Takes a note off the board. */
    HttpApiEndpoint.delete("removeNote", "/board/:id", { params: note, error }).annotate(NeedsOfStaff, "any"),
    /** The own notebook. */
    HttpApiEndpoint.get("notebook", "/notebook", { success: Notebook, error }),
    /** Keeps what an administrator writes down for themselves. */
    HttpApiEndpoint.put("write", "/notebook", { payload: Notebook, error }).annotate(NeedsOfStaff, "any"),
    /** The notebook of somebody else. */
    HttpApiEndpoint.get("notebookOf", "/admins/:id/notebook", {
      params: { id: AdminId },
      success: Schema.Struct({ ...Notebook.fields, name: Schema.String }),
      error,
    }).annotate(NeedsOfStaff, "all"),
  )
  .annotate(AreaOfStaff, "any")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}
