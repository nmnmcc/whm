/** Recovery codes that were just made. They are shown only this once, so nobody goes on before they are kept. */
import { Array, DateTime, Effect, Redacted, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Check } from "#components/Control";
import { Copyable } from "#components/Copyable";
import { Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import { RecoveryCodes } from "#domain/Password";

const Message = UiSchema.TaggedEnum({
  Known: { now: Schema.DateTimeUtc },
  Saving: { text: Schema.String },
  Printing: {},
  Ticked: { isKept: Schema.Boolean },
  Done: {},
});

const Events = UiSchema.TaggedEnum({ Kept: {} });

const Look = Command.make("LookAtClock", { args: {} }, () => Effect.map(DateTime.now, (now) => Message.Known({ now })));

/** Hands the browser a file that is made here, so that the codes are nowhere else. */
const Save = Command.make("SaveCodes", { args: { text: Schema.String } }, ({ text }) =>
  Effect.sync(() => {
    const href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = Object.assign(document.createElement("a"), { href, download: "recovery-codes.txt" });
    link.click();
    URL.revokeObjectURL(href);
  }),
);

/** The styles leave nothing on the paper but the codes and whose they are. */
const Print = Command.make("PrintCodes", { args: {} }, () => Effect.sync(() => globalThis.print()));

export const FreshCodes = Html.component({
  name: "FreshCodes",
  props: Schema.Struct({
    codes: RecoveryCodes,
    /** Whose they are and where, as nobody knows that of a file or a paper after a year. */
    company: Schema.String,
    email: Schema.String,
    /** Of codes that take the place of others: how many of those there are, and the way back on which they stay. */
    instead: Schema.NullOr(Schema.Struct({ left: Schema.Int, back: Schema.String })),
    /** What follows is on its way. */
    isBusy: Schema.Boolean,
  }),
  model: Schema.Struct({ madeAt: Schema.NullOr(Schema.DateTimeUtc), isKept: Schema.Boolean }),
  message: Message,
  events: Events,
  reads: { words: Words },
}).make({
  init: ($) => $.set({ madeAt: null, isKept: false }).run(Look.make({})),
  update: {
    Known: ($, { now }) => ({ ...$.model, madeAt: now }),
    Saving: ($, { text }) => $.run(Save.make({ text }).pipe(Command.asNoop)),
    Printing: ($) => $.run(Print.make({}).pipe(Command.asNoop)),
    Ticked: ($, { isKept }) => ({ ...$.model, isKept }),
    Done: ($) => $.emit(Events.Kept()),
  },
  view: (h, { isKept, madeAt }) => {
    const { format, messages } = h.reads.words;
    const { company, email, instead, isBusy } = h.props;
    const { common } = messages;
    const { codes: own } = messages.entrance.security;
    const codes = Array.map(h.props.codes, (code) => Redacted.value(code));
    const made = madeAt === null ? "" : format.instant(madeAt);
    const finish = Button(h, { label: own.done, look: "main", isOff: !isKept, isBusy, onPress: Message.Done() });
    return h.div.class("stack fresh-codes").children(
      h.p.class("only-paper").children(`${company}, ${email}`),
      Facts(h, [
        [own.made, made],
        [own.shown, own.once],
        [own.before, instead === null ? null : own.until(format.number(instead.left))],
      ]),
      h.ul.class("codes").children(...Array.map(codes, (code) => h.li.key(code).children(h.code(code)))),
      h.div.class("row").children(
        Button(h, {
          label: own.save,
          icon: "download",
          onPress: Message.Saving({ text: Array.join([company, email, made, "", ...codes, ""], "\n") }),
        }),
        Copyable(h, { props: { text: Array.join(codes, "\n"), label: common.copy } }),
        Button(h, { label: own.print, onPress: Message.Printing() }),
      ),
      Check(h, { label: own.kept, isChecked: isKept, onToggle: (next) => Message.Ticked({ isKept: next }) }),
      instead === null ? h.div(finish) : Finish(h, h.reads.words, instead.back, finish),
    );
  },
});
