/**
 * What somebody changes on a page and holds at once: it shows before the server has it, and can be taken back.
 *
 * An answer that was asked for before a change can come in after it. So how something stands on the page says nothing of
 * whether a change is in it, and nobody has to look: `GoingOn` knows what was asked for when, and a wish shows until
 * there are answers that were asked for after it was granted.
 */
import { Array, Equal, Schema, Struct } from "effect";

/** Up to which change all that the pages know has been asked for anew, and up to which it is there, as `GoingOn` says. */
interface Known {
  readonly asked: number;
  readonly answered: number;
}

/** What is wished of something that is a `Whole`. */
export interface Wish<Whole extends object> {
  /** What was changed, as long as the answers may be without it. */
  readonly changed: Partial<Whole>;
  /** How many changes are on their way. */
  readonly underway: number;
  /** What had been asked for once the last change was there. */
  readonly asked: number;
  /** How it stood before the last change, for whoever takes that back. */
  readonly before: Partial<Whole> | null;
}

/** For the state of a component, from what can be changed there. */
export const Wish = <Change, Code>(change: Schema.Codec<Change, Code>) =>
  Schema.Struct({
    changed: change,
    underway: Schema.Int,
    asked: Schema.Int,
    before: Schema.NullOr(change),
  });

/** Nothing is wished. */
export const none = { changed: {}, underway: 0, asked: 0, before: null } as const;

const pending = <Whole extends object>(
  { asked, changed, underway }: Wish<Whole>,
  { answered }: Known,
): Partial<Whole> => (underway === 0 && answered > asked ? {} : changed);

/** How it stands for whoever looks: as the server says, and as was wished since. */
export const shown = <Whole extends object>(whole: Whole, wish: Wish<Whole>, known: Known): Whole => ({
  ...whole,
  ...pending(wish, known),
});

/** Something more is wished, and sent to the server. */
export const wished = <Whole extends object>(
  whole: Whole,
  wish: Wish<Whole>,
  known: Known,
  change: Partial<Whole>,
): Wish<Whole> & { readonly before: Partial<Whole> } => ({
  ...wish,
  changed: { ...pending(wish, known), ...change },
  underway: wish.underway + 1,
  before: { ...change, ...Struct.pick(shown(whole, wish, known), Struct.keys(change)) },
});

/** The server has done it. */
export const granted = <Whole extends object>(wish: Wish<Whole>, { asked }: Known): Wish<Whole> => ({
  ...wish,
  underway: wish.underway - 1,
  asked,
});

/** The server has refused it, so that it stands as before, unless something else was wished meanwhile. */
export const refused = <Whole extends object>(
  wish: Wish<Whole>,
  known: Known,
  change: Partial<Whole>,
  before: Partial<Whole>,
): Wish<Whole> => {
  const isStill = (key: keyof Whole) => Equal.equals(wish.changed[key], change[key]);
  return {
    ...granted(wish, known),
    before: null,
    changed: { ...wish.changed, ...Struct.pick(before, Array.filter(Struct.keys(change), isStill)) },
  };
};
