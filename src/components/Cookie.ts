/** What the browser tells the server with every page that it asks for, so that the page is right from the beginning. */
import { Effect } from "effect";

export const tell = (name: "whm_mode" | "whm_time_zone", value: string) =>
  Effect.sync(() => {
    document.cookie = `${name}=${value}; Path=/; SameSite=Lax; Max-Age=31536000`;
  });
