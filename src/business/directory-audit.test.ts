import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { actor, businessA, directoryFixture } from "./directory-fixture.js";
import { BusinessDirectory, directoryPermissions } from "./directory.js";
import { DirectoryConflict } from "./directory-command.js";

test("scoped state, audit and outbox commit once or roll back together", async (t) => {
  const pool = await directoryFixture(t);
  const directory = new BusinessDirectory(pool);
  const operator = actor("1A", businessA, [directoryPermissions.manage]);
  const person = await directory.createPerson(
    operator,
    businessA,
    "one-person-audit-lifetime",
    {
      name: "Fixture",
      intendedEmail: "private@example.test",
    },
  );
  deepStrictEqual(
    await directory.createPerson(
      operator,
      businessA,
      "one-person-audit-lifetime",
      {
        name: "Fixture",
        intendedEmail: "private@example.test",
      },
    ),
    person,
  );

  await pool.query("RESET ROLE");
  const recorded = await pool.query(
    `SELECT audit.event, audit.subject_id, audit.actor_id, audit.caller, outbox.schema_version
     FROM op.directory_audit AS audit JOIN op.directory_event_outbox AS outbox
       ON outbox.business_id = audit.business_id AND outbox.audit_id = audit.id`,
  );
  deepStrictEqual(recorded.rows, [
    {
      event: "person_created",
      subject_id: person.id,
      actor_id: "1A",
      caller: "operator",
      schema_version: 1,
    },
  ]);
  await pool.query(
    "ALTER TABLE op.directory_event_outbox ADD CONSTRAINT fixture_outbox_failure CHECK (event <> 'company_created')",
  );
  await pool.query("SET ROLE fixture_directory");
  await rejects(
    directory.createCompany(
      operator,
      businessA,
      "outbox-fault-injection",
      "Must roll back",
    ),
    { code: "23514" },
  );
  await rejects(pool.query("DELETE FROM op.directory_event_outbox"), {
    code: "42501",
  });

  await pool.query("RESET ROLE");
  equal((await pool.query("SELECT id FROM op.business_companies")).rowCount, 0);
  equal((await pool.query("SELECT id FROM op.directory_audit")).rowCount, 1);
  equal(
    (await pool.query("SELECT id FROM op.directory_event_outbox")).rowCount,
    1,
  );
  equal((await pool.query("SELECT id FROM op.directory_commands")).rowCount, 1);

  await pool.query(
    "ALTER TABLE op.directory_event_outbox DROP CONSTRAINT fixture_outbox_failure",
  );
  await pool.query("SET ROLE fixture_directory");
  await directory.createCompany(
    operator,
    businessA,
    "outbox-fault-injection",
    "Must roll back",
  );
  await pool.query("RESET ROLE");
  equal((await pool.query("SELECT id FROM op.business_companies")).rowCount, 1);
  equal((await pool.query("SELECT id FROM op.directory_audit")).rowCount, 2);
  equal(
    (await pool.query("SELECT id FROM op.directory_event_outbox")).rowCount,
    2,
  );
});

test("response expiry preserves the durable effect and conflicting retry checks", async (t) => {
  const pool = await directoryFixture(t);
  const directory = new BusinessDirectory(pool);
  const operator = actor("1A", businessA, [directoryPermissions.manage]);
  const key = "durable-effect-keep-key";
  const first = await directory.createCompany(
    operator,
    businessA,
    key,
    "First effect",
  );
  deepStrictEqual(
    await directory.createCompany(operator, businessA, key, "First effect"),
    first,
  );
  await rejects(pool.query("DELETE FROM op.directory_command_responses"), {
    code: "42501",
  });

  await pool.query("RESET ROLE");
  const saved = await pool.query<{ id: string }>(
    "SELECT id FROM op.directory_commands",
  );
  const effectId = saved.rows[0]?.id;
  equal(typeof effectId, "string");
  await pool.query("DELETE FROM op.directory_command_responses");
  await pool.query("SET ROLE fixture_directory");

  await rejects(
    directory.createCompany(operator, businessA, key, "First effect"),
    {
      name: "Error",
      message: "Directory command was already processed",
      effectId,
    },
  );
  await rejects(
    directory.createCompany(operator, businessA, key, "Different effect"),
    DirectoryConflict,
  );
  await pool.query("RESET ROLE");
  deepStrictEqual(
    (await pool.query("SELECT id FROM op.business_companies")).rows,
    [{ id: first.id }],
  );
  equal(
    (await pool.query("SELECT id FROM op.directory_event_outbox")).rowCount,
    1,
  );
  equal((await pool.query("SELECT id FROM op.directory_commands")).rowCount, 1);
});
