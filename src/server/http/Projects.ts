/** The handlers of projects. Staff act as the members of staff that they are, with what they may do. */
import { Effect, Struct } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { CurrentCustomer, CurrentStaff } from "#domain/api/Access";
import { Api } from "#domain/api/Api";

import { inquiry, operation } from "../Operation.ts";
import * as ProjectList from "../ProjectList.ts";
import * as Projects from "../Projects.ts";
import { workers } from "../ProjectStaff.ts";
import * as ProjectStatuses from "../ProjectStatuses.ts";
import * as ProjectTime from "../ProjectTime.ts";
import * as ReplyTimes from "../ReplyTimes.ts";
import * as TaskLists from "../TaskLists.ts";
import { changeOwn, readOwn } from "./Account.ts";
import { download, keeping } from "./Files.ts";

/** Whoever calls, as a member of staff who works on projects. */
const member = Effect.map(CurrentStaff, ({ session }): Projects.Member => session);

/** Runs what a member of staff does as one operation. */
const change = <A, E, R>(act: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(member, (who) => operation(act(who)));

const look = <A, E, R>(act: (member: Projects.Member) => Effect.Effect<A, E, R>) =>
  Effect.flatMap(member, (who) => inquiry(act(who)));

export const ProjectsLive = HttpApiBuilder.group(Api, "projects", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => inquiry(ProjectList.list(query)),
    tasks: ({ query }) => inquiry(ProjectList.tasks(query)),
    counts: () => inquiry(ProjectList.counts),
    create: ({ payload }) => change((who) => Projects.create(payload, who)),
    payer: ({ params }) => inquiry(Projects.payer(params.id)),
    get: ({ params }) => look((who) => Projects.view(params.id, who)),
    edit: ({ params, payload }) => change((who) => Projects.edit(params.id, payload, who)),
    remove: ({ params }) => change((who) => Projects.remove(params.id, who)),
    setCosts: ({ params, payload }) => change((who) => Projects.setCosts(params.id, payload, who)),
    show: ({ params, payload }) => change((who) => Projects.show(params.id, params.part, payload.isShown, who)),
    log: ({ params, query }) => look((who) => Projects.log(params.id, who, query.before)),
    watch: ({ params, payload }) => change((who) => Projects.watch(params.id, payload.watches, who)),
    colleagues: () => inquiry(workers),
    addTask: ({ params, payload }) => change((who) => Projects.addTask(params.id, payload, who)),
    editTask: ({ params, payload }) => change((who) => Projects.editTask(params.id, params.taskId, payload, who)),
    tick: ({ params, payload }) => change((who) => Projects.tick(params.id, params.taskId, payload.isDone, who)),
    removeTask: ({ params }) => change((who) => Projects.removeTask(params.id, params.taskId, who)),
    arrange: ({ params, payload }) => change((who) => Projects.arrange(params.id, payload, who)),
    takeList: ({ params, payload }) => change((who) => Projects.takeList(params.id, payload.taskListId, who)),
    keepList: ({ params, payload }) => change((who) => Projects.keepList(params.id, payload, who)),
    start: ({ params, payload }) => change((who) => ProjectTime.start(params.id, payload, who)),
    stop: ({ params }) => change((who) => ProjectTime.stop(params.id, who)),
    enterTime: ({ params, payload }) => change((who) => ProjectTime.enter(params.id, payload, who)),
    editTime: ({ params, payload }) => change((who) => ProjectTime.edit(params.id, params.entryId, payload, who)),
    removeTime: ({ params }) => change((who) => ProjectTime.remove(params.id, params.entryId, who)),
    bill: ({ params, payload }) => change((who) => ProjectTime.bill(params.id, payload, who)),
    post: ({ params, payload }) =>
      Effect.flatMap(member, (who) =>
        keeping(payload, (input, files) => operation(Projects.post(params.id, input, files, who)), "attachments"),
      ),
    addFiles: ({ params, payload }) =>
      Effect.flatMap(member, (who) =>
        keeping(
          { input: null, ...payload },
          (_, files) => operation(Projects.addFiles(params.id, files, who)),
          "attachments",
        ),
      ),
    download: ({ params }) =>
      Effect.map(
        look((who) => Projects.download(params.id, params.fileId, who)),
        download,
      ),
    removeFile: ({ params }) => change((who) => Projects.removeFile(params.id, params.fileId, who)),
    linkTicket: ({ params, payload }) => change((who) => Projects.linkTicket(params.id, payload.ticketId, who)),
    unlinkTicket: ({ params }) => change((who) => Projects.unlinkTicket(params.id, params.ticketId, who)),
    linkInvoice: ({ params, payload }) => change((who) => Projects.linkInvoice(params.id, payload.invoiceId, who)),
    unlinkInvoice: ({ params }) => change((who) => Projects.unlinkInvoice(params.id, params.invoiceId, who)),
  }),
);

export const ProjectSetupLive = HttpApiBuilder.group(Api, "projectSetup", (handlers) =>
  handlers.handleAll({
    statuses: () => inquiry(ProjectStatuses.list),
    statusCounts: () => inquiry(ProjectStatuses.counts),
    addStatus: ({ payload }) => operation(ProjectStatuses.add(payload)),
    arrangeStatuses: ({ payload }) => operation(ProjectStatuses.arrange(payload)),
    editStatus: ({ params, payload }) => operation(ProjectStatuses.edit(params.id, payload)),
    removeStatus: ({ params, query }) => operation(ProjectStatuses.remove(params.id, query)),
    workdays: () => inquiry(Effect.map(ReplyTimes.rules, Struct.pick(["week", "restDays"]))),
    taskLists: () => inquiry(TaskLists.list),
    taskListProducts: () => inquiry(TaskLists.products),
    addTaskList: ({ payload }) => operation(TaskLists.add(payload)),
    editTaskList: ({ params, payload }) => operation(TaskLists.edit(params.id, payload)),
    removeTaskList: ({ params }) => operation(TaskLists.remove(params.id)),
  }),
);

export const OwnProjectsLive = HttpApiBuilder.group(Api, "ownProjects", (handlers) =>
  handlers.handleAll({
    list: ({ query }) => readOwn(Projects.ownList(query)),
    summary: () => readOwn(Projects.ownSummary),
    get: ({ params }) =>
      Effect.flatMap(CurrentCustomer, ({ session }) => readOwn(Projects.ownView(params.id, session))),
    write: ({ params, payload }) =>
      keeping(payload, (input, files) => changeOwn(Projects.write(params.id, input, files)), "attachments"),
    answer: ({ params, payload }) => changeOwn(Projects.answerTask(params.id, params.taskId, payload)),
    addFiles: ({ params, payload }) =>
      keeping(
        { input: null, ...payload },
        (_, files) => changeOwn(Projects.giveFiles(params.id, files)),
        "attachments",
      ),
    download: ({ params }) => Effect.map(readOwn(Projects.ownFile(params.id, params.fileId)), download),
  }),
);
