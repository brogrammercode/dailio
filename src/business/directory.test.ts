import { deepStrictEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { BusinessAccessDenied } from "../platform/business-access.js";
import { DirectoryConflict, DirectoryRejected } from "./directory-command.js";
import { BusinessDirectory, directoryPermissions as p } from "./directory.js";
import {
  actor,
  businessA as a,
  businessB as b,
  directoryFixture,
} from "./directory-fixture.js";

test("canonical Business directory maintains independent capacities and explicit company grants", async (t) => {
  const pool = await directoryFixture(t);
  const directory = new BusinessDirectory(pool);
  const operator = actor("1A", a, [p.manage, p.manageContacts]);
  const operatorB = actor("1A", b, [p.manage, p.manageContacts]);
  const verifiedContact = actor(
    "1B",
    a,
    [p.associateSelf, p.acceptContact, p.delegateContacts, p.represent],
    "customer-qr",
  );
  const verifiedDelegate = actor(
    "1C",
    a,
    [p.associateSelf, p.acceptContact, p.represent],
    "customer-qr",
  );
  const outsider = actor(
    "1D",
    a,
    [p.associateSelf, p.acceptContact, p.represent],
    "customer-qr",
  );
  const contactEmail = "contact@example.test";
  const delegateEmail = "delegate@example.test";

  const company = await directory.createCompany(
    operator,
    a,
    "directory-company-a",
    "Example Company",
  );
  const other = await directory.createCompany(
    operatorB,
    b,
    "directory-company-a",
    "Same name, other Business",
  );
  await rejects(
    directory.createCompany(operator, b, "deny-directory-company", "Foreign"),
    BusinessAccessDenied,
  );
  deepStrictEqual(
    await directory.createCompany(
      operator,
      a,
      "directory-company-a",
      "Example Company",
    ),
    company,
  );
  await rejects(
    directory.createCompany(operator, a, "directory-company-a", "Changed"),
    DirectoryConflict,
  );

  const contact = await directory.createPerson(
    operator,
    a,
    "directory-person-a",
    { name: "Contact", intendedEmail: contactEmail },
  );
  const delegate = await directory.createPerson(
    operator,
    a,
    "directory-person-b",
    { name: "Delegate", intendedEmail: delegateEmail },
  );
  const foreign = await directory.createPerson(
    operatorB,
    b,
    "directory-person-b",
    { name: "Foreign" },
  );
  deepStrictEqual(
    await directory.associateVerifiedPerson(verifiedContact, a, contactEmail),
    { status: "linked", personId: contact.id },
  );
  deepStrictEqual(
    await directory.associateVerifiedPerson(verifiedDelegate, a, delegateEmail),
    { status: "linked", personId: delegate.id },
  );
  deepStrictEqual(
    await directory.associateVerifiedPerson(outsider, a, contactEmail),
    { status: "review-required" },
  );
  await directory.createPerson(operator, a, "directory-duplicate-a", {
    name: "Duplicate",
    intendedEmail: "ambiguous@example.test",
  });
  await directory.createPerson(operator, a, "directory-duplicate-b", {
    name: "Duplicate",
    intendedEmail: "ambiguous@example.test",
  });
  deepStrictEqual(
    await directory.associateVerifiedPerson(
      outsider,
      a,
      "ambiguous@example.test",
    ),
    { status: "review-required" },
  );
  deepStrictEqual(
    await directory.associateVerifiedPerson(
      outsider,
      a,
      "unmatched@example.test",
    ),
    { status: "no-match" },
  );
  await rejects(
    directory.createPerson(outsider, a, "denied-customer-edit", {
      name: "Denied",
    }),
    BusinessAccessDenied,
  );

  const buyer = await directory.setCapacity(
    operator,
    a,
    "capacity-custom-activate",
    { entity: "company", id: company.id, capacity: "customer", active: true },
  );
  const supplier = await directory.setCapacity(
    operator,
    a,
    "capacity-supplier-activate",
    { entity: "company", id: company.id, capacity: "supplier", active: true },
  );
  await directory.setCapacity(operator, a, "capacity-custom-deactivate", {
    entity: "company",
    id: company.id,
    capacity: "customer",
    active: false,
  });
  deepStrictEqual(
    await directory.setCapacity(operator, a, "capacity-supplier-retry", {
      entity: "company",
      id: company.id,
      capacity: "supplier",
      active: true,
    }),
    supplier,
  );
  deepStrictEqual(
    await directory.setCapacity(operator, a, "capacity-custom-reactivate", {
      entity: "company",
      id: company.id,
      capacity: "customer",
      active: true,
    }),
    buyer,
  );
  await rejects(
    directory.setCapacity(operator, a, "capacity-staff-bypass", {
      entity: "person",
      id: contact.id,
      capacity: "staff",
      active: true,
    }),
    DirectoryRejected,
  );
  const team = await directory.createTeam(
    operator,
    a,
    "directory-team-set",
    "Front Office",
  );
  await rejects(
    directory.addTeamMember(
      operator,
      a,
      "directory-team-foreign",
      team.id,
      foreign.id,
    ),
    DirectoryRejected,
  );

  const pending = await directory.grantCompanyContact(
    operator,
    a,
    "grant-primary-contact",
    {
      companyId: company.id,
      personId: contact.id,
      intendedEmail: contactEmail,
      permissions: ["company.history.read", "company.contacts.delegate"],
    },
  );
  await rejects(
    directory.requireRepresentation(
      verifiedContact,
      a,
      company.id,
      "company.history.read",
    ),
    DirectoryRejected,
  );
  await rejects(
    directory.acceptCompanyContact(
      outsider,
      a,
      "accept-wrong-user",
      pending.id,
      contactEmail,
    ),
    DirectoryRejected,
  );
  await directory.acceptCompanyContact(
    verifiedContact,
    a,
    "accept-correct-contact",
    pending.id,
    contactEmail,
  );
  deepStrictEqual(
    await directory.requireRepresentation(
      verifiedContact,
      a,
      company.id,
      "company.history.read",
    ),
    { companyId: company.id },
  );
  await rejects(
    directory.requireRepresentation(
      verifiedContact,
      a,
      other.id,
      "company.history.read",
    ),
    DirectoryRejected,
  );
  await rejects(
    directory.grantCompanyContact(
      verifiedContact,
      a,
      "grant-denied-extra-scope",
      {
        companyId: company.id,
        personId: delegate.id,
        intendedEmail: delegateEmail,
        permissions: ["company.action.submit"],
      },
    ),
    DirectoryRejected,
  );
  await rejects(
    directory.grantCompanyContact(
      verifiedContact,
      a,
      "grant-denied-self-scope",
      {
        companyId: company.id,
        personId: contact.id,
        intendedEmail: contactEmail,
        permissions: ["company.history.read"],
      },
    ),
    DirectoryRejected,
  );
  const delegated = await directory.grantCompanyContact(
    verifiedContact,
    a,
    "grant-bounded-contact",
    {
      companyId: company.id,
      personId: delegate.id,
      intendedEmail: delegateEmail,
      permissions: ["company.history.read"],
    },
  );
  await rejects(
    directory.requireRepresentation(
      verifiedDelegate,
      a,
      company.id,
      "company.history.read",
    ),
    DirectoryRejected,
  );
  await directory.acceptCompanyContact(
    verifiedDelegate,
    a,
    "accept-bounded-contact",
    delegated.id,
    delegateEmail,
  );
  deepStrictEqual(
    await directory.requireRepresentation(
      verifiedDelegate,
      a,
      company.id,
      "company.history.read",
    ),
    { companyId: company.id },
  );
  await rejects(
    directory.requireRepresentation(
      verifiedDelegate,
      a,
      company.id,
      "company.action.submit",
    ),
    DirectoryRejected,
  );

  await rejects(
    directory.addTeamMember(
      operator,
      a,
      "team-does-require-staff",
      team.id,
      contact.id,
    ),
    DirectoryRejected,
  );
  await pool.query("RESET ROLE");
  await pool.query(
    "INSERT INTO op.person_capacities (id, business_id, entity_id, capacity, active) VALUES ($1,$2,$3,'staff',true)",
    ["90A", a, contact.id],
  );
  await pool.query("SET ROLE fixture_directory");
  const membership = await directory.addTeamMember(
    operator,
    a,
    "team-add-active-staff",
    team.id,
    contact.id,
  );
  deepStrictEqual(
    await directory.addTeamMember(
      operator,
      a,
      "team-add-staff-again",
      team.id,
      contact.id,
    ),
    membership,
  );
  await rejects(pool.query("DELETE FROM op.directory_audit"), {
    code: "42501",
  });
  equal((await pool.query("SELECT id FROM op.business_people")).rowCount, 0);
});
