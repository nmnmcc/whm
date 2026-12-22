/** Projects: for the staff who work on them, and for the customers whom the operator shows theirs. */
import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { NotFound, Refused } from "../Errors.ts";
import {
  ActivityId,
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
  OwnProjectView,
  ProjectEdit,
  ProjectEntry,
  ProjectFilter,
  ProjectInput,
  ProjectMessageInput,
  ProjectStatusEdit,
  ProjectStatusId,
  ProjectStatusInput,
  ProjectStatusView,
  ProjectView,
  TaskInput,
  TaskListChoice,
  TaskListInput,
  TaskListOfProject,
  TaskListView,
  TaskOrder,
  TicketLink,
  TimeBilling,
  TimeInput,
  TimerInput,
} from "../Projects.ts";
import { Colleague } from "../Support.ts";
import { AreaOfStaff, CustomerAccess, NeedsOfCustomer, NeedsOfStaff, StaffAccess, StaffIdentity } from "./Access.ts";
import { Download, OnlyFiles, UploadLimit } from "./Files.ts";

const error = [Refused, NotFound];
const params = { id: ProjectId };
const ofTask = { ...params, taskId: ProjectTaskId };
const ofEntry = { ...params, entryId: TimeEntryId };
const ofFile = { ...params, fileId: ProjectFileId };

export class ProjectsApi extends HttpApiGroup.make("projects")
  .add(
    HttpApiEndpoint.get("list", "/projects", { query: ProjectFilter, success: Page(ProjectEntry), error }),
    HttpApiEndpoint.post("create", "/projects", { payload: ProjectInput, success: ProjectId, error }).annotate(
      NeedsOfStaff,
      "projects.create",
    ),
    HttpApiEndpoint.get("get", "/projects/:id", { params, success: ProjectView, error }),
    HttpApiEndpoint.put("edit", "/projects/:id", { params, payload: ProjectEdit, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    HttpApiEndpoint.delete("remove", "/projects/:id", { params, error }).annotate(NeedsOfStaff, "projects.delete"),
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
    HttpApiEndpoint.post("addTask", "/projects/:id/tasks", {
      params,
      payload: TaskInput,
      success: ProjectTaskId,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.put("editTask", "/projects/:id/tasks/:taskId", {
      params: ofTask,
      payload: TaskInput,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.put("tick", "/projects/:id/tasks/:taskId/done", {
      params: ofTask,
      payload: Schema.Struct({ isDone: Schema.Boolean }),
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    // What is removed within a project is part of the work on it, which only the project itself is not.
    HttpApiEndpoint.delete("removeTask", "/projects/:id/tasks/:taskId", { params: ofTask, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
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
    HttpApiEndpoint.delete("stop", "/projects/:id/timer", { params, error }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.post("enterTime", "/projects/:id/time", {
      params,
      payload: TimeInput,
      success: TimeEntryId,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.put("editTime", "/projects/:id/time/:entryId", {
      params: ofEntry,
      payload: TimeInput,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.delete("removeTime", "/projects/:id/time/:entryId", { params: ofEntry, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    /** Makes billable items of time, and perhaps an invoice at once. */
    HttpApiEndpoint.post("bill", "/projects/:id/billings", { params, payload: TimeBilling, error }).annotate(
      NeedsOfStaff,
      "projects.bill",
    ),
    HttpApiEndpoint.post("post", "/projects/:id/messages", {
      params,
      payload: ProjectMessageInput,
      success: ProjectMessageId,
      error,
    }).annotate(NeedsOfStaff, "projects.change"),
    HttpApiEndpoint.post("addFiles", "/projects/:id/files", { params, payload: OnlyFiles, error })
      .annotate(NeedsOfStaff, "projects.change")
      .middleware(UploadLimit),
    HttpApiEndpoint.get("download", "/projects/:id/files/:fileId", { params: ofFile, success: Download, error }),
    HttpApiEndpoint.delete("removeFile", "/projects/:id/files/:fileId", { params: ofFile, error }).annotate(
      NeedsOfStaff,
      "projects.change",
    ),
    HttpApiEndpoint.post("linkTicket", "/projects/:id/tickets", { params, payload: TicketLink, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    HttpApiEndpoint.delete("unlinkTicket", "/projects/:id/tickets/:ticketId", {
      params: { ...params, ...TicketLink.fields },
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
    HttpApiEndpoint.post("linkInvoice", "/projects/:id/invoices", { params, payload: InvoiceLink, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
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
    HttpApiEndpoint.get("statuses", "/project-statuses", { success: Schema.Array(ProjectStatusView), error }),
    HttpApiEndpoint.post("addStatus", "/project-statuses", {
      payload: ProjectStatusInput,
      success: ProjectStatusId,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    HttpApiEndpoint.put("editStatus", "/project-statuses/:id", {
      params: status,
      payload: ProjectStatusEdit,
      error,
    }).annotate(NeedsOfStaff, "settings.change"),
    /** Without a successor, the status can only be removed if no project has it. */
    HttpApiEndpoint.delete("removeStatus", "/project-statuses/:id", {
      params: { id: OwnProjectStatusId },
      query: { successor: Schema.optionalKey(ProjectStatusId) },
      error,
    }).annotate(NeedsOfStaff, "settings.delete"),
    HttpApiEndpoint.get("taskLists", "/task-lists", { success: Schema.Array(TaskListView), error }),
    HttpApiEndpoint.post("addTaskList", "/task-lists", { payload: TaskListInput, success: TaskListId, error }).annotate(
      NeedsOfStaff,
      "projects.edit",
    ),
    HttpApiEndpoint.put("editTaskList", "/task-lists/:id", {
      params: taskList,
      payload: TaskListInput,
      error,
    }).annotate(NeedsOfStaff, "projects.edit"),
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

/** The customer's own projects, as far as the operator shows them. */
export class OwnProjectsApi extends HttpApiGroup.make("ownProjects")
  .add(
    HttpApiEndpoint.get("list", "/projects", { query: OwnProjectFilter, success: Page(OwnProjectEntry), error }),
    HttpApiEndpoint.get("get", "/projects/:id", { params, success: OwnProjectView, error }),
    HttpApiEndpoint.get("download", "/projects/:id/files/:fileId", { params: ofFile, success: Download, error }),
  )
  .annotate(NeedsOfCustomer, "projects")
  .middleware(CustomerAccess) {}
