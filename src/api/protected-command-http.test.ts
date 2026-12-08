import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo, Server } from "node:net";
import { test } from "node:test";
import {
  directoryFixture,
  businessA as a,
  businessB as b,
} from "../business/directory-fixture.js";
import { auditDirectory } from "../business/directory-audit.js";
import {
  CommandFailure,
  objectInput,
  ProtectedCommands,
  type ProtectedCommand,
} from "../platform/protected-commands.js";
import { createApplication } from "./application.js";

test("operator command transport verifies session, caller, tenant, input fields and version before writing once", async (t) => {
  const pool = await directoryFixture(t, async (db) => {
    await db.exec(`
      CREATE TABLE op.businesses(id text PRIMARY KEY, timezone text, status text);
      INSERT INTO op.businesses VALUES ('2A','Asia/Kolkata','active'),('2B','Asia/Kolkata','active');
      CREATE TABLE op.business_owners(business_id text,user_id text,revoked_at timestamptz);
      INSERT INTO op.business_owners VALUES ('2A','1A',NULL);
      CREATE TABLE op.fixture_commands(business_id text,id text,label text,version int,PRIMARY KEY(business_id,id));
      INSERT INTO op.fixture_commands VALUES ('2A','3A','original',1),('2B','3B','foreign',1);
      GRANT SELECT, UPDATE ON op.fixture_commands TO fixture_directory;
    `);
    for (const table of ["businesses", "business_owners", "fixture_commands"]) {
      const column = table === "businesses" ? "id" : "business_id";
      await db.exec(`
        GRANT SELECT ON op.${table} TO fixture_directory;
        ALTER TABLE op.${table} ENABLE ROW LEVEL SECURITY;
        ALTER TABLE op.${table} FORCE ROW LEVEL SECURITY;
        CREATE POLICY fixture_business ON op.${table} TO fixture_directory
         USING (${column} = nullif(current_setting('dailio.business_id',true),''))
         WITH CHECK (${column} = nullif(current_setting('dailio.business_id',true),''));
      `);
    }
  });
  const descriptor: ProtectedCommand = {
    id: "record.rename@1",
    permission: "record.rename",
    resourceKind: "record",
    requiresRecord: true,
    allowedCallers: ["operator"],
    parse(raw) {
      const input = objectInput(raw);
      if (
        Object.keys(input).length !== 1 ||
        typeof input.label !== "string" ||
        !input.label.trim()
      )
        throw new CommandFailure(422, "VALIDATION_FAILED");
      return { label: input.label.trim() };
    },
    async loadRecord(sql, businessId, resourceId) {
      const row = (
        await sql.query<{ business_id: string; id: string; version: number }>(
          "SELECT business_id,id,version FROM op.fixture_commands WHERE business_id=$1 AND id=$2 FOR UPDATE",
          [businessId, resourceId],
        )
      ).rows[0];
      return (
        row && {
          businessId: row.business_id,
          resourceId: row.id,
          version: row.version,
        }
      );
    },
    async execute(tx, request) {
      const changed = await tx.query<{ id: string; version: number }>(
        "UPDATE op.fixture_commands SET label=$3,version=version+1 WHERE business_id=$1 AND id=$2 AND version=$4 RETURNING id,version",
        [
          tx.businessId,
          request.resourceId,
          request.input.label,
          request.expectedVersion,
        ],
      );
      const row = changed.rows[0];
      if (!row) throw new CommandFailure(412, "VERSION_CONFLICT");
      await auditDirectory(tx, "person_created", row.id);
      return row;
    },
  };
  const commands = new ProtectedCommands(pool, [descriptor]);
  const token = randomBytes(32).toString("base64url");
  const app = await createApplication(undefined, {
    commands,
    sessions: {
      async authenticate(value) {
        return value === token ? { userId: "1A", sessionId: "4A" } : undefined;
      },
    },
  });
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const { port } = (app.getHttpServer() as Server).address() as AddressInfo;
  const request = (
    business: string,
    body: object,
    key = "fixture-command-key-001",
    authorized = true,
  ) =>
    fetch(
      `http://127.0.0.1:${port}/v1/businesses/${business}/commands/record.rename@1`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": key,
          ...(authorized ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      },
    );
  const input = {
    resourceId: "3A",
    expectedVersion: 1,
    input: { label: "updated" },
  };
  equal((await request(a, input, "fixture-no-session-key", false)).status, 401);
  equal((await request(a, { ...input, caller: "workflow" })).status, 400);
  equal(
    (await request(a, { ...input, input: { label: "updated", owner: "1A" } }))
      .status,
    422,
  );
  equal((await request(a, { ...input, resourceId: "3B" })).status, 403);
  equal((await request(b, { ...input, resourceId: "3B" })).status, 403);
  await t.test(
    "workflow and import callers must be explicitly allowed",
    async () => {
      for (const caller of ["workflow", "import"] as const) {
        await assertDenied(
          commands.dispatch(
            { active: true, userId: "1A", caller },
            a,
            descriptor.id,
            "fixture-other-caller",
            input,
          ),
        );
      }
    },
  );

  const response = await request(a, input);
  equal(response.status, 200);
  equal(response.headers.get("cache-control"), "no-store");
  deepStrictEqual(await response.json(), { id: "3A", version: 2 });
  deepStrictEqual(await (await request(a, input)).json(), {
    id: "3A",
    version: 2,
  });
  const conflict = await request(a, { ...input, input: { label: "changed" } });
  equal(conflict.status, 409);
  const conflictBody = (await conflict.json()) as {
    code: string;
    correlationId: string;
  };
  equal(conflictBody.code, "IDEMPOTENCY_CONFLICT");
  ok(conflictBody.correlationId);
  const stale = await request(a, input, "fixture-stale-version");
  equal(stale.status, 412);

  await pool.query("RESET ROLE");
  deepStrictEqual(
    (
      await pool.query(
        "SELECT label,version FROM op.fixture_commands ORDER BY id",
      )
    ).rows,
    [
      { label: "updated", version: 2 },
      { label: "foreign", version: 1 },
    ],
  );
  equal(
    (await pool.query("SELECT id FROM op.directory_event_outbox")).rowCount,
    1,
  );
});

async function assertDenied(promise: Promise<unknown>) {
  try {
    await promise;
    assertUnreachable();
  } catch (error) {
    ok(error instanceof CommandFailure);
    equal(error.status, 403);
  }
}
function assertUnreachable(): never {
  throw new Error("Unexpected authorized command");
}
