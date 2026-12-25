/** What the customer of a project sees of it. Each part is shown or not at once. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Rights } from "#components/Rights";
import * as Toggle from "#components/Toggle";
import { Words } from "#components/Words";
import { ProjectId } from "#domain/Ids";
import { ProjectView } from "#domain/Projects";
import { ProjectPart } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class ShowPart extends UiHttpApi.CommandService<ShowPart>()("staff/ShowPart", {
  ...commands,
  group: "projects",
  endpoint: "show",
}) {}

const PartTick = Toggle.make("PartTick", Schema.Struct({ id: ProjectId, part: ProjectPart }), (params, isShown) =>
  ShowPart.make({ params, payload: { isShown } }),
);

export const ProjectShown = Html.component({
  name: "ProjectShown",
  props: Schema.Struct({ project: ProjectView }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit, rights: Rights },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { rights, texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { project: own } = texts.projects;
      const { id, shown } = h.props.project;
      return Part(
        h,
        { title: vocabulary.projectField.shown },
        shown === null
          ? h.p
              .class("faint")
              .children(
                own.unseen,
                " ",
                visit.sees("Settings") &&
                  h.a
                    .attr("href", StaffRoute.Settings.href({ params: { section: "projects" } }))
                    .children(texts.titles.Settings),
              )
          : h.div.class("stack stack-s").children(
              ...Array.map(ProjectPart.literals, (part) =>
                PartTick(h, {
                  key: part,
                  props: {
                    subject: { id, part },
                    id: `${id}-${part}`,
                    isOn: Array.contains(shown, part),
                    isOff: !rights.may("projects.edit"),
                    label: vocabulary.projectPart[part],
                    isBox: true,
                    told: { on: common.saved, off: common.saved },
                  },
                }),
              ),
            ),
      );
    },
  })
  .pipe(Component.provide(ShowPart.layer));
