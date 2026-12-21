/** What the browser tells the server with every page that it asks for, so that the page is right from the beginning. */
import { Effect } from "effect";

export const tell = (name: "wsctl_mode" | "wsctl_time_zone", value: string) =>
  Effect.sync(() => {
    document.cookie = `${name}=${value}; Path=/; SameSite=Lax; Secure; Max-Age=31536000`;
  });
