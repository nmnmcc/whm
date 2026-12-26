/** The form for an event. Work at a server can be published with it, and is an issue of the network from then on. */
import { Array, DateTime, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Editing } from "#components/Editing";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { CalendarEventInput, Repetition } from "#domain/Calendar";
import { CalendarEventId } from "#domain/Ids";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Audience, ListAffectedServers } from "../content/IssueForms.ts";

const group = "planning";

class GetEvent extends UiHttpApi.QueryService<GetEvent>()("staff/GetEvent", { ...queries, group, endpoint: "event" }) {}
class AddEvent extends UiHttpApi.CommandService<AddEvent>()("staff/AddEvent", {
  ...commands,
  group,
  endpoint: "addEvent",
}) {}
class EditEvent extends UiHttpApi.CommandService<EditEvent>()("staff/EditEvent", {
  ...commands,
  group,
  endpoint: "editEvent",
}) {}
class RemoveEvent extends UiHttpApi.CommandService<RemoveEvent>()("staff/RemoveEvent", {
  ...commands,
  group,
  endpoint: "removeEvent",
}) {}

const AddForm = Form.make("AddForm", {
  input: CalendarEventInput,
  command: AddEvent,
  args: (payload) => ({ payload }),
});
const EditForm = Form.about("EditForm", CalendarEventId, {
  input: CalendarEventInput,
  command: EditEvent,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(CalendarEventInput);

const Removable = Schema.Struct({ id: CalendarEventId, back: Schema.String });
const RemoveButton = Action.make("RemoveButton", Removable, {
  command: RemoveEvent,
  args: ({ id }) => ({ params: { id } }),
  backTo: ({ back }) => back,
});

const Message = UiSchema.TaggedEnum({ Saved: {} });
const { Calendar: address } = Router.navigable(StaffRoute);

const Shown = StaffRoute.subset(["Calendar"]);

/** What the calendar shows behind the form. */
const behind = ({ search }: typeof Shown.Type) => Struct.omit(search, ["edit"]);

/** In front of the calendar, for the event that the address names, or for a new one. */
export const EventForm = Html.component({
  name: "EventForm",
  props: Schema.Struct({ route: Shown }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    event: {
      query: GetEvent,
      args: ({ props: { route } }) => {
        const { edit } = route.search;
        return edit === undefined || edit === "new" ? undefined : { params: { id: edit } };
      },
    },
    servers: {
      query: ListAffectedServers,
      args: ({ props: { route }, reads: { visit } }) =>
        route.search.edit !== undefined && visit.may("settings") ? {} : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ search: behind($.props.route) }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { route } = h.props;
      const { common } = words.messages;
      const { calendar: own } = texts.planning;
      const back = StaffRoute.Calendar.href({ search: behind(route) });
      const { day = words.today, edit } = route.search;
      const servers = Option.getOrElse(AsyncResult.value(h.queries.servers), () => []);

      const inputs = (drawn: Fields.Parts<typeof CalendarEventInput.Encoded>) => {
        const fields = Fields.of(h, words, drawn);
        const { set, value } = drawn.whole;
        const { endsOn, publish, repeats, serverId, startsOn } = value;
        // Customers read of work at a server that is done once.
        const canPublish = serverId !== null && repeats === null && visit.may("content.change");
        return fields.form(
          fields.text(fields.cell("title"), { label: own.title }),
          h.div.class("columns").children(
            fields.day(
              // The last day is not left behind.
              {
                path: "startsOn",
                value: startsOn,
                set: (next) => set({ ...value, startsOn: next, endsOn: endsOn < next ? next : endsOn }),
              },
              { label: own.startsOn },
            ),
            fields.day(fields.cell("endsOn"), { label: own.endsOn }),
            fields.optionalText(fields.cell("startsAt"), {
              label: own.startsAt,
              type: "time",
              hint: own.timesHint(DateTime.zoneToString(visit.site.timeZone)),
            }),
            fields.optionalText(fields.cell("endsAt"), { label: own.endsAt, type: "time" }),
            fields.optionalSelect(
              {
                path: "repeats",
                value: repeats,
                set: (next) =>
                  set({ ...value, repeats: next, ...(next === null ? { until: null } : { publish: null }) }),
              },
              {
                label: own.repeats,
                none: own.once,
                options: Array.map(Repetition.literals, (each) => ({ value: each, label: own.repetitions[each] })),
              },
            ),
            repeats !== null && fields.optionalDay(fields.cell("until"), { label: own.until }),
            Array.isReadonlyArrayNonEmpty(servers) &&
              fields.optionalSelect(
                {
                  path: "serverId",
                  value: serverId,
                  set: (next) => set({ ...value, serverId: next, publish: next === null ? null : publish }),
                },
                {
                  label: own.server,
                  none: own.noServer,
                  options: Array.map(servers, ({ id, name }) => ({ value: id, label: name })),
                },
              ),
          ),
          fields.area(fields.cell("text"), { label: own.text, rows: 4 }),
          canPublish &&
            fields.checkbox(
              {
                path: "publish",
                value: publish !== null,
                set: (isPublished) => set({ ...value, publish: isPublished ? { isMailed: true } : null }),
              },
              { label: own.publish, isSwitch: true },
            ),
          canPublish &&
            publish !== null &&
            fields.checkbox(
              {
                path: "publish.isMailed",
                value: publish.isMailed,
                set: (isMailed) => set({ ...value, publish: { isMailed } }),
              },
              { label: texts.content.networkIssues.isMailed, isSwitch: true },
            ),
          publish?.isMailed === true &&
            Option.match(
              Array.findFirst(servers, ({ id }) => id === serverId),
              {
                onNone: () => null,
                onSome: ({ id }) =>
                  Audience(h, { key: id, props: { asked: { kind: "maintenance", serverId: id }, isBrief: true } }),
              },
            ),
          fields.finish(common.save, back),
        );
      };

      return h.div.class("as-is").children(
        AsyncResult.isFailure(h.queries.event) && Loaded(h, words, h.queries.event, () => h.div()),
        Editing(h, edit, Option.toArray(AsyncResult.value(h.queries.event)), {
          adding: {
            title: texts.titles.NewEvent,
            form: () =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    title: "",
                    text: "",
                    startsOn: day,
                    endsOn: day,
                    startsAt: null,
                    endsAt: null,
                    repeats: null,
                    until: null,
                    serverId: null,
                    publish: null,
                  },
                },
                onEmit: { Sent: () => Message.Saved() },
                view: inputs,
              }),
          },
          changing: {
            title: own.edit,
            form: (event) =>
              h.div.class("stack").children(
                EditForm(h, {
                  props: { subject: event.id, initial: filled({ ...event, publish: null }) },
                  onEmit: { Sent: () => Message.Saved() },
                  view: inputs,
                }),
                RemoveButton(h, {
                  props: {
                    subject: { id: event.id, back },
                    label: common.remove,
                    look: "text",
                    doubt: { question: own.question(event.title), consequence: own.consequence },
                  },
                }),
              ),
          },
        }),
      );
    },
  })
  .pipe(
    Component.provide([GetEvent.layer, ListAffectedServers.layer, AddEvent.layer, EditEvent.layer, RemoveEvent.layer]),
  );
