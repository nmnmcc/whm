/**
 * Forms that are made from the schema of what they send. The schema says what
 * is wrong with a form, here just as at the server, and a form gives away only
 * what the schema lets pass.
 *
 * A form holds the encoded side of its schema, and for numbers also the text
 * that stands in the field until it reads as one. It has no markup: `Fields`
 * draws what is common, and a page may draw any other control with the parts.
 */
import {
  Array,
  Clock,
  DateTime,
  Effect,
  Equal,
  Function,
  Number,
  Optic,
  Option,
  pipe,
  Predicate,
  Record,
  Redacted,
  Result,
  Schema,
  SchemaGetter,
  SchemaParser,
  type Scope,
  Stream,
  String,
  Struct,
} from "effect";
import { Command, Component, Mount, Subscription, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";
import { FormFocusInvalid } from "effect/ui/kit";

import type { Need } from "#domain/Permission";
import * as Problem from "#domain/Problem";

import { Failure } from "./Failure.ts";
import { GoingOn, goneTo } from "./GoingOn.ts";
import { pursued, Purpose } from "./Purpose.ts";
import { Rights } from "./Rights.ts";
import { SentByKey } from "./SentByKey.ts";
import { done, failed, idle, pending, restsUntil, Submission } from "./Submission.ts";
import { told } from "./Toasts.ts";
import { type Holding, Unsaved } from "./Unsaved.ts";
import { Kept, type Texts, Unsent, unsentMark, wrote } from "./Unsent.ts";
import { Untouch } from "./Untouched.ts";
import { Words } from "./Words.ts";

/** A part of what a form holds, and how the whole looks with another value in its place. */
export interface Cell<A, Whole> {
  /** The path to it, such as `address.lines.0`. */
  readonly path: string;
  readonly value: A;
  readonly set: (value: A) => Whole;
}

/** A field of a part that is a record. One that is given nothing is left out, as its schema has it. */
export const at = <A extends object, K extends keyof A & string, Whole>(
  { path, set, value }: Cell<A, Whole>,
  key: K,
): Cell<A[K], Whole> => {
  const field = Optic.id<A>().optionalKey(key);
  return {
    path: path === "" ? key : `${path}.${key}`,
    value: value[key],
    set: (next) => set(field.replace(next, value)),
  };
};

/** The entries of a part that is a list. */
export const entriesOf = <A, Whole>({
  path,
  set,
  value,
}: Cell<ReadonlyArray<A>, Whole>): ReadonlyArray<Cell<A, Whole>> =>
  Array.map(value, (entry, index) => ({
    path: `${path}.${index}`,
    value: entry,
    set: (next) => set(Array.map(value, (other, position) => (position === index ? next : other))),
  }));

/** The entry of a part that has one for each of several things, if it has one for this. */
export const entryOf = <A, Whole>(
  { path, set, value }: Cell<Readonly<Record<string, A>>, Whole>,
  key: string,
): Option.Option<Cell<A, Whole>> =>
  Option.map(Record.get(value, key), (entry) => ({
    path: `${path}.${key}`,
    value: entry,
    set: (next) => set(Record.set(value, key, next)),
  }));

export const added = <A, Whole>({ set, value }: Cell<ReadonlyArray<A>, Whole>, entry: A): Whole =>
  set([...value, entry]);

export const removed = <A, Whole>({ set, value }: Cell<ReadonlyArray<A>, Whole>, index: number): Whole =>
  set(Array.remove(value, index));

/** An entry at another place, with those between closing up. Where there is no such place, all stay where they are. */
export const arranged = <A, Whole>({ set, value }: Cell<ReadonlyArray<A>, Whole>, from: number, to: number): Whole =>
  set(
    pipe(
      Array.get(value, from),
      Option.flatMap((entry) => Array.insertAt(Array.remove(value, from), to, entry)),
      Option.getOrElse(() => value),
    ),
  );

/** An entry in the place of its neighbour, which is `by` places further. */
export const moved = <A, Whole>(cell: Cell<ReadonlyArray<A>, Whole>, index: number, by: -1 | 1): Whole =>
  arranged(cell, index, index + by);

/**
 * The same with something else at a path, whether or not it may stand there. The part that a path leads through is one that
 * is there, as its name can have dots itself, such as that of a domain.
 */
const placed = (whole: unknown, path: string, value: unknown): unknown => {
  if (path === "") return value;
  const within = (key: string, part: unknown) =>
    path === key || String.startsWith(`${key}.`)(path) ? placed(part, String.slice(key.length + 1)(path), value) : part;
  if (Array.isArray(whole)) return Array.map(whole, (entry, index) => within(`${index}`, entry));
  return Predicate.isReadonlyObject(whole) ? Record.map(whole, (part, key) => within(key, part)) : whole;
};

/** How a value is written as text, and read again. */
export interface Notation<A> {
  readonly show: (value: A) => string;
  readonly read: (text: string) => A;
}

export const inNotation = <A, Whole>(
  { path, set, value }: Cell<A, Whole>,
  { read, show }: Notation<A>,
): Cell<string, Whole> => ({ path, value: show(value), set: (text) => set(read(text)) });

/** What a form holds at first when it changes something that is there already. */
export const filled = <A, Whole>(input: Schema.Codec<A, Whole>): ((value: A) => Whole) => {
  const encode = Schema.encodeUnknownResult(input);
  // What the server has sent was read by the same schema, so it can be written by it.
  return (value) => Result.getOrThrow(encode(value));
};

/** All that a form holds, and what stands in fields whose values are no texts. */
interface Held<Whole> {
  readonly values: Whole;
  readonly drafts: Readonly<Record<string, string>>;
}

/**
 * What a control tells its form: what it was drawn from, and what somebody made of that. Several can be changed before
 * any is drawn again, as by a program that fills in passwords, so each tells only of the difference.
 */
export interface Change<Whole> {
  readonly _tag: "Changed";
  readonly from: Held<Whole>;
  readonly to: Held<Whole>;
}

/** Makes such a change. */
export type Tell<Whole> = (values: Whole, draft?: Readonly<Record<string, string>>) => Change<Whole>;

/** What controls need besides the form: the words for the reader, what they may do, and to live as long as they are there. */
type Needs = Component.Shared.Of<typeof Rights | typeof Words> | Scope.Scope;

/** What fields draw within a form. */
export type Drawn<M> = View.Content<M, Needs | Component.Shared<string>>;

/** Puts a control into a form. It is a component of its own, whose messages go to the form, and can hold other fields. */
export type Within<Whole> = <M>(
  h: Html.H<M>,
  key: string,
  draw: (h: Html.H<Change<Whole>>, tell: Tell<Whole>) => Drawn<Change<Whole>>,
) => Drawn<M>;

/** What draws a control. It is a function, and every view of the form gives a new one, so it never travels with a page. */
export type Draw<Whole> = (h: Html.H<Change<Whole>>) => Drawn<Change<Whole>>;

const Root = Html.ref("Form", "form");

/** How many parts of a whole are different. A list is one part, as an entry that is added moves all others. */
const differences = (one: unknown, other: unknown): number =>
  Equal.equals(one, other)
    ? 0
    : Predicate.isReadonlyObject(one) && Predicate.isReadonlyObject(other)
      ? pipe(
          Array.union(Record.keys(one), Record.keys(other)),
          Array.map((key) => differences(one[key], other[key])),
          Number.sumAll,
          // What has no parts to compare, such as a file or a secret, is one itself.
          Number.max(1),
        )
      : 1;

/** A file, a secret and a moment are each one thing, and have a prototype that says so. */
const hasParts = (value: unknown): value is Readonly<Record<string, unknown>> =>
  Predicate.isReadonlyObject(value) && Object.getPrototypeOf(value) === Object.prototype;

/**
 * What is there now, with the change that made one thing of another. Where nothing was changed, it stays as it is, and what
 * is gone by now stays gone.
 */
const changed = (from: unknown, to: unknown, now: unknown): unknown => {
  if (Equal.equals(from, to)) return now;
  if (Equal.equals(from, now)) return to;
  if (hasParts(from) && hasParts(to) && hasParts(now)) {
    return Array.reduce(Array.union(Record.keys(from), Record.keys(to)), now, (whole, key) =>
      Equal.equals(from[key], to[key])
        ? whole
        : !Record.has(to, key)
          ? Record.remove(whole, key)
          : Record.has(from, key) && !Record.has(now, key)
            ? whole
            : { ...whole, [key]: changed(from[key], to[key], now[key]) },
    );
  }
  // An entry that was added or removed has moved the others, and then the whole list is what was changed.
  return Array.isArray(from) &&
    Array.isArray(to) &&
    Array.isArray(now) &&
    from.length === to.length &&
    to.length === now.length
    ? Array.map(to, (entry, index) => changed(from[index], entry, now[index]))
    : to;
};

/** Ends the path of the choice that decides what the thing around it is. */
const tag = "._tag";

/** A browser would leave the page for a file that is dropped beside. */
const dropping: Html.DropTargetOptions = { accepts: ["Files"], dropEffect: "copy", preventDefault: "always" };

/** The call that a form or a button makes: a command service for an endpoint of the API, or one that does the same. */
export interface Sender<Args, Sent, R> {
  readonly success: Schema.Codec<Sent>;
  readonly make: (args: Args) => Command.Unmatched<Sent, Failure, R, "Effect">;
}

interface Options<A, Whole, Subject, Args, Sent, R> {
  /** What is sent. */
  readonly input: Schema.Codec<A, Whole>;
  readonly command: Sender<Args, Sent, R>;
  /** What it needs to send it, if that is not what is usual on the page. */
  readonly needs?: Need | undefined;
  /** The form is blank again once it was sent, as befits one that adds something or holds a secret. */
  readonly isOnceOnly?: boolean;
  /** Leaves out what the form shall not hold any longer once it was sent, such as a new secret among other things. */
  readonly forget?: (values: Whole) => Whole;
  /** Nobody would miss what it holds, such as a choice, a filter or what someone signs in with. Whoever leaves is not asked. */
  readonly isFleeting?: boolean;
  /** What of it is lost if somebody leaves now, where something else keeps it, such as a draft at the server. */
  readonly loses?: (values: Whole, subject: Subject) => Holding;
  /** The secret that was wrong, if it was that. It is blank again then, gets the focus, and says so itself. */
  readonly blames?: (failure: Failure, whole: Cell<Whole, Whole>) => Cell<Redacted.Redacted, Whole> | null;
  /** What or whom it is about, where it is done only once somebody has shown again who they are. */
  readonly names?: (input: A) => string;
  /** The texts that the browser keeps until they are sent, if the page says under which name. */
  readonly keeps?: (whole: Cell<Whole, Whole>) => ReadonlyArray<Cell<string, Whole>>;
  /**
   * Where to go on once the subject is gone, if the page is about it: the list of such things, or what has taken its
   * place.
   */
  readonly backTo?: (subject: Subject, result: Sent) => string;
}

const anyhow = { disableChecks: true };

const noSecret = Redacted.make("");

/** JSON has no word for what stands for a number that was not written yet, so its name stands there under this one. */
const unwritten = "~number";

const isList = (value: Schema.Json): value is Schema.JsonArray => Array.isArray(value);
const isRecord = (value: Schema.Json): value is Schema.JsonObject => Predicate.isObject(value);
const throughout = (value: Schema.Json, change: (value: Schema.Json) => Schema.Json): Schema.Json =>
  isList(value)
    ? Array.map(value, (entry) => change(entry))
    : isRecord(value)
      ? Record.map(value, (entry) => change(entry))
      : value;
const withUnwritten = (value: Schema.Json): Schema.Json =>
  Predicate.isNumber(value) && !globalThis.Number.isFinite(value)
    ? { [unwritten]: `${value}` }
    : throughout(value, withUnwritten);
const fromUnwritten = (value: Schema.Json): Schema.Json =>
  Predicate.hasProperty(value, unwritten) && Predicate.isString(value[unwritten])
    ? Option.getOrElse(Number.parse(value[unwritten]), () => Problem.noNumber)
    : throughout(value, fromUnwritten);

/**
 * What a form holds, by its shape and not by its rules. Those are not kept
 * before it is filled in, and it still has to come from the server, and to be
 * there again for whoever comes back to the page. It is declared over the whole,
 * because the library looks there for secrets, and keeps no state that has one.
 */
export const unfinished = <Whole>(whole: Schema.Codec<Whole>): Schema.Codec<Whole> =>
  Schema.declareConstructor<Whole>()(
    [whole],
    ([held]) => {
      const read = SchemaParser.decodeUnknownEffect(held, anyhow);
      return (input) => read(input);
    },
    {
      toCodecJson: ([held]) => {
        const json = Schema.toCodecJson(held);
        return Schema.link<Whole>()(Schema.Json, {
          decode: SchemaGetter.transformEffect((kept) => SchemaParser.decodeEffect(json, anyhow)(fromUnwritten(kept))),
          encode: SchemaGetter.transformEffect((values) =>
            Effect.map(SchemaParser.encodeUnknownEffect(json, anyhow)(values), withUnwritten),
          ),
        });
      },
    },
  );

const build = <A, Whole extends object, Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  {
    backTo,
    blames = Function.constNull,
    command,
    forget = Function.identity,
    input,
    isFleeting = false,
    isOnceOnly = false,
    keeps = Array.empty,
    loses = Function.constant<Holding>("page"),
    names,
    needs,
  }: Options<A, Whole, Subject, Args, Sent, R>,
  args: (input: A, subject: Subject, known: Whole) => Args,
  isNew: boolean,
) => {
  const Values = unfinished(Schema.toEncoded(input));
  const Drafts = Schema.Record(Schema.String, Schema.String);
  const Held = Schema.Struct({ values: Values, drafts: Drafts });
  const isHeld = Schema.is(Held);
  const isWhole = Schema.is(Values);
  const Changing = Schema.Struct({ from: Held, to: Held });
  const Message = UiSchema.TaggedEnum({
    Changed: Changing.fields,
    Refreshed: { values: Values },
    /** What goes along with the button, such as another choice than the one that the form shows. */
    Pressed: { along: Schema.NullOr(Changing) },
    Sent: { result: command.success, values: Values },
    /** What was to take the thing of the page away has not made anything old, so the page still has to look again. */
    Failed: { failure: Failure },
    Rested: {},
  });
  /** The form for the controls within it, which tell it what people change. */
  const Within = Component.sharedKey({ name, schema: Schema.Null, message: Message, receives: ["Changed"] });
  const Control = Html.component({
    name: "Control",
    props: Schema.Struct({ draw: Schema.declare((draw): draw is Draw<Whole> => Predicate.isFunction(draw)) }),
    model: Schema.Null,
    message: Message.cases.Changed,
  }).make({
    init: () => null,
    update: ($, change) => $.send(Within, change),
    view: (h) => h.props.draw(h),
  });
  const Events = UiSchema.TaggedEnum({
    Sent: {
      result: command.success,
      /** What was sent, for a page that goes on from it. */
      values: Values,
    },
  });
  const decode = Schema.decodeUnknownResult(input, { errors: "all", reportInput: true });
  const problemsOf = (values: unknown): Problem.Problems =>
    Result.match(decode(values), { onFailure: ({ issue }) => Problem.ofIssue(issue), onSuccess: () => new Map() });

  const wholeOf = (value: Whole): Cell<Whole, Whole> => ({ path: "", value, set: Function.identity });
  const blamedIn = (submission: Submission, values: Whole) =>
    submission._tag === "Failed" ? blames(submission.failure, wholeOf(values)) : null;
  /** What was sent, without what is typed anew. */
  const withoutBlamed = (submission: Submission, values: Whole): Whole =>
    blamedIn(submission, values)?.set(noSecret) ?? values;
  const textsOf = (values: Whole): Texts =>
    Record.fromIterableWith(keeps(wholeOf(values)), ({ path, value }) => [path, value]);
  /** What it holds once somebody comes back to it. */
  const withKept = (values: Whole, kept: Kept | null | undefined): Whole =>
    Array.reduce(Record.toEntries(kept?.texts ?? {}), values, (whole, [path, text]) =>
      pipe(
        Array.findFirst(keeps(wholeOf(whole)), (cell) => cell.path === path),
        Option.match({ onNone: () => whole, onSome: ({ set }) => set(text) }),
      ),
    );
  /** What the browser is to keep of it from now on. */
  const unsentIn = (kept: Kept, values: Whole, known: Whole) => {
    const texts = textsOf(values);
    return wrote({ name: kept.name, texts: Equal.equals(texts, textsOf(known)) ? null : texts });
  };

  return Html.component({
    name,
    props: Schema.Struct({
      initial: Values,
      subject,
      /** What is told once it was done, or null if what comes then says it by itself. Otherwise it was saved. */
      success: Schema.optionalKey(Schema.NullOr(Schema.String)),
      /** What the browser has kept of it, or null if it keeps nothing. */
      kept: Schema.optionalKey(Schema.NullOr(Kept)),
    }),
    model: Schema.Struct({
      values: Values,
      /** What it held at first, or when it was sent. Whatever is different from it is not saved yet. */
      known: Values,
      /** What stands in the fields whose values are not texts. */
      drafts: Drafts,
      /** Nobody is told what is wrong before they tried to send the form. */
      tried: Schema.Boolean,
      submission: Submission,
    }),
    message: Message,
    events: Events,
    reads: {
      words: Words,
      rights: Rights,
      unsaved: {
        provider: Unsaved,
        optional: true,
        report: ({ known, values }, { kept, subject: about }) =>
          isFleeting || Equal.equals(values, known) || Equal.equals(values, withKept(known, kept))
            ? "nothing"
            : loses(values, about),
      },
      unsent: { provider: Unsent, optional: true },
    },
    shares: { key: Within, value: () => null, schema: Schema.Null, receives: ["Changed"] },
  }).make({
    init: ({ props: { initial, kept } }) => ({
      values: withKept(initial, kept),
      known: initial,
      drafts: {},
      tried: false,
      submission: idle,
    }),
    onPropsChange: ({ initial, kept }, previous) =>
      Equal.equals(initial, previous.initial) && Equal.equals(kept, previous.kept)
        ? undefined
        : Message.Refreshed({ values: initial }),
    subscriptions: ({ model: { submission } }) => {
      const until = restsUntil(submission);
      return [
        until !== null &&
          Subscription.make("resting", DateTime.toEpochMillis(until), (moment) =>
            Stream.fromEffect(
              Effect.flatMap(Clock.currentTimeMillis, (now) => Effect.sleep(Math.max(moment - now, 0))),
            ).pipe(Stream.map(() => Message.Rested())),
          ),
      ];
    },
    update: ($, message) =>
      Message.match(message, {
        Changed: ({ from, to }) => {
          const { drafts, known, submission, values } = $.model;
          const { kept } = $.props;
          const now = changed(from, to, { values, drafts });
          const held = isHeld(now) ? now : to;
          // What was tried too often does not keep anybody from trying something else.
          const isElse =
            restsUntil(submission) !== null &&
            !Equal.equals(withoutBlamed(submission, values), withoutBlamed(submission, held.values));
          const next = $.set({
            ...$.model,
            ...held,
            submission: submission._tag === "Done" || isElse ? idle : submission,
          });
          return Predicate.isNullish(kept) ? next : next.send(Unsent, unsentIn(kept, held.values, known));
        },
        // What the form is about has changed elsewhere. Only what someone has typed here stays.
        Refreshed: ({ values: next }) => {
          const { known, values } = $.model;
          if (Equal.equals(values, known)) {
            return { ...$.model, values: withKept(next, $.props.kept), known: next, drafts: {} };
          }
          const merged = changed(known, values, next);
          return isWhole(merged) ? { ...$.model, values: merged, known: next } : $.model;
        },
        // Nothing is sent while the last thing is on its way, or by whoever only looks.
        Pressed: ({ along }) => {
          const held = Struct.pick($.model, ["values", "drafts"]);
          const all = along === null ? held : changed(along.from, along.to, held);
          const { values } = isHeld(all) ? all : held;
          return $.reads.rights.looksOnly || $.model.submission._tag === "Pending"
            ? $.model
            : Result.match(decode(values), {
                onFailure: () =>
                  $.set({ ...$.model, tried: true, submission: idle }).run(FormFocusInvalid.make({ ref: Root })),
                onSuccess: (decoded) =>
                  $.set({ ...$.model, tried: false, submission: pending })
                    .send(Purpose, pursued($.reads.unsaved?.title ?? null, names?.(decoded)))
                    .run(
                      command.make(args(decoded, $.props.subject, $.model.known)).pipe(
                        Command.match({
                          onSuccess: (result) => Message.Sent({ result, values }),
                          onFailure: (failure) => Message.Failed({ failure }),
                        }),
                      ),
                    ),
              });
        },
        Sent: ({ result, values: sent }) => {
          const { drafts, values } = $.model;
          const { initial, kept, success = $.reads.words.messages.common.saved } = $.props;
          const held = { values: isOnceOnly ? initial : forget(values), known: isOnceOnly ? initial : forget(sent) };
          const blank = $.set({
            ...held,
            // Someone may have gone on typing in the meantime.
            drafts: isOnceOnly || Equal.equals(values, sent) ? {} : drafts,
            tried: false,
            submission: done,
          }).emit(Events.Sent({ result, values: sent }));
          const step = isOnceOnly ? blank.run(Untouch.make({ form: Root })) : blank;
          const next = Predicate.isNullish(kept) ? step : step.send(Unsent, unsentIn(kept, held.values, held.known));
          const said = success === null ? next : next.send(ToastProvider, told(success));
          return backTo === undefined ? said : said.send(GoingOn, goneTo(backTo($.props.subject, result)));
        },
        Failed: ({ failure }) => {
          const { values } = $.model;
          const submission = failed(failure);
          const set = $.set({ ...$.model, values: withoutBlamed(submission, values), submission });
          return blamedIn(submission, values) === null ? set : set.run(FormFocusInvalid.make({ ref: Root }));
        },
        Rested: () => ({ ...$.model, submission: idle }),
      }),
    parts: (p, { drafts, known, submission, tried, values }) => {
      const problems = tried ? problemsOf(values) : new Map<string, Problem.Problem>();
      const whole = wholeOf(values);
      const change = (next: Whole, written = drafts) =>
        Message.Changed({ from: { values, drafts }, to: { values: next, drafts: written } });
      /**
       * What stands in a field whose value is written in some notation. What was typed stays as it is, also if it does not
       * read as one, for as long as it says what the form holds. Another field or the server may have changed that.
       */
      const draft = ({ path, set, value }: Cell<string, Whole>): string =>
        pipe(
          Record.get(drafts, path),
          Option.filter((typed) => Equal.equals(set(typed), values)),
          Option.getOrElse(() => value),
        );
      return {
        whole,
        submission,
        /** The path of what was wrong, if the server has said that it was that. */
        blamed: blamedIn(submission, values)?.path ?? null,
        /** What it held at first, or when it was sent, and how many parts of it are different now. */
        known,
        unsaved: differences(known, values),
        /** Whether whoever looks at it may send it. */
        maySend: p.reads.rights.may(needs),
        /** Whether it shows a record, and is worth a look even for those who may not send it. */
        isRecord: !(isOnceOnly || isNew),
        id: (path: string): string => p.id(path),
        /** What is wrong with a part itself, for one whose parts say on their own what is wrong with them. */
        ownProblem: (path: string): Problem.Problem | undefined => problems.get(path),
        /** What is wrong with a part, or with the first one within it that has something. */
        problem: (path: string): Problem.Problem | undefined =>
          problems.get(path) ??
          pipe(
            Array.fromIterable(problems),
            Array.findFirst(([within]) => String.startsWith(`${path}.`)(within)),
            Option.map(([, problem]) => problem),
            Option.getOrUndefined,
          ),
        /** Whether someone has tried to send it as it is, so that it tells what is missing. */
        wasTried: tried || submission._tag === "Failed",
        /** Whether a part may not be left blank. The schema knows, so no page has to say it. */
        isRequired: <B>(cell: Cell<B, Whole>, blank: B): boolean => problemsOf(cell.set(blank)).has(cell.path),
        /**
         * The same for a part whose type has no blank, such as a choice that is not made yet. If the choice decides what
         * the thing around it is, the problem is that of the thing.
         */
        refuses: (path: string, blank: unknown): boolean => {
          const found = problemsOf(placed(values, path, blank));
          return found.has(path) || (String.endsWith(tag)(path) && found.has(String.slice(0, -tag.length)(path)));
        },
        /**
         * A form that is sent before the script runs does not put what was filled in into an address. What the browser
         * has kept of it is there before that already (`Early.ts`).
         */
        root: p.part("form", (b) =>
          b
            .ref(Root)
            .attrs({ method: "post", novalidate: "", [unsentMark]: p.props.kept?.name })
            .on("submit", Message.Pressed({ along: null }))
            .onMount(SentByKey().pipe(Mount.map(() => Message.Pressed({ along: null })))),
        ),
        control: ((h, key, draw) =>
          Control(h, {
            key,
            props: { draw: (within) => draw(within, (next, written) => change(next, { ...drafts, ...written })) },
          })) satisfies Within<Whole>,
        draft,
        lines: p.part("textarea", (b, cell: Cell<string, Whole>) =>
          b
            .attr("id", p.id(cell.path))
            .value(cell.value)
            .on("input", ({ value }) => change(cell.set(value))),
        ),
        /** A field in which a value is written in some notation. What does not read as one stays as it is. */
        written: p.part("input", (b, { path, set, value }: Cell<string, Whole>) =>
          b
            .attr("id", p.id(path))
            .value(draft({ path, set, value }))
            .on("input", ({ value: text }) => change(set(text), { ...drafts, [path]: text })),
        ),
        /** Adds files. It is emptied each time, so that a file that was removed can be chosen again. */
        files: p.part("input", (b, cell: Cell<ReadonlyArray<File>, Whole>) =>
          b
            .attrs({ id: p.id(cell.path), type: "file", multiple: "" })
            .value("")
            .on("change", ({ files }) => change(cell.set([...cell.value, ...files]))),
        ),
        /** Adds files as well when they are dropped on it or pasted within it. A text that also comes as a picture is pasted as text. */
        receives: p.part("div", (b, cell: Cell<ReadonlyArray<File>, Whole>) => {
          const adding = (files: ReadonlyArray<File>) =>
            Array.isReadonlyArrayEmpty(files) ? undefined : change(cell.set([...cell.value, ...files]));
          return b
            .on("drop", ({ files }) => adding(files), dropping)
            .on("paste", ({ files, text }) => (text === "" ? adding(files) : undefined), { preventDefault: true });
        }),
        /** Another button that sends the form, with something else in it than it shows. */
        sends: p.part("button", (b, next: Whole) =>
          b
            .attr("type", "button")
            .on("click", Message.Pressed({ along: { from: { values, drafts }, to: { values: next, drafts } } })),
        ),
        /**
         * A button that changes what the form holds, such as by a further entry
         * of a list. Entries may change their places, so what is typed and does
         * not read as a value is forgotten.
         */
        changes: p.part("button", (b, next: Whole) => b.attr("type", "button").on("click", change(next, {}))),
      };
    },
  });
};

/** Makes the form for a schema. The name of the component is only told apart from others at run time. */
export const make = <A, Whole extends object, Args, Sent, R>(
  name: string,
  options: Options<A, Whole, null, Args, Sent, R> & { readonly args: (input: A) => Args },
) => build(name, Schema.Null, options, options.args, true);

/**
 * Makes a form about something that is there already, such as the service whose ID goes along with what is sent. One that
 * sends only what was changed compares that with what it held at first.
 */
export const about = <A, Whole extends object, Subject, SubjectCode, Args, Sent, R>(
  name: string,
  subject: Schema.Codec<Subject, SubjectCode>,
  options: Options<A, Whole, Subject, Args, Sent, R> & {
    readonly args: (input: A, subject: Subject, known: Whole) => Args;
  },
) => build(name, subject, options, options.args, false);
