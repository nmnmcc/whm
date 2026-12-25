/** The two fields in which staff say who else reads what they have written or kept: who at all, and with which role. */
import { Option } from "effect";

import type * as Form from "#components/Form";
import type { Reader, RoleName } from "#domain/Reader";

/** What the second field holds is there only as long as the first one asks for a role. */
export const readerCells = <Whole>(
  { path, set, value }: Form.Cell<typeof Reader.Encoded, Whole>,
  roles: ReadonlyArray<RoleName>,
): {
  readonly kind: Form.Cell<Reader["_tag"], Whole>;
  readonly role: Option.Option<Form.Cell<string, Whole>>;
} => ({
  kind: {
    path: `${path}._tag`,
    value: value._tag,
    set: (_tag) => set(_tag === "Role" ? { _tag, roleId: roles[0]?.id ?? "" } : { _tag }),
  },
  role:
    value._tag === "Role"
      ? Option.some({
          path: `${path}.roleId`,
          value: value.roleId,
          set: (roleId) => set({ _tag: "Role", roleId }),
        })
      : Option.none(),
});
