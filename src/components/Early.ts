/**
 * Runs before a page shows anything, and stands in for the scripts that take the page over (`Start.ts`) until they have.
 * A page can be read and filled in at once, but nothing hears its buttons yet, and a browser would send a form by itself
 * and lose what is in it. So what somebody presses is kept, the page says so, and it is done once the page is ready.
 *
 * It holds the page up, as every script does that is no module, so it is small and imports nothing, Effect included. All
 * of it is in a function, as its names would otherwise be those of the scripts of other makers too.
 */
/* oxlint-disable effecttsgo/global-date, effecttsgo/global-json, effecttsgo/prefer-effect-array, effecttsgo/prefer-effect-record, effecttsgo/prefer-effect-string, unicorn/consistent-function-scoping -- It imports nothing, and has no names outside of its function. */
import type { cookieNames } from "#domain/Preferences";

import type { InBrowser } from "./Unsent.ts";

/** What the other scripts tell: that they begin to take the page over, that they have, or that they never will. */
export type Signal = "wsctl:taking" | "wsctl:ready" | "wsctl:stuck";

/** What the server puts into a page for this script. */
export interface Marks {
  /** The name of the time zone that the page is made in, if it is not known to be the one of whoever reads it. */
  readonly timeZone: "wsctl-time-zone";
  /** The element with what is told. Each text in it is hidden, and named by when it is told. */
  readonly notice: "early";
}
export type Told = "held" | "stuck";

/** Where the browser keeps what was written and not sent, and the attribute with which a form says what of it is its own. */
export type UnsentKey = "wsctl-unsent";
export type UnsentMark = "data-unsent";

(() => {
  const cookie: (typeof cookieNames)["timeZone"] = "wsctl_time_zone";
  const zoneMark: Marks["timeZone"] = "wsctl-time-zone";
  const noticeMark: Marks["notice"] = "early";
  const taking: Signal = "wsctl:taking";
  const ready: Signal = "wsctl:ready";
  const stuck: Signal = "wsctl:stuck";
  const unsentKey: UnsentKey = "wsctl-unsent";
  const unsentMark: UnsentMark = "data-unsent";

  // Tells the server what time it is here, for whoever has not chosen a time zone.
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  document.cookie = `${cookie}=${encodeURIComponent(timeZone)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
  const shown = document.querySelector(`meta[name="${zoneMark}"]`)?.getAttribute("content") ?? timeZone;
  const [arrival] = performance.getEntriesByType("navigation");
  const isFirst = arrival instanceof PerformanceNavigationTiming && arrival.type !== "reload";
  // A page in the time of the operator is asked for again, so that no page shows times of two places. Nothing of it is
  // there yet that could be read or filled in. Where the server never sees the cookie, as in the demo, it stays as it came.
  if (shown !== timeZone && isFirst && document.cookie.includes(cookie)) {
    window.stop();
    window.location.reload();
    return;
  }

  /** Where something stands in the page. */
  const placeOf = (element: Element): string => {
    const around = element.parentElement;
    return around === null || element.id === "app"
      ? "#app"
      : `${placeOf(around)} > :nth-child(${[...around.children].indexOf(element) + 1})`;
  };
  /** What tells something from what else may stand in its place. */
  const nameOf = (element: Element): string => {
    const text = element.matches("button, a, summary") ? element.textContent : "";
    return [element.localName, element.getAttribute("name"), element.getAttribute("aria-label"), text].join(" ");
  };

  /** Something that somebody did, and how it is done again to what stands there once the page is taken over. */
  interface Deed {
    readonly to: HTMLElement;
    readonly place: string;
    readonly redo: (there: HTMLElement) => void;
  }
  const deed = (to: HTMLElement, redo: Deed["redo"]): Deed => ({ to, place: placeOf(to), redo });

  /** What was pressed, in its order. */
  let held: ReadonlyArray<Deed> = [];
  /** What else was done, as it was when the scripts began. */
  let done: ReadonlyArray<Deed> = [];
  /** Whether something is filled in that whoever leaves is asked about. */
  let isBegun = false;

  let told: Told | null = null;
  const show = () => {
    for (const text of document.querySelectorAll<HTMLElement>(`#${noticeMark} > *`)) {
      text.hidden = text.dataset["told"] !== told;
    }
  };
  const tell = (next: Told | null) => {
    told = next;
    show();
  };
  // The page may still be on its way when something is pressed, and what is told stands at its end.
  document.addEventListener("readystatechange", show, { once: true });

  type Field = HTMLInputElement | HTMLTextAreaElement;
  const isField = (value: unknown): value is Field =>
    value instanceof HTMLInputElement || value instanceof HTMLTextAreaElement;

  /** Shows what was written on an earlier visit and not sent, so that nobody writes something else in its place unknowingly. */
  const comeBack = () => {
    const marked = [...document.querySelectorAll<HTMLFormElement>(`form[${unsentMark}]`)];
    if (marked.length === 0) return;
    try {
      const drawer: InBrowser | null = JSON.parse(window.localStorage.getItem(unsentKey) ?? "null");
      for (const { name, texts, until } of drawer?.forms ?? []) {
        const form = marked.find((one) => one.getAttribute(unsentMark) === name);
        if (form === undefined || until <= Date.now()) continue;
        for (const [path, text] of Object.entries(texts)) {
          const field = form.elements.namedItem(path);
          if (!isField(field) || field.value !== field.defaultValue) continue;
          field.value = text;
        }
      }
    } catch {
      // The browser keeps nothing for this site, or nothing that can be read.
    }
  };
  document.addEventListener("readystatechange", comeBack, { once: true });

  const hold = (next: ReadonlyArray<Deed>) => {
    for (const { to } of held) to.removeAttribute("aria-busy");
    for (const { to } of next) to.setAttribute("aria-busy", "true");
    held = next;
    tell(next.length === 0 ? null : "held");
  };

  /**
   * A choice stands, whatever comes after it. What sends a form, opens something or leads elsewhere is only done if it
   * was the last thing that somebody did: a form is not sent while they go on filling it in.
   */
  const standing = () => held.filter(({ to }) => to.matches("button[type=button]"));

  const keep = (event: Event, control: HTMLElement) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const press = deed(control, (there) => {
      if (there instanceof HTMLFormElement) there.requestSubmit();
      else there.click();
    });
    // Whoever sees nothing happen presses twice, and means it once.
    hold([...standing().filter(({ to }) => to !== control), press]);
  };

  /** Whether a field is another than the page came with. */
  const isChanged = (field: Field | HTMLSelectElement): boolean => {
    if (field instanceof HTMLSelectElement) {
      const [first, ...others] = field.options;
      return field.value !== (others.find((option) => option.defaultSelected) ?? first)?.value;
    }
    return field.matches("[type=checkbox], [type=radio]")
      ? field instanceof HTMLInputElement && field.checked !== field.defaultChecked
      : field.value !== field.defaultValue;
  };

  /** Fills a field in as somebody would. */
  const refill = (field: Field | HTMLSelectElement): Deed => {
    if (field instanceof HTMLInputElement && field.matches("[type=checkbox], [type=radio]")) {
      const { checked } = field;
      // Of several that exclude each other, the one that is chosen now says all.
      return deed(field, (there) => {
        if (there instanceof HTMLInputElement && there.checked !== checked && (checked || there.type === "checkbox")) {
          there.click();
        }
      });
    }
    const { value } = field;
    const files = field instanceof HTMLInputElement ? field.files : null;
    return deed(field, (there) => {
      if (files !== null) {
        // Files are taken out of their field when they are heard of, so that an empty one says nothing.
        if (there === field || !(there instanceof HTMLInputElement)) return;
        there.files = files;
      } else {
        if (!(isField(there) || there instanceof HTMLSelectElement) || there.value === value) return;
        there.value = value;
      }
      for (const type of ["input", "change"]) there.dispatchEvent(new Event(type, { bubbles: true }));
    });
  };

  /** Opens once more what is open in front of the page, so that the scripts hear of it. */
  const reopen = (part: HTMLElement) => {
    if (part.matches(":popover-open")) part.hidePopover();
    part.showPopover();
  };

  /** What is open, filled in or has the focus, which is all that a page can lose when it is taken over. */
  const noted = (): ReadonlyArray<Deed> => {
    const inFront = document.querySelectorAll<HTMLElement>("#app :popover-open");
    const unfolded = document.querySelectorAll<HTMLElement>("#app details[open]");
    const fields = document.querySelectorAll<Field | HTMLSelectElement>("#app :is(input, select, textarea)");
    const focused = document.activeElement?.closest<HTMLElement>("#app *") ?? null;
    return [
      ...[...inFront].map((part) => deed(part, reopen)),
      ...[...unfolded].map((part) => deed(part, (there) => there.setAttribute("open", ""))),
      ...[...fields].filter(isChanged).map(refill),
      ...(focused === null
        ? []
        : [deed(focused, (there) => document.activeElement === document.body && there.focus())]),
    ];
  };

  /** What stands now where something was done, unless it is still to come. */
  const thereFor = ({ place, to }: Deed): HTMLElement | null => {
    const there = to.isConnected ? to : document.querySelector<HTMLElement>(place);
    return there !== null && nameOf(there) === nameOf(to) ? there : null;
  };
  /**
   * Does everything again, one after the other: the page is drawn in between, as what is filled in or pressed counts from
   * how that was last. A part that is drawn anew may take its time, as when it asks for something with a secret, which no
   * page brings along. On another page nothing of it is meant any more.
   */
  const redo = (pathname: string): void => {
    const next = [...done, ...held].find((one) => thereFor(one) !== null);
    const there = next === undefined ? null : thereFor(next);
    if (done.length + held.length === 0 || window.location.pathname !== pathname) {
      document.querySelector(`#${noticeMark}`)?.remove();
    } else if (next === undefined || there === null) {
      const watching = new MutationObserver(() => {
        watching.disconnect();
        redo(pathname);
      });
      watching.observe(document.body, { childList: true, subtree: true });
    } else {
      done = done.filter((one) => one !== next);
      hold(held.filter((one) => one !== next));
      next.redo(there);
      window.queueMicrotask(() => redo(pathname));
    }
  };

  /** The browser can search by itself. A form that names no method is not made for that, though it would try. */
  const isLeftAlone = (form: HTMLFormElement | null) => form?.getAttribute("method") === "get";

  const listening = new AbortController();
  const early = { capture: true, signal: listening.signal };
  window.addEventListener(
    "click",
    (event) => {
      const control = event.target instanceof Element ? event.target.closest<HTMLElement>("a[href], button") : null;
      // What opens in front of the page is opened by the browser itself.
      if (control === null || control.matches("[popovertarget]")) return;
      if (control instanceof HTMLAnchorElement) {
        // Whoever leaves is asked about what is filled in, and what was pressed before is done first.
        const isLeaving =
          !control.matches("[href^='#'], [target], [download]") && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (!isLeaving || (!isBegun && held.length === 0)) return;
      }
      const isSearch = control instanceof HTMLButtonElement && control.type === "submit" && isLeftAlone(control.form);
      if (!isSearch) keep(event, control);
    },
    early,
  );
  window.addEventListener(
    "submit",
    (event) => {
      if (event.target instanceof HTMLFormElement && !isLeftAlone(event.target)) keep(event, event.target);
    },
    early,
  );
  window.addEventListener(
    "input",
    ({ isTrusted, target }) => {
      // The scripts repeat what was filled in when they take a field over, and then nobody has typed.
      if (!isTrusted) return;
      isBegun ||= target instanceof Element && target.closest("form:not([method=get])") !== null;
      hold(standing());
      // What is typed while the page is taken over is newer than what was noted.
      done = done.filter(({ to }) => to !== target);
    },
    early,
  );
  // The browser would leave the page for a file that is dropped on it.
  window.addEventListener(
    "dragover",
    (event) => {
      if (event.dataTransfer?.types.includes("Files") !== true) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
    },
    early,
  );
  const giveUp = () => {
    listening.abort();
    hold([]);
    tell("stuck");
  };
  window.addEventListener("error", ({ target }) => target instanceof HTMLScriptElement && giveUp(), early);
  document.addEventListener(stuck, giveUp, early);
  document.addEventListener(taking, () => (done = noted()), early);
  document.addEventListener(
    ready,
    () => {
      listening.abort();
      redo(window.location.pathname);
    },
    early,
  );
})();
