/** The parts of a control panel that open with one press. */
import { Schema } from "effect";
import { Html } from "effect/ui/html";

import { Part } from "#components/Record";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Shortcut } from "#domain/Modules";

import { Texts } from "../../Texts.ts";
import { Entrance, OpenPanel } from "./OpenPanel.ts";

export const Entrances = Html.component({
  name: "Entrances",
  props: Schema.Struct({ entrance: Entrance, shortcuts: Schema.NonEmptyArray(Shortcut) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { panel: own, pieces } = h.reads.texts.services;
    const { entrance, shortcuts } = h.props;
    return Part(
      h,
      { title: own.title },
      Table(h, h.reads.words, {
        rows: shortcuts,
        key: (shortcut) => shortcut,
        columns: [
          { name: pieces.piece, cell: (shortcut) => own.shortcut[shortcut] },
          {
            name: null,
            cell: (to) => OpenPanel(h, { key: to, props: { entrance, to, label: pieces.open, look: "text" } }),
          },
        ],
      }),
    );
  },
});
