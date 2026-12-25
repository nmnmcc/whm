/**
 * The icons. Each is drawn on a square of 24: lines of two units, and shapes
 * that are filled. They stand in the page itself, so that none has to be
 * asked for, and take the colour of the text around them.
 */
import { Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

interface Drawing {
  readonly line?: string;
  readonly shape?: string;
}

const drawings = {
  add: { line: "M12 4V20M4 12H20" },
  announce: { line: "M4 9H9L18 4V20L9 15H4ZM7 15V21" },
  arrow: { line: "M4 12H20M13 5L20 12L13 19" },
  bell: { line: "M6 17V10A6 6 0 0 1 18 10V17M3 17H21M10 21H14" },
  board: { line: "M4 4H20V20H4ZM4 9H20M10 9V20" },
  book: { line: "M12 6C9 4 6 4 3 5V19C6 18 9 18 12 20C15 18 18 18 21 19V5C18 4 15 4 12 6ZM12 6V20" },
  bug: {
    line: "M6.5 13A5.5 5.5 0 1 1 17.5 13A5.5 5.5 0 1 1 6.5 13ZM12 7.5V18.5M4 9L7.5 11M20 9L16.5 11M3 14H6.5M17.5 14H21M5 20L8 17M19 20L16 17M9 4L10.5 7M15 4L13.5 7",
  },
  calendar: { line: "M4 5H20V20H4ZM4 10H20M8 2V6M16 2V6", shape: "M14 14H17V17H14Z" },
  cart: { line: "M3 4H6L8 15H18L20.5 7H7", shape: "M8 18H11V21H8ZM15 18H18V21H15Z" },
  certificate: { line: "M6 11H18V20H6ZM8 11V8A4 4 0 0 1 16 8V11", shape: "M11 14H13V17H11Z" },
  check: { line: "M4 12L10 18L20 6" },
  clip: { line: "M8 12V7A4 4 0 0 1 16 7V16A2.5 2.5 0 0 1 11 16V8M8 12V16A5.5 5.5 0 0 0 19 16V9" },
  close: { line: "M5 5L19 19M19 5L5 19" },
  cloud: { line: "M4 4H20V16H4ZM8 20H16M12 16V20" },
  copy: { line: "M8 8H20V20H8ZM16 8V4H4V16H8" },
  coupon: { line: "M4 4H12L20.5 12.5L12.5 20.5L4 12Z", shape: "M7 7H10V10H7Z" },
  currency: { line: "M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12ZM15 9A4 4 0 1 0 15 15M7 12H12" },
  customer: { line: "M8 8A4 4 0 1 1 16 8A4 4 0 1 1 8 8ZM4 21V20A5 5 0 0 1 9 15H15A5 5 0 0 1 20 20V21" },
  database: { line: "M5 6C5 3 19 3 19 6C19 9 5 9 5 6ZM5 6V18C5 21 19 21 19 18V6M5 12C5 15 19 15 19 12" },
  delete: { line: "M4 7H20M9 7V4H15V7M6 7V20H18V7M10 11V16M14 11V16" },
  domain: { line: "M4 12A8 8 0 1 1 20 12A8 8 0 1 1 4 12ZM4 12H20M8.5 12A3.5 8 0 1 1 15.5 12A3.5 8 0 1 1 8.5 12Z" },
  down: { line: "M5 9L12 16L19 9" },
  download: { line: "M12 3V15M6 9L12 15L18 9M4 20H20" },
  drag: {
    shape:
      "M8 5H10.5V7.5H8ZM13.5 5H16.0V7.5H13.5ZM8 10.75H10.5V13.25H8ZM13.5 10.75H16.0V13.25H13.5ZM8 16.5H10.5V19.0H8ZM13.5 16.5H16.0V19.0H13.5Z",
  },
  edit: { line: "M4 20V15.5L15.5 4L20 8.5L8.5 20Z" },
  external: { line: "M11 5H5V19H19V13M14 4H20V10M20 4L11 13" },
  eye: { line: "M2 12C6 5 18 5 22 12C18 19 6 19 2 12Z", shape: "M10.5 10.5H13.5V13.5H10.5Z" },
  file: { line: "M5 3H14L19 8V21H5ZM14 3V8H19" },
  filter: { line: "M3 6H21M6 12H18M9 18H15" },
  flag: { line: "M5 21V4H19L15.5 9L19 14H5" },
  folder: { line: "M3 5H10L12 8H21V19H3Z" },
  gear: {
    line: "M8.5 12A3.5 3.5 0 1 1 15.5 12A3.5 3.5 0 1 1 8.5 12ZM12 2.5V6M12 18V21.5M2.5 12H6M18 12H21.5M5.3 5.3L7.8 7.8M16.2 16.2L18.7 18.7M5.3 18.7L7.8 16.2M16.2 7.8L18.7 5.3",
  },
  globe: { line: "M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12ZM3 12H21" },
  handshake: { line: "M2 8L7 5L12 7L17 5L22 8V15L17 18L12 16L7 18L2 15ZM12 7V16" },
  home: { line: "M4 11L12 4L20 11V20H14V14H10V20H4Z" },
  image: { line: "M3 4H21V20H3ZM3 17L9 11L14 16L17 13L21 17", shape: "M14.5 7H17.0V9.5H14.5Z" },
  info: { line: "M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12ZM12 11V17", shape: "M11 7H13V9H11Z" },
  invoice: { line: "M5 3H19V21H5ZM8 8H16M8 12H16", shape: "M12 15H16V17H12Z" },
  key: { line: "M3.5 15A4.5 4.5 0 1 1 12.5 15A4.5 4.5 0 1 1 3.5 15ZM11.2 11.8L20 3M16 7L19 10" },
  left: { line: "M15 5L8 12L15 19" },
  link: { line: "M10 14L14 10M9 8L12 5A4.2 4.2 0 0 1 19 12L16 15M15 16L12 19A4.2 4.2 0 0 1 5 12L8 9" },
  lock: { line: "M5 11H19V20H5ZM8 11V7A4 4 0 0 1 16 7V11" },
  logout: { line: "M14 4H5V20H14M10 12H21M17 8L21 12L17 16" },
  mail: { line: "M3 5H21V19H3ZM3 6L12 13L21 6" },
  menu: { line: "M3 6H21M3 12H21M3 18H21" },
  minus: { line: "M4 12H20" },
  more: { shape: "M11 4H14V7H11ZM11 10.5H14V13.5H11ZM11 17H14V20H11Z" },
  note: { line: "M4 4H20V15L15 20H4ZM20 15H15V20M8 9H16M8 13H12" },
  order: { line: "M4 7H20V20H4ZM8 7V4H16V7M8 13L11 16L16 11" },
  pause: { line: "M12 3A9 9 0 0 1 12 21A9 9 0 0 1 12 3ZM10 9V15M14 9V15" },
  payment: { line: "M3 5H21V19H3ZM3 10H21", shape: "M6 14H10V16H6Z" },
  percent: {
    line: "M19 5L5 19M4.5 7A2.5 2.5 0 1 1 9.5 7A2.5 2.5 0 1 1 4.5 7ZM14.5 17A2.5 2.5 0 1 1 19.5 17A2.5 2.5 0 1 1 14.5 17Z",
  },
  phone: { line: "M7 2H17V22H7ZM7 17H17" },
  plan: { line: "M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4Z", shape: "M13 13H21V21H13Z" },
  play: { line: "M7 4L20 12L7 20Z" },
  plug: { line: "M9 2V7M15 2V7M6 7H18V11A6 6 0 0 1 6 11ZM12 17V22" },
  qr: { line: "M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H17M20 14V17M14 17V20H17" },
  rack: { line: "M5 3H19V21H5ZM5 9H19M5 15H19", shape: "M8 5H10V7H8ZM8 11H10V13H8ZM8 17H10V19H8Z" },
  refund: { line: "M4 9H15A5 5 0 0 1 15 19H8M9 4L4 9L9 14" },
  renew: { line: "M18.9 9A7.5 7.5 0 1 0 19.5 13M20 3V9H14" },
  report: { line: "M4 20H20", shape: "M4 13H6V18H4ZM8 10H11V18H8ZM13 3H19V18H13Z" },
  right: { line: "M9 5L16 12L9 19" },
  schedule: { line: "M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12ZM12 6V12H17" },
  search: { line: "M3.5 10A6.5 6.5 0 1 1 16.5 10A6.5 6.5 0 1 1 3.5 10ZM15 15L21 21" },
  send: { line: "M3 4L21 12L3 20L6 12ZM6 12H21" },
  server: { line: "M4 4H20V10H4ZM4 14H20V20H4Z", shape: "M7 6H9V8H7ZM7 16H9V18H7Z" },
  settings: {
    line: "M3 7H12M18 7H21M3 17H6M12 17H21M12 7A3 3 0 1 1 18 7A3 3 0 1 1 12 7ZM6 17A3 3 0 1 1 12 17A3 3 0 1 1 6 17Z",
  },
  shield: { line: "M12 3L20 6V12C20 17 16 20 12 21.5C8 20 4 17 4 12V6Z" },
  star: { line: "M12 3L14.7 9.3L21 9.8L16.2 14.2L17.7 21L12 17.3L6.3 21L7.8 14.2L3 9.8L9.3 9.3Z" },
  storage: { line: "M4 5H20V19H4ZM4 13H20", shape: "M15 15H17V17H15Z" },
  suspend: { line: "M3 12A9 9 0 1 1 21 12A9 9 0 1 1 3 12Z", shape: "M8 8H11V16H8ZM13 8H16V16H13Z" },
  switch: { line: "M4 8H18M14 4L18 8L14 12M20 16H6M10 12L6 16L10 20" },
  team: {
    line: "M5.5 8A3.5 3.5 0 1 1 12.5 8A3.5 3.5 0 1 1 5.5 8ZM3 20V19A4 4 0 0 1 7 15H11A4 4 0 0 1 15 19V20M15 5A3.5 3.5 0 0 1 15 11.5M18 15A4 4 0 0 1 21 19V20",
  },
  ticket: { line: "M3 4H21V17H12L7 21V17H3Z", shape: "M7 9.5H9V11.5H7ZM11 9.5H13V11.5H11ZM15 9.5H17V11.5H15Z" },
  undo: { line: "M4 9H15A5 5 0 0 1 15 19H8M9 4L4 9L9 14" },
  up: { line: "M5 15L12 8L19 15" },
  upload: { line: "M12 21V9M6 14L12 8L18 14M4 4H20" },
  warning: { line: "M12 4L21.5 20H2.5ZM12 10V14", shape: "M11 16H13V18H11Z" },
  webhook: {
    line: "M9 6A3 3 0 1 1 15 6A3 3 0 1 1 9 6ZM2.5 17A3 3 0 1 1 8.5 17A3 3 0 1 1 2.5 17ZM15.5 17A3 3 0 1 1 21.5 17A3 3 0 1 1 15.5 17ZM10.5 8.6L7 14.4M13.5 8.6L17 14.4M8.5 17H15.5",
  },
} as const satisfies Readonly<Record<string, Drawing>>;

export const IconName = Schema.Literals(Struct.keys(drawings));
export type IconName = typeof IconName.Type;

/** It only repeats what the words beside it say. What has no words says so itself, in its label. */
export const Icon = <M>(h: Html.H<M>, name: IconName) => {
  const { line, shape }: Drawing = drawings[name];
  return h.svg
    .class("icon")
    .attrs({ viewBox: "0 0 24 24", "aria-hidden": "true" })
    .children(
      line !== undefined && h.path.class("icon-line").attr("d", line),
      shape !== undefined && h.path.attr("d", shape),
    );
};
