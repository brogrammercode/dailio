import { equal, throws } from "node:assert/strict";
import { test } from "node:test";
import {
  BusinessAccess,
  BusinessAccessDenied,
  type BusinessAuthority,
  type BusinessCommandAccess,
} from "./business-access.js";

const permission = "attendance.punch.write";
const command: BusinessCommandAccess = {
  permission,
  allowedCallers: ["operator"],
};
const authority: BusinessAuthority = {
  actorId: "1A",
  businessId: "2A",
  caller: "operator",
  active: true,
  effectivePermissions: new Set([permission]),
};

test("authorizes only the requested Business and declared caller", () => {
  const access = BusinessAccess.authorize(authority, "2A", command);
  equal(access.businessId, "2A");
  equal(access.actorId, "1A");

  throws(
    () => BusinessAccess.authorize(authority, "2B", command),
    BusinessAccessDenied,
  );
  throws(
    () =>
      BusinessAccess.authorize(
        { ...authority, caller: "import" },
        "2A",
        command,
      ),
    BusinessAccessDenied,
  );
  throws(
    () =>
      BusinessAccess.authorize(
        { ...authority, caller: "workflow" },
        "2A",
        command,
      ),
    BusinessAccessDenied,
  );
});

test("defaults to denial for inactive authority, invalid IDs, and missing exact grants", () => {
  throws(
    () =>
      BusinessAccess.authorize({ ...authority, active: false }, "2A", command),
    BusinessAccessDenied,
  );
  throws(
    () =>
      BusinessAccess.authorize(
        { ...authority, actorId: "legacy-id" },
        "2A",
        command,
      ),
    BusinessAccessDenied,
  );
  throws(
    () => BusinessAccess.authorize(authority, 2, command),
    BusinessAccessDenied,
  );
  throws(
    () =>
      BusinessAccess.authorize(
        { ...authority, effectivePermissions: new Set() },
        "2A",
        command,
      ),
    BusinessAccessDenied,
  );
  throws(
    () =>
      BusinessAccess.authorize(
        { ...authority, effectivePermissions: new Set(["ALL"]) },
        "2A",
        command,
      ),
    BusinessAccessDenied,
  );
});
