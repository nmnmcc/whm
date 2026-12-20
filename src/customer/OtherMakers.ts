/**
 * The scripts of other makers that the operator runs on the pages for
 * customers, and the question whether a visitor agrees to those that ask
 * first. The browser keeps the answer, and it counts for the scripts that it
 * was given for: others are asked for again.
 */
import { BottomSheet } from "@nmnmcc/material/BottomSheet";
import { Button } from "@nmnmcc/material/Button";
import { Array, Effect, Schema } from "effect";
import { Command, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Words } from "#components/Words";
import type { CustomerSession } from "#domain/Access";
import { OthersView, PaidOrder } from "#domain/Others";

import { commands } from "./Client.ts";
import { Texts } from "./Texts.ts";
import { Visit } from "./Visit.ts";

const Answer = Schema.Literals(["none", "granted", "denied"]);

const Message = UiSchema.TaggedEnum({
  Recalled: { answer: Answer },
  Answered: { isGranted: Schema.Boolean },
  Opened: {},
  Closed: {},
  /** Whether a script that counts visits is there. */
  Loaded: { counts: Schema.Boolean },
  Paid: { orders: Schema.Array(PaidOrder) },
  Done: {},
});

type Script = OthersView["scripts"][number];

/** The name under which the browser keeps the answer. */
const kept = "wsctl_consent";

const askingOf = ({ scripts }: OthersView) => Array.filter(scripts, ({ asks }) => asks);

/** What the visitor is asked about. An answer counts only for that. */
const questionOf = (others: OthersView) =>
  Array.join(
    Array.map(askingOf(others), ({ name }) => name),
    "; ",
  );

/** A browser that keeps nothing asks on every page. */
const Recall = Command.make("Recall", { args: { question: Schema.String } }, ({ question }) =>
  Effect.try({ try: () => window.localStorage.getItem(kept), catch: () => null }).pipe(
    Effect.catch(Effect.succeed),
    Effect.map((answer) =>
      Message.Recalled({
        answer: answer === `granted: ${question}` ? "granted" : answer === `denied: ${question}` ? "denied" : "none",
      }),
    ),
  ),
);

const Keep = Command.make("Keep", { args: { answer: Schema.String } }, ({ answer }) =>
  Effect.try({ try: () => window.localStorage.setItem(kept, answer), catch: () => null }).pipe(Effect.ignore),
);

const Person = Schema.Struct({ name: Schema.String, email: Schema.String });

/** Loads the scripts in the order of the operator, as one may need another. One that does not load is left out. */
const Load = Command.make(
  "Load",
  {
    args: {
      scripts: Schema.Array(Schema.Struct({ src: Schema.String, counts: Schema.Boolean, who: Schema.NullOr(Person) })),
    },
  },
  ({ scripts }) =>
    Effect.forEach(scripts, ({ counts, src, who }) =>
      Effect.callback<boolean>((resume) => {
        const script = document.createElement("script");
        script.src = src;
        // The script finds them in document.currentScript.dataset.
        if (who !== null) Object.assign(script.dataset, { wsctlName: who.name, wsctlEmail: who.email });
        script.addEventListener("load", () => resume(Effect.succeed(counts)));
        script.addEventListener("error", () => resume(Effect.succeed(false)));
        document.head.append(script);
      }),
    ).pipe(Effect.map((loaded) => Message.Loaded({ counts: Array.some(loaded, (counts) => counts) }))),
);

/** The customer who is signed in. Staff who act for one are nobody to other makers. */
const customerOf = (session: CustomerSession | null) =>
  session === null || session.as._tag === "Staff"
    ? null
    : { name: session.as._tag === "Contact" ? session.as.name : session.name, email: session.email };

const load = (scripts: ReadonlyArray<Script>, session: CustomerSession | null) =>
  Load.make({
    scripts: Array.map(scripts, ({ counts, identifies, src }) => ({
      counts,
      src,
      who: identifies ? customerOf(session) : null,
    })),
  });

/** What runs already cannot be stopped. The page comes again without it. */
const Reload = Command.make("Reload", {}, () => Effect.sync(() => window.location.reload()));

/** The script that counts visits listens for these events. */
const Tell = Command.make("Tell", { args: { orders: Schema.Array(PaidOrder) } }, ({ orders }) =>
  Effect.sync(() => {
    for (const detail of orders) window.dispatchEvent(new CustomEvent("wsctl:paid", { detail }));
  }),
);

/** Nothing on the page shows whether statistics learnt of an order. */
export class TellPaid extends UiHttpApi.CommandService<TellPaid>()("customer/TellPaid", {
  ...commands,
  group: "orders",
  endpoint: "tellPaid",
  invalidates: () => [],
}) {}

export const OtherMakers = Html.component({
  name: "OtherMakers",
  props: Schema.Struct({ others: OthersView }),
  model: Schema.Struct({ answer: Answer, isOpen: Schema.Boolean }),
  message: Message,
  reads: { visit: Visit, words: Words, texts: Texts },
}).make({
  init: ($) => {
    const { others } = $.props;
    const unknown = $.set({ answer: "none", isOpen: false });
    return Array.isReadonlyArrayNonEmpty(others.scripts)
      ? unknown.run(Recall.make({ question: questionOf(others) }))
      : unknown;
  },
  update: {
    Recalled: ($, { answer }) => {
      const { others, session } = $.reads.visit;
      const running = Array.filter(others.scripts, ({ asks }) => !asks || answer === "granted");
      const recalled = $.set({ answer, isOpen: answer === "none" && Array.isReadonlyArrayNonEmpty(askingOf(others)) });
      return Array.isReadonlyArrayNonEmpty(running) ? recalled.run(load(running, session)) : recalled;
    },
    Answered: ($, { isGranted }) => {
      const { others, session } = $.reads.visit;
      const answer = isGranted ? "granted" : "denied";
      const answered = $.set({ answer, isOpen: false }).run(
        Keep.make({ answer: `${answer}: ${questionOf(others)}` }).pipe(Command.asNoop),
      );
      const wasGranted = $.model.answer === "granted";
      if (wasGranted && !isGranted) return answered.run(Reload.make({}).pipe(Command.asNoop));
      return !wasGranted && isGranted ? answered.run(load(askingOf(others), session)) : answered;
    },
    Opened: ($) => ({ ...$.model, isOpen: true }),
    Closed: ($) => ({ ...$.model, isOpen: false }),
    Loaded: ($, { counts }) => {
      return counts && customerOf($.reads.visit.session) !== null
        ? $.run(
            TellPaid.make({}).pipe(
              Command.match({ onSuccess: (orders) => Message.Paid({ orders }), onFailure: () => Message.Done() }),
            ),
          )
        : $.model;
    },
    Paid: ($, { orders }) =>
      Array.isReadonlyArrayNonEmpty(orders) ? $.run(Tell.make({ orders }).pipe(Command.asNoop)) : $.model,
    Done: ($) => $.model,
  },
  view: (h, { isOpen }) => {
    const { texts, visit, words } = h.reads;
    const asking = askingOf(visit.others);
    const { others, privacy } = texts.frame;
    const { privacyUrl } = visit.frame;
    const names = words.format.list(Array.map(asking, ({ name }) => name));
    // Something to ask about or not, it is in the foot, and takes no room there when there is nothing.
    return h.span.class("choices").children(
      ...(Array.isReadonlyArrayNonEmpty(asking)
        ? [
            Button(h, { label: others.choose, color: "text", size: "extraSmall", onPress: Message.Opened() }),
            BottomSheet(h, {
              props: { open: isOpen, label: others.title, modal: false, showDragHandle: false },
              slots: {
                content: h.div.class("others stack").children(
                  h.h2(others.title),
                  h.p(others.text(visit.site.companyName, names)),
                  privacyUrl !== null && h.p(h.a.attr("href", privacyUrl).children(privacy)),
                  // Saying no is as easy as saying yes.
                  h.div.class("row").children(
                    Button(h, {
                      label: others.allow,
                      color: "tonal",
                      onPress: Message.Answered({ isGranted: true }),
                    }),
                    Button(h, {
                      label: others.decline,
                      color: "tonal",
                      onPress: Message.Answered({ isGranted: false }),
                    }),
                  ),
                ),
              },
              onEmit: { RequestedClose: () => Message.Closed(), Snapped: () => undefined, Settled: () => undefined },
            }),
          ]
        : []),
    );
  },
});
