/** A preview of a page of which one part is worked on: that part has a frame, and any other can be chosen by a press. */
import { Array, Effect, Number, Option, Queue, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";

import { PagePart } from "#domain/Front";

/** The part that is worked on, and what stands at its frame. */
export const Marked = Schema.Struct({ part: PagePart, name: Schema.String });
type Marked = typeof Marked.Type;

export const Told = UiSchema.TaggedEnum({
  /** How high all of the page is, in pixels of its own. */
  Measured: { height: Schema.Finite },
  Pressed: { part: PagePart },
});
type Told = typeof Told.Type;

const isPart = Schema.is(PagePart);

const partsIn = ({ contentDocument }: HTMLIFrameElement): ReadonlyArray<HTMLElement> =>
  Array.fromIterable(contentDocument?.querySelectorAll<HTMLElement>("[data-part]") ?? []);

const mark = (node: HTMLIFrameElement, marked: Marked): void => {
  Array.forEach(partsIn(node), ({ dataset }) => {
    if (dataset["part"] === marked.part) dataset["marked"] = marked.name;
    else delete dataset["marked"];
  });
};

/** The part at a place of the window. The last one is within the others. */
const pressedAt = (node: HTMLIFrameElement, { clientX, clientY }: MouseEvent): Option.Option<PagePart> => {
  const { left, top, width } = node.getBoundingClientRect();
  const share = width / node.offsetWidth;
  const isThere = (element: HTMLElement) => {
    const place = element.getBoundingClientRect();
    return (
      Number.between((clientX - left) / share, { minimum: place.left, maximum: place.right }) &&
      Number.between((clientY - top) / share, { minimum: place.top, maximum: place.bottom })
    );
  };
  return Option.flatMap(Array.findLast(partsIn(node), isThere), ({ dataset }) =>
    Option.liftPredicate(dataset["part"], isPart),
  );
};

/**
 * No script runs in the page, and nothing on it can be pressed. So the frame is put around the part from here, and where
 * somebody presses is looked up from here.
 */
export const MarkedPage = Mount.makeStream(
  "MarkedPage",
  { args: { marked: Marked } },
  (node: HTMLIFrameElement, first, changes) =>
    Stream.callback<Told>((queue) =>
      Effect.gen(function* () {
        let { marked } = first;

        // Letters and pictures that come later may make the page higher.
        const growing = yield* Effect.acquireRelease(
          Effect.sync(
            () =>
              new ResizeObserver(() => {
                const page = node.contentDocument?.documentElement;
                if (page === undefined) return;
                // It is at least as high as its window, so for a moment that has no height.
                node.style.blockSize = "0";
                const { scrollHeight: height } = page;
                node.style.blockSize = "";
                Queue.offerUnsafe(queue, Told.Measured({ height }));
              }),
          ),
          (observer) => Effect.sync(() => observer.disconnect()),
        );
        const show = () => {
          if (!Array.isReadonlyArrayNonEmpty(partsIn(node))) return;
          mark(node, marked);
          if (node.contentDocument !== null) growing.observe(node.contentDocument.documentElement);
        };
        const signal = yield* Effect.abortSignal;
        node.addEventListener("load", show, { signal });
        node.parentElement?.addEventListener(
          "click",
          (event) => {
            Option.map(pressedAt(node, event), (part) => Queue.offerUnsafe(queue, Told.Pressed({ part })));
          },
          { signal },
        );
        show();
        yield* Stream.runForEach(changes, (now) =>
          Effect.sync(() => {
            ({ marked } = now);
            mark(node, marked);
          }),
        );
      }),
    ),
);
