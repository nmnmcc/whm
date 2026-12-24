# @nmnmcc/wsctl-client

Calls [wsctl](https://nmnmcc.github.io/wsctl/), which is open-source billing and automation for web hosting providers, from
programs in TypeScript and JavaScript. Every call of the API is there with its types, made with
[Effect](https://effect.website) from the same contract as wsctl itself.

```bash
npm install @nmnmcc/wsctl-client effect
```

```ts
import { Client } from "@nmnmcc/wsctl-client";
import { Config, Console, Effect } from "effect";

const program = Effect.gen(function* () {
  const wsctl = yield* Client.make({ url: yield* Config.URL("WSCTL_URL"), key: yield* Config.Redacted("WSCTL_KEY") });
  const { name } = yield* wsctl.staffSelf.get();
  yield* Console.log(`This key belongs to ${name}.`);
});

await Effect.runPromise(program);
```

An administrator makes the key under **Personal API keys**. [The guide](https://nmnmcc.github.io/wsctl/docs/api/#typescript) says
how to go on, and [the reference](https://nmnmcc.github.io/wsctl/docs/api/reference/) lists the calls. `wsctl.staffBilling.invoices` is
the one that stands there as **Invoices** under **Billing**.

## What it does by itself

- It gives each call that makes something a key of its own, so that wsctl does it once however often it is sent.
- It sends again what got no answer, and waits where a limit says so, up to a minute.
- It solves the puzzle with which wsctl keeps off floods of requests that come without a key.

## Values

What is sent and answered are the types of wsctl. The modules that make them, check them and calculate with them are below
`@nmnmcc/wsctl-client/domain/`, such as `Amount`, `CalendarDate` and `Errors`.

## Versions

Each version of wsctl has one of this package with the same number. Take the one of your installation, which
`/api/openapi.json` names there.

## License

[AGPL-3.0-only](https://github.com/nmnmcc/wsctl/blob/main/LICENSE), as wsctl. If that does not suit your program, call the
API over HTTP. `/api/openapi.json` has all that is needed for that, and is free of any conditions
([CC0](https://creativecommons.org/publicdomain/zero/1.0/)): a client made from it may have any license.
