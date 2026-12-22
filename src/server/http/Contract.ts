/**
 * The contract of the API for programs and those who write them, in OpenAPI:
 * with the words of the comments, the names that the source gives its schemas,
 * and an example of what each call takes and answers.
 */
import {
  Array,
  type Context,
  Effect,
  Function,
  JsonSchema,
  Option,
  Path,
  Predicate,
  Record,
  Schema,
  SchemaAST,
  type SchemaRepresentation,
  String,
  Struct,
} from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApi, type HttpApiEndpoint, OpenApi } from "effect/http-api";

import { Confirmed, CustomerInPerson, needOfCustomer, needOfStaff, StaffInPerson } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { openapiPath } from "#domain/api/StaffSide";
import { Event } from "#domain/Hooks";

import packageJson from "../../../package.json" with { type: "json" };
import { exampleOf } from "./Examples.ts";
import { modulesIn, remarks } from "./Remarks.ts";

const named = (needs: string): string => `\`${needs}\``;

/** Who may make a call at all, unless everybody may. */
const callersOf = (method: string, annotations: Context.Context<never>): Option.Option<string> =>
  Option.orElse(
    Option.map(needOfStaff(method, annotations), (needs) =>
      needs === "any"
        ? "Every administrator may call it."
        : needs === "self"
          ? "Every administrator may call it, even one who still has to set up two-step sign-in."
          : needs.length === 1
            ? `Needs the permission ${Array.join(Array.map(needs, named), "")}.`
            : `Needs one of the permissions ${Array.join(Array.map(needs, named), ", ")}.`,
    ),
    () =>
      Option.map(needOfCustomer(method, annotations), (needs) =>
        needs === "any"
          ? "Everyone who is signed in to the account may call it."
          : needs === "self"
            ? "Everyone who is signed in may call it, whether or not they have chosen an account."
            : needs === "owner"
              ? "Only the owner of the account may call it."
              : `Needs the permission ${named(needs)}.`,
      ),
  );

/** What a call asks for besides a permission. */
const conditions = [
  [StaffInPerson, "A program cannot, as it takes a person who is signed in."],
  [CustomerInPerson, "An administrator who acts for the customer cannot."],
  [Confirmed, "Somebody who is signed in first confirms that it is them."],
] as const;

/** Who may make a call, in Markdown. */
export const accessOf = ({ method, middlewares }: HttpApiEndpoint.Top, annotations: Context.Context<never>) => {
  const keys = Array.map(Array.fromIterable(middlewares), Struct.get("key"));
  const callers = callersOf(method, annotations);
  const besides = Array.filter(conditions, ([{ key }]) => Array.contains(keys, key));
  return {
    isOpen: Option.isNone(callers),
    words: Array.join(
      [Option.getOrElse(callers, () => "Visitors may call it."), ...Array.map(besides, ([, sentence]) => sentence)],
      " ",
    ),
  };
};

/** The first sentence without its full stop, which is enough in a list. */
export const summaryOf = (words: string): string => String.replace(/^(.*?)[.?!](?:\s.*)?$/su, "$1")(words);

/** What is sent for a value, before the parts of it are looked at. */
const sentFor = (ast: SchemaAST.AST): SchemaAST.AST =>
  ast.encoding === undefined ? ast : sentFor(Array.lastNonEmpty(ast.encoding).to);

/**
 * What the source calls its schemas, by what they look like in JSON. Several
 * texts look alike there, such as an e-mail address and the name of a host if
 * nothing is said of their form. Those are texts to a program and no more.
 */
const names = Effect.gen(function* () {
  const path = yield* Path.Path;
  const found = yield* Effect.forEach(yield* modulesIn("./"), ({ file, module }) =>
    Effect.gen(function* () {
      const { href } = yield* path.toFileUrl(file);
      const exported = yield* Effect.promise((): Promise<Readonly<Record<string, unknown>>> => import(href));
      return Array.flatMap(Record.toEntries(exported), ([name, value]) =>
        Schema.isSchema(value) ? [{ ast: sentFor(Schema.toCodecJson(value).ast), module, name }] : [],
      );
    }),
  );
  const all = Array.flatten(found);
  const first = Array.filter(all, (one) => {
    const same = Array.filter(all, ({ ast }) => ast === one.ast);
    return one === same[0] && (SchemaAST.isObjects(one.ast) || same.length === 1);
  });
  const alike = Array.groupBy(first, ({ name }) => name);
  return Array.map(first, ({ ast, module, name }) => ({
    ast,
    place: `${module}.${name}`,
    /** The module tells it from another of the same name. */
    label: alike[name]?.length === 1 ? name : `${module}${name}`,
  }));
});

const labelled =
  (labels: ReadonlyMap<SchemaAST.AST, string>): SchemaRepresentation.ReferencePolicy =>
  ({ ast, identifier }) =>
    labels.get(ast) ?? (identifier === undefined ? undefined : String.replace(/Encoded$/u, "")(identifier));

/** Something with what is said of it, if anything is. */
const saying = <A extends object>(value: A, words: string | undefined): A | (A & { readonly description: string }) =>
  words === undefined || words === "" ? value : { ...value, description: words };

/** A schema with what is said of its fields. */
const explained = (schema: Readonly<Record<string, unknown>>, words: Readonly<Record<string, string>>) => {
  const { properties } = schema;
  return Predicate.isObject(properties)
    ? {
        ...schema,
        properties: Record.map(properties, (field, name) =>
          Predicate.isObject(field) ? saying(field, words[name]) : field,
        ),
      }
    : schema;
};

const methods = ["get", "post", "put", "patch", "delete"] as const;

/** The header that makes a call safe to send again. */
const repeatable: OpenApi.OpenAPISpecParameter = {
  name: "Idempotency-Key",
  in: "header",
  required: false,
  schema: { type: "string", minLength: 1, maxLength: 255 },
  description:
    "Something of your own, new for each thing that you want done. The same call with the same key is done once, and answered alike each time.",
};

/** The status of `Reused`, which a call has that looks at the key. */
const reused = "422";

/** Leaves out answers that a call never gives: about a body that it does not take, or a key that it does not look at. */
const possible = (method: string, { requestBody, responses }: OpenApi.OpenAPISpecOperation) =>
  Record.filter(
    responses,
    (_, status) =>
      (requestBody !== undefined || !Array.contains(["413", "415"], status)) &&
      (method === "post" || status !== reused),
  );

const json = "application/json";

/** A body with an example of it beside its schema. */
const shown = <A extends { readonly content?: OpenApi.OpenApiSpecContent }>(
  body: A,
  schemas: Iterable<Schema.Constraint>,
): A => {
  const media = body.content?.[json];
  const example = Option.flatMap(Array.head(Array.fromIterable(schemas)), exampleOf);
  return media === undefined || Option.isNone(example)
    ? body
    : { ...body, content: { ...body.content, [json]: { ...media, example: example.value } } };
};

/** What wsctl itself calls: the programs that hooks lead to. */
const event = () => {
  const { definitions, dialect, schema } = Schema.toJsonSchemaDocument(Schema.toCodecJson(Event), {
    referencePolicy: () => undefined,
  });
  const {
    schemas: [content],
  } = JsonSchema.toMultiDocumentOpenApi3_1({ dialect, definitions, schemas: [schema] });
  return {
    summary: "Something happened that a hook waits for",
    description:
      "Signed as Standard Webhooks says: webhook-signature has one or more signatures, each v1 and a comma before the HMAC-SHA256 of webhook-id, webhook-timestamp and the body with dots between them, in Base64. The key is the secret of the hook without whsec_, read as Base64. Any status from 200 to 299 says that it has arrived. With 410 wsctl does not try again, and with any other it does.",
    requestBody: { required: true, content: { [json]: { schema: content } } },
    responses: { "2XX": { description: "It has arrived." } },
  };
};

const titled = Api.annotateMerge(
  OpenApi.annotations({
    title: packageJson.productName,
    version: packageJson.version,
    description: "Billing, provisioning and support.",
    // The description alone, so that a program may be made from it under any license. What it is made from stays as it is.
    license: { name: "CC0 1.0 Universal", identifier: "CC0-1.0" },
  }),
);

/** The description as a program gets it. */
export const contract = Effect.gen(function* () {
  const said = yield* remarks;
  const known = yield* names;
  const labels = new Map(Array.map(known, ({ ast, label }) => [ast, label] as const));
  const places = Record.fromEntries(Array.map(known, ({ label, place }) => [label, place]));
  const { components, paths, tags, ...rest } = OpenApi.fromApi(titled, { referencePolicy: labelled(labels) });

  const operations = new Map(
    Array.flatMap(Record.toEntries(paths), ([path, item]) =>
      Array.flatMap(methods, (method) => {
        const operation = item[method];
        return operation === undefined ? [] : [[operation.operationId, { path, method, operation }] as const];
      }),
    ),
  );
  const described = Array.empty<{ readonly path: string; readonly method: string; readonly operation: object }>();
  HttpApi.reflect(Api, {
    onGroup: Function.constVoid,
    onEndpoint: ({ endpoint, group, mergedAnnotations, successes }) => {
      const found = operations.get(`${group.identifier}.${endpoint.identifier}`);
      if (found === undefined) return;
      const { method, operation, path } = found;
      const { parameters, requestBody } = operation;
      const responses = possible(method, operation);
      const words = said.ofCall(group.identifier, { name: endpoint.identifier, method, path: endpoint.path });
      const bodies = endpoint.payload.get(json)?.schemas ?? [];
      described.push({
        path,
        method,
        operation: {
          ...operation,
          summary: summaryOf(words),
          description: `${words} ${accessOf(endpoint, mergedAnnotations).words}`,
          parameters: Record.has(responses, reused) ? [...parameters, repeatable] : parameters,
          ...(requestBody === undefined ? {} : { requestBody: shown(requestBody, bodies) }),
          responses: Record.map(responses, (response, status) => shown(response, successes.get(Number(status)) ?? [])),
        },
      });
    },
  });

  return {
    ...rest,
    tags: Array.map(tags, (tag) => saying(tag, said.groups[tag.name])),
    paths: Record.map(
      Array.groupBy(described, ({ path }) => path),
      (several) => Record.fromEntries(Array.map(several, ({ method, operation }) => [method, operation])),
    ),
    components: {
      ...components,
      schemas: Record.map(components.schemas, (schema, label) => {
        const place = places[label] ?? `Errors.${label}`;
        return saying(explained(schema, said.fields[place] ?? {}), said.schemas[place]);
      }),
    },
    webhooks: { event: { post: event() } },
  };
});

/** Answers programs that ask what they can call. It is made when the first one asks, and stays as it is. */
export const layer = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const services = yield* Effect.context<Effect.Services<typeof contract>>();
    const text = yield* contract.pipe(
      Effect.flatMap(Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))),
      Effect.orDie,
      Effect.provideContext(services),
      Effect.uninterruptible,
      Effect.cached,
    );
    yield* router.add(
      "GET",
      openapiPath,
      Effect.map(text, (described) => HttpServerResponse.text(described, { contentType: json })),
    );
  }),
);
