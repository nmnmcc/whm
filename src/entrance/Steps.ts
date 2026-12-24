/** What comes next in a sign-in that is under way, and what a page about it is called meanwhile. */
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import { BegunSignIn } from "#domain/Credentials";

import { AddressStep, CodeStep } from "./CodeStep.ts";
import { NewPassword } from "./NewPassword.ts";
import { SecondStep } from "./SecondStep.ts";

/** A code that was sent for something else does not count here. */
const isOther = (begun: BegunSignIn, isForPassword: boolean): boolean =>
  begun._tag === "Nothing" || (begun._tag === "Code" && begun.isForPassword !== isForPassword);

/** What a page is called that shows it. */
export const titleOf = (
  { messages }: Pick<Wording, "messages">,
  begun: BegunSignIn,
  isForPassword: boolean,
): string => {
  const { choose, second, signIn } = messages.entrance;
  const asking = isForPassword ? signIn.reset : signIn.mailCode;
  return isOther(begun, isForPassword)
    ? asking
    : BegunSignIn.match(begun, {
        Nothing: () => asking,
        Code: () => signIn.mailCode,
        SecondStep: () => second.title,
        NewPassword: () => choose.title,
      });
};

interface Way<M> {
  /** Whether they want to choose a new password, and not only to sign in. */
  readonly isForPassword: boolean;
  /** Where the way back leads if it stands in front of a page. */
  readonly back: string | null;
  /** Where somebody finds help who has lost what they show besides. */
  readonly lost: string;
  /** They are known from now on, which only a page learns that is loaded anew. */
  readonly entered: M;
}

/** Customers go on with a code from a mail, whether they sign in with it or choose a new password. */
export const Steps = <M>(h: Html.H<M>, begun: BegunSignIn, { back, entered, isForPassword, lost }: Way<M>) => {
  const asking = () => AddressStep(h, { props: { isForPassword, back } });
  return isOther(begun, isForPassword)
    ? asking()
    : BegunSignIn.match(begun, {
        Nothing: asking,
        Code: (sent) => CodeStep(h, { props: { sent, back }, onEmit: { Entered: () => entered } }),
        SecondStep: (asked) =>
          SecondStep(h, { props: { realm: "customer", asked, back, lost }, onEmit: { Entered: () => entered } }),
        NewPassword: (choice) =>
          NewPassword(h, {
            props: { choice, token: null, back },
            onEmit: { Chosen: ({ result }) => (result.answer._tag === "Entered" ? entered : undefined) },
          }),
      });
};
