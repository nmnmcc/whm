/** Projects: for the staff who work on them, and for the customers whom the operator shows theirs. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import {
  ActivityId,
  CustomerId,
  OwnProjectStatusId,
  ProjectFileId,
  ProjectId,
  ProjectMessageId,
  ProjectTaskId,
  TaskListId,
  TimeEntryId,
} from "../Ids.ts";
import { ActivityEntry } from "../Logs.ts";
import { Page } from "../Page.ts";
import {
  InvoiceLink,
  OwnProjectEntry,
  OwnProjectFilter,
  OwnProjectMessage,
  OwnProjectSummary,
  OwnProjectView,
  ProjectCosts,
  ProjectEdit,
  ProjectCounts,
  ProjectEntry,
  ProjectFilter,
  ProjectOrder,
  ProjectTaskEntry,
  ProjectTaskFilter,
  ProjectTaskOrder,
  ProjectInput,
  ProjectMessageInput,
  ProjectPayer,
  ProjectStatusEdit,
  ProjectStatusId,
  ProjectStatusInput,
  ProjectStatus,
  ProjectStatusCount,
  ProjectView,
  TaskAnswerInput,
  TaskInput,
  TaskListChoice,
  TaskListInput,
  TaskListOfProject,
  TaskListProduct,
  TaskListView,
  TaskOrder,
  TicketLink,
  TimeBilling,
  TimeInput,
  TimerInput,
  Workdays,
} from "../Projects.ts";
import { Colleague } from "../Support.ts";
import { ProjectPart } from "../Vocabulary.ts";
import {
  AreaOfCustomer,
  AreaOfStaff,
  CustomerAccess,
  NeedsOfCustomer,
  NeedsOfStaff,
  StaffAccess,
  StaffIdentity,
  WithinWebsite,
} from "./Access.ts";
import { orderOf } from "./Catalog.ts";
import { Download, OnlyFiles, UploadLimit, withFiles } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: ProjectId };
const ofTask = { ...params, taskId: ProjectTaskId };
const ofEntry = { ...params, entryId: TimeEntryId };
const ofFile = { ...params, fileId: ProjectFileId };

/** Projects, for the staff who work on them. */
export class ProjectsApi extends HttpApiGroup.make("projects")
  .add(
    /** The projects that the administrator may see. */
    HttpApiEndpoint.get("list", "/projects", {
      query: ProjectFilter,
      success: ProjectOrder.Part(ProjectEntry),
      error,
    }),
    /** What is still to be done on the projects that the administrator may see. */
    HttpApiEndpoint.get("tasks", "/project-tasks", {
      query: ProjectTaskFilter,
      success: ProjectTaskOrder.Part(ProjectTaskEntry),
      error,
    }),
    /** How many projects and tasks there are: those that go on, those of the administrator, those that are late, and others. */
    HttpApiEndpoint.get("counts", "/project-counts", { success: ProjectCounts, error }),
    /** Begins a project. */
    HttpApiEndpoint.post("create", "/projects", { payload: ProjectInput, success: ProjectId, error }).annotate(
      NeedsOfStaff,
      "projects.create",
    ),
    /** In which currency a customer pays for projects, and what an hour usually costs them. */
    HttpApiEndpoint.get("payer", "/project-payers/:id", { params: { id: CustomerId }, success: ProjectPayer, error }),
    /** A project with its tasks, its time, its messages and its files. */
    HttpApiEndpoint.get("get", "/projects/:id", { params, success: ProjectView, error }),
    /** Changes what a project is about. What is left out stays as it is. */
    HttpApiEndpoint.patch("edit", "/projects/:id", { params, payload: ProjectEdit, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    /** Deletes a project with everything in it, unless time of it was billed. */
    HttpApiEndpoint.delete("remove", "/projects/:id", { params, error }).annotate(NeedsOfStaff, "projects.delete"),
    /**
     * Says what a project costs its customer. A price for all of it is billed at once, unless it waits until the project
     * is done, and cannot change any more then.
     */
    HttpApiEndpoint.put("setCosts", "/projects/:id/costs", { params, payload: ProjectCosts, error }).annotate(
      NeedsOfStaff,
      "projects.bill",
    ),
    /** Says whether the customer sees a part of a project, whatever the settings say of all of them. */
    HttpApiEndpoint.put("show", "/projects/:id/parts/:part", {
      params: { ...params, part: ProjectPart },
      payload: Schema.Struct({ isShown: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
    /** What has happened to it, the latest first. */
    HttpApiEndpoint.get("log", "/projects/:id/log", {
      params,
      query: { before: Schema.optionalKey(ActivityId) },
      success: Page(ActivityEntry),
      error,
    }),
    /** Says whether one gets a mail about everything that happens to the project. */
    HttpApiEndpoint.put("watch", "/projects/:id/watch", {
      params,
      payload: Schema.Struct({ watches: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    /** Those who work on projects, to whom a project or a task can be given. */
    HttpApiEndpoint.get("colleagues", "/project-colleagues", { success: Schema.Array(Colleague), error }),
    /** Adds a task to a project. */
    HttpApiEndpoint.post("addTask", "/projects/:id/tasks", {
      params,
      payload: TaskInput,
      success: ProjectTaskId,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    /** Changes a task. */
    HttpApiEndpoint.put("editTask", "/projects/:id/tasks/:taskId", {
      params: ofTask,
      payload: TaskInput,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    /** Says whether a task is done. */
    HttpApiEndpoint.put("tick", "/projects/:id/tasks/:taskId/done", {
      params: ofTask,
      payload: Schema.Struct({ isDone: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    // What is removed within a project is part of the work on it, which only the project itself is not.
    /** Deletes a task. */
    HttpApiEndpoint.delete("removeTask", "/projects/:id/tasks/:taskId", { params: ofTask, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Puts the tasks in another order. */
    HttpApiEndpoint.put("arrange", "/projects/:id/task-order", { params, payload: TaskOrder, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Adds the tasks of a list that the operator keeps. */
    HttpApiEndpoint.post("takeList", "/projects/:id/task-lists", { params, payload: TaskListChoice, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Keeps the tasks of the project as a list that others can begin with. */
    HttpApiEndpoint.post("keepList", "/projects/:id/kept-lists", {
      params,
      payload: TaskListOfProject,
      success: TaskListId,
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
    /** Begins to count the time that whoever calls works on the project. */
    HttpApiEndpoint.post("start", "/projects/:id/timer", { params, payload: TimerInput, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Stops the clock of the administrator who asks, and enters the time. */
    HttpApiEndpoint.delete("stop", "/projects/:id/timer", { params, error }).annotate(NeedsOfStaff, "projects.change"),
    /** Enters time that somebody has spent on a project. */
    HttpApiEndpoint.post("enterTime", "/projects/:id/time", {
      params,
      payload: TimeInput,
      success: TimeEntryId,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    /** Changes an entry of time. */
    HttpApiEndpoint.put("editTime", "/projects/:id/time/:entryId", {
      params: ofEntry,
      payload: TimeInput,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    /** Deletes an entry of time. */
    HttpApiEndpoint.delete("removeTime", "/projects/:id/time/:entryId", { params: ofEntry, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Makes billable items of time, and perhaps an invoice at once. */
    HttpApiEndpoint.post("bill", "/projects/:id/billings", { params, payload: TimeBilling, error }).annotate(
      NeedsOfStaff,
      "projects.bill",
    ),
    /** Writes a message in a project. Only staff see a note and its files. */
    HttpApiEndpoint.post("post", "/projects/:id/messages", {
      params,
      payload: withFiles(ProjectMessageInput),
      success: ProjectMessageId,
      error,
    })
      .annotate(NeedsOfStaff, "projects.change")
      .middleware(UploadLimit),
    /** Puts files into a project. */
    HttpApiEndpoint.post("addFiles", "/projects/:id/files", { params, payload: OnlyFiles, error })
      .annotate(NeedsOfStaff, "projects.change")
      .middleware(UploadLimit),
    /** A file of a project. */
    HttpApiEndpoint.get("download", "/projects/:id/files/:fileId", { params: ofFile, success: Download, error }),
    /** Deletes a file of a project. */
    HttpApiEndpoint.delete("removeFile", "/projects/:id/files/:fileId", { params: ofFile, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Shows a ticket in a project. */
    HttpApiEndpoint.post("linkTicket", "/projects/:id/tickets", { params, payload: TicketLink, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    /** Does not show a ticket in a project any more. The ticket stays. */
    HttpApiEndpoint.delete("unlinkTicket", "/projects/:id/tickets/:ticketId", {
      params: { ...params, ...TicketLink.fields },
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
    /** Shows an invoice in a project. */
    HttpApiEndpoint.post("linkInvoice", "/projects/:id/invoices", { params, payload: InvoiceLink, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    /**
     * Takes the link between an invoice and a project away. The invoice stays, and the project still shows it if it
     * bills time of the project.
     */
    HttpApiEndpoint.delete("unlinkInvoice", "/projects/:id/invoices/:invoiceId", {
      params: { ...params, ...InvoiceLink.fields },
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
  )
  .annotate(AreaOfStaff, "projects")
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

const status = { id: ProjectStatusId };
const taskList = { id: TaskListId };

/** What projects can be: their statuses, and the lists of tasks that they can begin with. */
export class ProjectSetupApi extends HttpApiGroup.make("projectSetup")
  .add(
    /** The statuses that a project can have. */
    HttpApiEndpoint.get("statuses", "/project-statuses", { success: Schema.Array(ProjectStatus), error }),
    /** How many projects have each status. One that no project has is not among them. */
    HttpApiEndpoint.get("statusCounts", "/project-statuses/counts", {
      success: Schema.Array(ProjectStatusCount),
      error,
    }).annotate(NeedsOfStaff, "settings"),
    /** Puts the statuses of projects in another order, in which people choose among them. */
    HttpApiEndpoint.put("arrangeStatuses", "/project-statuses", {
      payload: orderOf(ProjectStatusId),
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Adds a status that a project can have. */
    HttpApiEndpoint.post("addStatus", "/project-statuses", {
      payload: ProjectStatusInput,
      success: ProjectStatusId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Changes a status that a project can have. */
    HttpApiEndpoint.put("editStatus", "/project-statuses/:id", {
      params: status,
      payload: ProjectStatusEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Removes a status. The projects that have it get another one. */
    HttpApiEndpoint.delete("removeStatus", "/project-statuses/:id", {
      params: { id: OwnProjectStatusId },
      query: { successor: ProjectStatusId },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    /** The days on which somebody works. The days of a task list are counted from the start of a project among them. */
    HttpApiEndpoint.get("workdays", "/workdays", { success: Workdays, error }),
    /** The lists of tasks with which projects can begin. */
    HttpApiEndpoint.get("taskLists", "/task-lists", { success: Schema.Array(TaskListView), error }),
    /** The products that a list can belong to, so that a project begins with it once one of them is ordered. */
    HttpApiEndpoint.get("taskListProducts", "/task-list-products", { success: Schema.Array(TaskListProduct), error }),
    /** Adds a list of tasks with which projects can begin. */
    HttpApiEndpoint.post("addTaskList", "/task-lists", { payload: TaskListInput, success: TaskListId, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    /** Changes a list of tasks. Projects that have begun with it stay as they are. */
    HttpApiEndpoint.put("editTaskList", "/task-lists/:id", {
      params: taskList,
      payload: TaskListInput,
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
    /** Deletes a list of tasks. Projects that have begun with it stay as they are. */
    HttpApiEndpoint.delete("removeTaskList", "/task-lists/:id", { params: taskList, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
  )
  // Whoever sets up the statuses needs them as well as whoever works on projects.
  .annotate(AreaOfStaff, { oneOf: ["projects", "settings"] })
  .middleware(StaffAccess)
  .middleware(StaffIdentity)
  .prefix("/staff") {}

/** The projects of the account, as far as the operator shows them. */
export class OwnProjectsApi extends HttpApiGroup.make("ownProjects")
  .add(
    /** The projects that are for the account: first those that go on, then those that are done, each the newest first. */
    HttpApiEndpoint.get("list", "/projects", {
      query: OwnProjectFilter,
      success: Page(OwnProjectEntry),
      error,
    }).annotate(WithinWebsite, "itself"),
    /** How many projects go on, and how many are done. */
    HttpApiEndpoint.get("summary", "/projects/summary", { success: OwnProjectSummary, error }).annotate(
      WithinWebsite,
      "itself",
    ),
    /** A project, as the customer may see it. */
    HttpApiEndpoint.get("get", "/projects/:id", { params, success: OwnProjectView, error }),
    /** Writes to the operator about a project. Files that come with it are added to those of the project. */
    HttpApiEndpoint.post("write", "/projects/:id/messages", { params, payload: withFiles(OwnProjectMessage), error })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "projects"),
    /**
     * Confirms a task that waits for the customer, or gives it back to the operator. What was ticked and written then
     * stays with the project.
     */
    HttpApiEndpoint.post("answer", "/projects/:id/tasks/:taskId/answer", {
      params: ofTask,
      payload: TaskAnswerInput,
      error,
    }).annotate(NeedsOfCustomer, "projects"),
    /** Adds files to a project. */
    HttpApiEndpoint.post("addFiles", "/projects/:id/files", { params, payload: OnlyFiles, error })
      .middleware(UploadLimit)
      .annotate(NeedsOfCustomer, "projects"),
    /** A file of a project. */
    HttpApiEndpoint.get("download", "/projects/:id/files/:fileId", { params: ofFile, success: Download, error }),
  )
  .annotate(AreaOfCustomer, "projects")
  .annotate(WithinWebsite, "project")
  .middleware(CustomerAccess) {}
