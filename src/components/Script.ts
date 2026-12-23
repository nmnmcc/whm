/**
 * Loads a script of another maker into the page. `import()` reads a script as
 * a module, and theirs are none.
 */
import { Effect } from "effect";

/** Says whether the script has come. What is given to it, it finds in `document.currentScript.dataset`. */
export const loadScript = (source: string, given: Readonly<Record<string, string>> = {}): Effect.Effect<boolean> =>
  Effect.callback<boolean>((resume) => {
    const script = document.createElement("script");
    script.src = source;
    Object.assign(script.dataset, given);
    script.addEventListener("load", () => resume(Effect.succeed(true)));
    script.addEventListener("error", () => resume(Effect.succeed(false)));
    document.head.append(script);
  });
