# Organization Management Platform — Unified Product, UX and Engineering Context

> **Document purpose:** Persistent source of truth for humans, Codex, Stitch-generated UI work, implementation, review, testing, and future product decisions.
>
> **Last updated:** 2026-09-09  
> **Status:** Current consolidated blueprint. Newer product/UI decisions in this document supersede the older initial `CONTEXT.md`.  
> **Sources consolidated:** Original product/engineering blueprint + later Stitch screen instructions + subsequent corrections and scope expansion.  
> **Priority rule:** When two requirements conflict, the most recent explicitly confirmed requirement in this file wins. Engineering/security invariants remain mandatory unless a later decision explicitly replaces them.

---

## 1. How Codex and Designers Must Use This File

Read this file before making any product, database, API, authorization, UI, workflow, or naming decision.

### 1.1 Mandatory working rules

1. Treat the hierarchy, tenant isolation, permission model, financial invariants, attendance invariants, payroll history, and screen contracts here as authoritative.
2. Inspect the existing repository before choosing libraries, route names, folder structure, state management, database patterns, or API conventions. Preserve coherent existing conventions unless they conflict with this document.
3. Do not silently invent business rules. Use defaults marked **DEFAULT**. For anything materially irreversible or user-visible that is still **OPEN**, document the assumption before implementing.
4. Every tenant-owned query and mutation must enforce organization and branch scope on the server. UI hiding is never authorization.
5. Protected operations are permission-driven, not hard-coded to role display names, except protected system-role invariants such as the last owner rule.
6. RBAC and reporting hierarchy are separate concepts:
   - **Role/permission = what a member can do.**
   - **Reporting hierarchy = which members/subtree the action can apply to when the permission is team-scoped.**
7. Keep schema, migrations, API contracts, UI behavior, validation, audit logging, notifications, and tests aligned in the same change.
8. Store timestamps in UTC. Preserve date-only business values as local dates. Store branch IANA timezone and calculate attendance/payroll day boundaries in that branch timezone.
9. Store money as integer minor units with ISO currency code. Never use floating-point values for money.
10. Financial ledger entries and finalized payroll/payslip snapshots are append-only historical records. Corrections happen through reversals/revisions, not silent overwrites.
11. Prefer reversible changes, additive migrations, idempotent commands, and backward-compatible API evolution.
12. Never expose cross-tenant identifiers, private member data, attendance selfies, precise location evidence, salary data, payment evidence, or internal traces to unauthorized users.
13. If implementation conflicts with this file, explain the conflict before changing behavior.
14. Whenever a confirmed product decision changes, update this file and append the decision to the Decision Log.

### 1.2 Requirement labels

**Platform redesign discussion (2026-12-07):** Maintain `ARCHITECTURE.md` as the formal, evolving record of redesign proposals, confirmed decisions, rationale, and open questions after each substantive discussion. Conversational responses should remain concise. Proposed architecture does not supersede existing requirements until confirmed; synchronize confirmed changes into the relevant sections and Decision Log of this file.

**Discovery format (2026-12-07, updated):** Ask five to six questions per batch, each with a concise recommended answer. Under explicit product owner delegation, use that recommendation for questions omitted from a subsequent reply and record its delegated status. Do not treat elapsed time as an answer. This supersedes the earlier three-to-four-question format and does not authorize destructive execution or production changes.

**Latest discovery closure format (2026-12-07):** Put all remaining closure questions together in `ARCHITECTURE.md` section 12, grouped for readability, with Recommended and Product owner answer fields. A written owner answer takes precedence; a blank field selects the recommendation under explicit delegation. This supersedes routine conversational batches for closure and does not apply a recommendation to unrelated historical pending migration questions. Reconcile written overrides into the relevant specifications on the next read/work turn. Record delegated provenance; unresolved policy/evidence holds remain unresolved and no execution is authorized.

**Discovery baseline closure (2026-12-07):** The owner completed the file review. QF-046 explicitly requires discussing anything that cannot meet the requirements before changing course; the other 47 questions use their recommendations under delegation. `ARCHITECTURE.md` section 13 consolidates the final discovery architecture, logical ownership, builder/domain/API/runtime/channel contracts, acceptance matrix, delivery phases and DEP-01 through DEP-08. This closes product/architecture discovery without claiming production readiness or authorizing implementation, migration, provider provisioning or paid services. Older unresolved target-discovery notes are superseded where section 13 resolves them; specific policy, integration and feasibility holds remain at their stated engineering/production gates. Existing operational software remains governed by its applicable baseline until the target is implemented deliberately.

**OORG follow-up review (2026-12-07):** After the owner completed section 14 and pointed to the established DAILIO file-answer convention, apply the recommendations for QF-049 through QF-078 under delegation; all 30 fields were blank. The resulting requirements and deferrals are in `ARCHITECTURE.md` section 13 and ADR-190 through ADR-194. A written override takes precedence. The review conveys architecture decisions only.

**Revised OORG follow-up review (2026-12-08):** The owner confirmed section 15 review was complete. All 12 answer fields were blank, so QF-079 through QF-090 use their recommendations under the DAILIO convention. The effective target contracts, deferrals and acceptance criteria are in `ARCHITECTURE.md` section 13 and ADR-195 through ADR-198.

- **REQUIRED** — confirmed product behavior or engineering/security safeguard.
- **DEFAULT** — use this behavior unless a later explicit product decision changes it.
- **OPEN** — needs product confirmation before irreversible/high-impact behavior.
- **FUTURE** — intentionally outside the current product scope.

**Migration deferral (2026-12-07):** Migration will occur only after the product owner's explicit instruction. REC-145 through REC-150 in `ARCHITECTURE.md` are provisional planning defaults, to be reviewed and finalized when migration is requested. They do not authorize migration execution or cutover.

**Confirmed target structured authorization (2026-12-07):** Policies use typed selectors for actor relationships/teams, record ownership/assignment/status/value, and Business-local calendar/time, with nested ALL/ANY groups and plain-language summaries. Missing required attributes deny ordinary policy-dependent operations, preserving protected OWNER and ongoing-work completion rules. Links/parents do not grant related-record or field access. Show privacy-safe denial messages with restricted administrator diagnostics; provide synthetic allowed/denied tests including missing attributes and Business isolation. Explicit approval of REC-151 through REC-156; detailed contracts remain open. See `ARCHITECTURE.md` section 4.48.

**Confirmed discovery completion method (2026-12-07):** Consolidate decisions into a coherent architecture, draft missing sections with proposals clearly labelled, and review material product choices in focused five-to-six-question batches. Validate cross-module scenarios and finalize an implementation baseline with acceptance criteria, dependencies, blockers, and deferrals. Routine engineering details belong in detailed design. Acceptance of this method does not approve pending finance or first-release scope proposals, nor authorize migration. See `ARCHITECTURE.md` sections 9 and 10.

### 1.3 Terminology migration

The earlier blueprint used **Location**. The current product-facing term is **Branch**.

- Product/UI/documentation: use `Organization` and `Branch`.
- New code: prefer `organization` and `branch` naming.
- Existing repository code may still contain `location` identifiers. Do not perform a risky mass rename merely for vocabulary. Map legacy `location` to the Branch domain and migrate deliberately.
- A Branch is the primary operational scope for attendance, members, shifts, subscriptions, fees, payroll, leaves, holidays, and day-to-day settings.

---

## 2. Product Summary

**Confirmed initial integration providers (2026-12-07):** Use FCM for mobile push with iOS APNs setup, Razorpay initially for India/INR subject to merchant eligibility/supported integration/commercial review, and Gmail SMTP for transactional email behind replaceable adapters. Each Business connects its own approved merchant account and receives customer settlements without platform pooling; platform billing remains separate. Isolate test/live credentials/events/records and use test-mode payments, push test devices and restricted email recipients. The explicit Gmail SMTP answer supersedes proposed Resend and the fixed platform-subdomain sender model. Sender mailbox ownership, supported SMTP authentication, merchant connection and environment/region remain open. Ordinary Google login does not authorize SMTP; keep credentials server-side and send only as authorized identities. No provisioning or spending authorized. See `ARCHITECTURE.md` section 10.14 and ADR-184/185.

**Confirmed attendance/template/data-lifecycle refinements (2026-12-07):** Support non-biometric ALL requirements/ANY alternatives separately per attendance punch, with person override then explicitly prioritized role policy then Business default; reject ambiguous role priorities and snapshot the resolved published session policy. Templates include empty teams/customer QR configuration but exclude people, memberships, transactions, credentials, live grants and source QR identifiers; provision target Business QR resources. Archive restoration previews and resolves conflicts without overwriting active records or merging history. Authorized owners review verified Business-profile rebinding; absent available owners, separately privileged evidence-reviewed internal recovery requires independent ownership-restoration approval. Representative configuration access is not recovery authority. Retention is category-configurable within platform safeguards, with separate reviewed sensitive erasure and no ordinary purge of posted finance/audit/evidence or disruption of ongoing work. Exact periods/proof contracts remain open; biometrics remain deferred. Explicit approval of REC-187 through REC-192; see `ARCHITECTURE.md` section 10.13.

**Confirmed identity/company authority rules (2026-12-07):** Unique verified-email association remains automatic; ambiguous matches or a profile bound to another identity require authorized reviewed resolution without silent identity/ledger merges. Invitation account mismatch offers explicit switching while preserving context and valid sessions. Company contacts require authorized invitation/grant and intended verified Google acceptance; domain matching grants no authority. Require explicit represented-party selection for consequential actions when acting for self/multiple companies. Contact delegation requires explicit permission within delegable scope, without self-expansion or ownership grants. Account rebinding uses a separate verified, reviewed, audited recovery process, preserving canonical Business records and historical actors; profile email/phone edits never transfer access. Explicit approval of REC-175 through REC-180; detailed proof/recovery/concurrency contracts remain open. See `ARCHITECTURE.md` section 10.11.

**Confirmed shared finance contracts (2026-12-07):** Share Business-scoped customer receivable/supplier payable capabilities across modules, preserving distinct accounts and source references. Track fulfillment/payment independently with configurable payment-before-fulfillment rules. Support partial payments and explicit allocations over eligible documents of the same Business/counterparty/currency, without double allocation. Enable advances/account credits only explicitly; otherwise reject overpayments. Offer optional cash/bank/UPI reconciliation and daily closing with authorized, reasoned, audited adjustments retaining immutable ledger history. Issue confirmed-payment receipts only after authoritative confirmation; evidence submissions remain pending until verified. Explicit approval of REC-157 through REC-162; see `ARCHITECTURE.md` section 10.10. No provider or statutory accounting coverage is selected.

**Confirmed completion/publication refinements (2026-12-07):** Ongoing runs capture the starting actor's operation/resource/field authority and authorization-relevant ABAC attributes while validating live Business ownership, domain facts, balances, stock and evidence. Only bounded child steps declared by the original workflow version qualify as continuation; independent new workflows or scope expansion require current eligibility/permissions. Persistent person/company/team/role existence alone is not ongoing work; submitted/in-flight operations can block. Activated nonterminal subscriptions, including upcoming and paused, remain ongoing until completion or authorized terminal resolution; unactivated drafts and completed history do not block solely by existing. Follow declared dependencies transitively for affected scope and show only authorized blocker reasons/details/resolution actions, with expected completion only when reliable. No force-publish or automatic cancellation. Explicit approval of REC-169 through REC-174; see `ARCHITECTURE.md` section 10.9.

**Confirmed redesign first release (2026-12-07):** Deliver a complete usable foundation in phases: people/teams, configurable records/forms/tasks/approvals, customer QR portal, attendance, subscriptions and payment recording/confirmation. Include creating modules from blank with a documented initial palette that expands compatibly. Initial integrations cover Google, Cloudinary, push/email and one online-payment provider alongside manual payments; delivery/payment providers remain to be selected. Include authorized lists/search, saved filters, summaries and applicable CSV/Excel import/export. Advanced report composition and specialist capabilities such as stock, procurement and restaurant ordering follow later without narrowing long-term universal ERP scope. Run a controlled multi-configuration pilot before wider release. Explicit approval of REC-163 through REC-168; finance refinements REC-157 through REC-162 remain pending. No migration or deployment is authorized by this scope decision.

**Confirmed redesign direction (2026-12-07):** The target platform is a comprehensive ERP for small and mid-sized businesses, providing dedicated operational flows aligned with their specific business use cases. This expands the earlier organization-management positioning. Supported industries, individual ERP modules, launch scope, and workflow-customization mechanisms remain open; see `ARCHITECTURE.md`. Existing operational requirements continue to govern implementation until explicitly revised.

**Confirmed coverage and experience (2026-12-07):** The long-term audience spans small businesses across industries, explicitly including gyms, tiffin services, and restaurants. Provide comprehensive, enterprise-level capabilities required by each supported business while delivering a lightweight, dedicated operational experience. These examples do not establish launch order. Individual feature commitments, rollout scope, customization mechanisms, and measurable simplicity/performance targets remain open. Earlier module non-goals describe the existing product baseline and require explicit review as the expanded ERP scope is defined.

**Confirmed shared-module direction (2026-12-07):** Modules are reusable across business types and must connect into operational workflows. Industry-specific experiences do not restrict businesses to exclusive feature bundles. Attendance explicitly includes configurable QR, location, and fingerprint capabilities, including combinations across industries. Fingerprint expands the previous biometric-hardware non-goal for the target architecture; device type, biometric handling, policy assignment scope, and mandatory-versus-alternative combination semantics remain open. See `ARCHITECTURE.md`; no biometric implementation or hardware selection is approved by this scope decision alone.

**Confirmed module-first clarification (2026-12-07):** Universal shared modules are the architectural foundation. Any business may use available modules irrespective of industry; dedicated experiences derive from business configuration rather than mandatory industry journeys, exclusive feature bundles, or separate industry implementations. Gym, restaurant, and tiffin examples are illustrative configurations, not required architectural starting points. Discover shared module capabilities and composition contracts directly.

**Discussion deferral (2026-12-07):** Biometric attendance devices and phone fingerprint authentication are deferred for later discussion at the product owner's request. Continue shared-module architecture planning without choosing or implementing these mechanisms.

**Confirmed setup model (2026-12-07):** Platform representatives configure workflows for businesses through assisted setup. Business owners may subsequently modify workflows themselves without requiring representative intervention. Delegation to other administrators, module activation rights, representative access controls, configuration approval, and activation remain open. This expands the target planning scope to include representative configuration tooling without approving a particular control-plane implementation or unrestricted tenant data access.

**Confirmed setup/access details (2026-12-07):** Owner-created businesses grant the authenticated creator protected direct OWNER setup access and offer blank/template configuration without branches. Representative-created businesses stay in setup/DRAFT until intended owner acceptance through verified Google identity. Approved representative grants default to configurable 24 hours with renewal/revocation; permanent PC context links carry no credentials or automatic access. Show grants, expiry, controls, and configuration activity in the mobile app. Owner staff invitations provide approval followed by verified Google acceptance; self-requests await approval and all role assignments remain server-authorized. Detailed activation/claim/grant contracts remain open. See `ARCHITECTURE.md` section 4.46.

**Confirmed creation and representative access (2026-12-07):** Both owners and representatives may create businesses. For access to an existing Business, the product owner delegated selection of the access model: use owner-approved, time-limited, revocable access scoped to authorized configuration work, with access and change auditing. No permanent unrestricted access or implicit operational-data access is granted. Duration defaults, renewal, and ownership confirmation during representative-led creation remain open. See `ARCHITECTURE.md` section 4.5.

**Confirmed representative and template model (2026-12-07):** Representatives are internal platform team members, not external partners. They may reuse configuration templates and modify them for future businesses. Applied templates become independent business configurations unaffected by future template changes. Template reuse does not imply copying customer records, business operational data, secrets, or credentials. Template contents and versioning remain open.

**Selected configuration details under omitted-answer delegation (2026-12-07):** Templates contain module definitions, forms, workflows, roles/policies, dashboards, and branding configuration, excluding operational records and credentials. Imports preview mappings and row errors before explicit create/update confirmation, without silent merges. Company contacts are managed by authorized business staff or explicitly delegated company contacts. Builders use guided mobile controls and a richer representative desktop editor with equivalent configuration capabilities. These adopt REC-001/004/005/006 after the owner's reply omitted them; see `ARCHITECTURE.md` ADR-085.

**Confirmed platform pricing direction (2026-12-07):** Pricing combines per-Business subscription, enabled modules, and usage. Launch initially in India with both monthly and annual platform billing. After platform subscription expiry, ongoing work and its automation continue while starting new work is restricted; authorized reading remains available. This clarifies and supersedes blanket read-only expiry wording. Platform billing is separate from each Business's customer-facing finance configuration. Prices, meters, entitlements, usage-limit behavior, renewal, and exact classification of continuation versus new work remain open. See `ARCHITECTURE.md` section 4.19.

**Confirmed plan and entitlement policies (2026-12-07):** Charge for enabled platform capabilities rather than module names, alongside Business subscription and usage. OWNER ALL does not bypass entitlements. Meter disclosed runs/integrations/messages/storage with allowances, not clicks/views. Warn approaching limits and restrict new starts at limits; retain reading and ongoing completion without silent paid overages. Preview new paid commitments and require explicit approval from a billing-authorized user. Existing businesses receive migration grace, usage/plan preview, and explicit acceptance without surprise retroactive charges. Exact prices, meters, grace, and terms remain open.

**Confirmed migration direction (2026-12-07):** Migrate each existing organization, including all its branches' records, into one Business without retaining a live branch hierarchy. Preserve global identities, tenant isolation, operational/financial/audit history, and relevant media references. Resolve branch-specific membership, permissions, settings, numbering, and timezone conflicts explicitly; retain historical provenance as needed. Permission conversion, rollout, validation, backups, rollback, and downtime remain to be specified. This decision does not authorize destructive changes or immediate cutover. See `ARCHITECTURE.md` section 4.20.

**Confirmed target currency and localization (2026-12-07):** Support INR only initially and multiple UI languages through localization. The launch language list, language selection/fallback, and translation of configured labels, forms, templates, and messages remain open. Existing integer-minor-unit financial invariants remain mandatory. See `ARCHITECTURE.md` section 4.21.

**Confirmed module customization (2026-12-07):** Business owners and representatives may create business-scoped custom fields, forms, statuses, and approval steps within modules beyond predefined settings. They may also create entirely new business-scoped modules and record types connected to other modules. Supported data types, relationships, custom permissions, transition constraints, configuration permissions, activation/versioning, and handling of existing records remain open. This does not approve arbitrary executable scripting, physical database schema generation, or bypasses of authorization, audit, or domain invariants. See `ARCHITECTURE.md` section 4.8.

**Confirmed blank-module and template distinction (2026-12-07):** Modules may start from a blank no-code definition; choosing or modifying a template is optional. Templates package reusable configurations of the same shared engine, while owners and representatives may define their own records, forms/views, rules, relationships, permissions, workflows, and reports through supported controls. Products/services, sales/procurement, inventory, bookings, workforce, and finance are accepted template examples, not a closed module catalog or mandatory industry journeys. Both creation paths obey the same Business isolation, validation, authorization, history, and publication rules. Exact primitives and domain contracts remain open. See `ARCHITECTURE.md` section 4.37.

**Confirmed blank-module builder primitives (2026-12-07):** Modules may contain multiple related record types. Provide text, numeric, money, date/time, choice, boolean, file, link, relationship, and calculated fields. Support custom buttons/actions invoking configured workflows and supported server-authorized operations, plus conditional fields/sections based on values and effective permissions. Classify workflow statuses as draft/ongoing/completed/cancelled; waiting and unresolved failures remain ongoing. Use synthetic data, simulated role/customer views, and simulated actions for preview/test without real effects or implicit production access. Detailed primitive contracts remain open; no user code or invariant bypass is allowed. See `ARCHITECTURE.md` section 4.38.

**Confirmed custom-data capabilities (2026-12-07):** Custom records may link to records across modules, including multiple linked records. Provide comprehensive no-code calculated fields, including totals, date differences, percentages, and conditional values. Exact operators, cardinalities, dependency/recalculation behavior, integrity rules, and evaluation limits remain open. Links and calculations must preserve Business and record/field authorization and must not silently rewrite immutable history. See `ARCHITECTURE.md` section 4.26.

**Confirmed record/field integrity (2026-12-07):** Keep permanent internal IDs separate from configurable display numbers. Field IDs survive label changes; removing fields archives/hides definitions while retaining values and checking workflow/report dependencies. Preserve historical cross-module links and block archival that interrupts ongoing work. Support concurrency-safe Business-scoped unique fields/combinations. Operational calculations may refresh as configured; finalized historical records retain explicit snapshots. See `ARCHITECTURE.md` section 4.34.

**Confirmed shared-module engine (2026-12-07):** Each validated module definition declares records/fields, permissions, actions, events, dependencies, and configuration version. Reference canonical Business-scoped people/company/item records across modules. Custom modules automatically receive standard list/detail/form views, search, history, archive/restore, and applicable import/export under existing safeguards. Block disabling required modules until dependencies are validly reconfigured and ongoing-work gates are satisfied. Enforce typed data validation on every server write path and mirror client feedback. Centralize authorized filtering/search/sorting/pagination/reporting in raw-SQL services with parameterized values and validated identifiers, without ORM/query-builder dependencies or user SQL. Detailed definition schemas, master catalogs, constraints, indexing, and runtime limits remain open. See `ARCHITECTURE.md` section 4.33.

**Confirmed no-code constraint (2026-12-07):** All product-facing configuration is strictly no-code for owners and representatives. Modules, workflows, automations, policies, and experiences must be configured through structured controls without user-authored scripts, SQL, executable snippets, or textual programming/policy-expression editors. Internal engineering code is unaffected. Builder controls, supported calculations and actions, validation, and publishing remain open. See `ARCHITECTURE.md` section 4.12.

**Confirmed configuration lifecycle (2026-12-07):** Configuration changes follow draft, preview/test, and publish stages before affecting live operations. Draft editing and preview/test must not change published configuration or cause real operational side effects. Publication requires Business-scoped authorization and is blocked while ongoing work exists in affected modules or workflows; only draft and preview/test remain available until the gate is satisfied. Unrelated activity does not block publication. Dependency impact analysis and which record states count as ongoing remain open. Activation must enforce the gate atomically against new affected work starting concurrently. Validation criteria, versioning, rollback, concurrent edits, and historical-record compatibility remain open. See `ARCHITECTURE.md` section 4.13.

**Confirmed publication-blocker breadth (2026-12-07):** All ongoing activity in the affected scope counts, including active subscriptions and other long-lived active records as well as unfinished orders, payments, approvals, and open attendance sessions. There is no blanket exemption for long-lived active records. A subscription-related change may therefore wait until affected subscriptions end. Completed historical records do not count solely because they are retained. Exact per-module lifecycle-state mappings and dependency impact rules remain open; no force-publish or automatic cancellation/migration has been approved.

**Confirmed configuration restoration (2026-12-07):** Authorized users may restore an earlier published configuration under the same affected-work gate. Under delegated recommendation, create a validated new publication based on the previous version, preserving history and auditing, with draft/preview/test before activation. Validate current record and dependency compatibility. Restoration does not reverse financial postings, erase audit records, or undo operational actions. Detailed version storage and compatibility rules remain open.

**Confirmed system-wide completion-first (2026-12-07):** Ongoing work finishes before changes affecting its continuation apply, including account disablement, permission changes, scheduled-run authority, configuration publication, and platform subscription expiry. Active runs retain original authority; new work still requires current permissions/account eligibility and obeys expiry restrictions. Authorized, reasoned cancellation is an explicitly approved terminal resolution retaining completed effects and history; automatic cancellation on platform changes is not approved. Permit authorized audited reassignment when a disabled user is required for a human step. Work becomes ongoing at operational submission/activation, not merely draft creation or historical retention. Started scheduled runs count; saved recurring schedules alone do not. Retry-exhausted failed runs remain ongoing and block affected publication until completed or explicitly resolved. Active subscriptions retain their previously confirmed long-lived blocker status. When blockers finish, revalidate and require explicit authorized publication; do not auto-publish previews. See `ARCHITECTURE.md` sections 4.13 and 4.29.

**Selected defaults after omitted answers (2026-12-07):** Adopt REC-007/011/012: public business information may be shown before login, while personal data/actions require Google authentication; parallel approvals support all/any-one completion with all as the default; stale concurrent edits are rejected for refresh/review rather than silently overwriting changes. These are delegated defaults, not directly answered choices.

**Confirmed cross-module automation (2026-12-07):** Workflows support automatic actions across modules, with Business scope, server authorization, domain validation, auditability, and retry safety. Triggers, action timing, execution identity, conditions, failure handling, and execution mechanisms remain open. Discussed flows are examples, not universal inventory or billing rules. See `ARCHITECTURE.md` section 4.9.

**Confirmed workflow and integration capabilities (2026-12-07):** Support event-based, scheduled, and manual triggers; sequential approvals, parallel approvers, and conditional routing; and connections to external services through prebuilt integrations. All configuration remains no-code. Detailed execution semantics, provider/action catalogs, connection security, and failure recovery remain open. Integration credentials must not be copied through reusable templates or ordinary configuration exports. See `ARCHITECTURE.md` sections 4.9 and 4.23.

**Confirmed reusable/durable execution (2026-12-07):** Support versioned reusable blocks with explicit inputs/outputs/dependencies, safe concurrent independent steps, and durable waits for dates/events/human input. Apply five automatic retries per failed step execution; preserve completed effects and persist counters across restarts. Manual resumption renews the failed step's allowance. Reconcile unknown external results before consequential retry; unverifiable outcomes await authorized review as ongoing work. Support bounded for-each processing with progress, authorized scope, validation, and no unbounded loops. Definition changes retain publication gates; exact join/item/scheduling/quota contracts and Vercel-free wake-up feasibility remain open. See `ARCHITECTURE.md` section 4.44.

**Confirmed scheduling/retry policies (2026-12-07):** Use a configurable Business IANA timezone with Asia/Kolkata default, UTC execution timestamps, and local date-only values. Support configured weekdays/windows/recurrence/exclusions. Configure missed-run skip/catch-up/review; consequential missed work defaults to review. Deduplicate authenticated external events and schedule occurrences with scoped idempotency, preserving distinct operations. Retry eligible transient failures with progressive bounded delays/jitter and the existing five-retry step cap. Validation/authorization/permanent failures require correction/review; ambiguous outcomes require reconciliation. Exact recurrence, timing, and calendar/history contracts remain open and must fit deployment constraints. See `ARCHITECTURE.md` section 4.45.

**Confirmed target tenancy (2026-12-07):** `Business` replaces Organization and Branch as the sole tenant and operational boundary. There is no Organization-to-Branch hierarchy in the target architecture. One account may access multiple businesses and switch between them. Business-specific access, configuration, records, and caches remain isolated; a shared account does not implicitly combine business data. This explicitly supersedes the legacy hierarchy for redesign planning. Existing schema and running-product scoping remain intact until a migration is designed and implemented.

The product is a multi-tenant organization management platform. A single global user signs in with Google, may create one or more organizations, may belong to one or more organizations, and may belong to one or more branches inside those organizations.

The product must support organizations that are not limited to one industry. Naming, plans, roles, member types, salary eligibility, subscription rules, and branding are configurable so the same platform can serve gyms, coaching organizations, offices, clubs, service businesses, and similar member/employee organizations.

### 2.1 Core jobs

- Authenticate a global identity once and resolve all organization/branch memberships safely.
- Discover organizations nearby, inspect an organization and its branches, request to join a branch, or create an organization and branch.
- Manage organization profile, branch data, member profiles, reporting hierarchy, roles, and permissions.
- Configure subscriptions/plans and assign them to members/customers.
- Track member payments, payment evidence, pending renewals, ledger history, receipts, fines, and reminders.
- Configure shifts and assign them to members.
- Track self and organization attendance with configurable punch/selfie/location evidence.
- Show currently present members in an interactive ongoing-activity view.
- Mark employee salary eligibility, configure salary structures, generate payroll, and issue payslips.
- Manage leaves, holidays, announcements, notifications, reports, and audit-sensitive operations.
- Present different navigation, data, actions, and data scope according to active organization, branch, role, permission, reporting hierarchy, and record state.

### 2.2 Product goals

- Extremely clean member experience with minimal unnecessary navigation.
- Powerful owner/admin control without turning every manager into an all-powerful administrator.
- One product that scales from a single branch to multiple branches and multiple organizations per user.
- Verifiable attendance with transparent activity history.
- Clear subscriptions and fees with evidence-based payment requests.
- Salary/payroll that is consistent with employee eligibility and historical attendance while preserving finalized payroll history.
- Strict tenant isolation and complete auditability for sensitive operations.
- Custom roles and permission combinations without code changes.
- UI consistency across every generated/implemented screen.

### 2.3 Current non-goals

Unless explicitly added later:

- Workout programming, nutrition plans, or trainer marketplaces.
- Equipment/inventory maintenance.
- External biometric hardware integration in the existing baseline. The 2026-12-07 target architecture adds fingerprint attendance capability; hardware versus phone biometric mechanisms and delivery scope remain unresolved.
- Public organization reviews/social feeds.
- Full accounting, GST filing, bank reconciliation, or statutory payroll compliance claims.
- Multiple currencies inside one organization in the first release.
- White-label app binaries per organization.
- A separate platform super-admin business portal.

**Important scope change:** Payroll and salary structure are **not** a future-only item anymore. They are current product scope.

---

## 3. Canonical Terminology and Hierarchy

**Target architecture override (2026-12-07):** The redesign uses a global account with access to one or more independent `Business` contexts. `Business` is the sole tenant and operational boundary; no Organization/Branch hierarchy is retained in the target model. Apply tenant isolation, server authorization, scoped storage/jobs/caches, and historical integrity to the Business boundary. The terminology, hierarchy, and ownership rules below describe the legacy implementation baseline, not the target redesign. Membership design, permission mapping, and migration require further decisions; do not perform a mechanical rename or merge historical records.

**Confirmed target ownership and profile rules (2026-12-07):** A Business may have multiple owners. Each person's profile details are separate per Business while their Google-authenticated identity remains global. Profile changes in one Business do not silently update another Business or the authentication identity. Ownership claim, transfer, and removal procedures remain open subject to protected ownership safeguards.

**Confirmed target teams (2026-12-07):** Support flat teams as staff groupings within a Business, without another tenant boundary or nested subteams. People may belong to multiple teams. Departments are not selected as a separate grouping model. Under delegated recommendation, ordinary roles may be assigned directly to people and/or explicitly to teams, with inherited team roles combined with direct grants subject to ABAC denial and default-deny rules. OWNER remains a protected direct ownership assignment, never inherited from teams. Tasks and records support individual, team, and multiple assignees; assignment alone does not grant undefined permissions. Scope, responsibility/completion rules, and management permissions remain open. Team access changes follow immediate-new-work enforcement and original-permission completion for active workflows.

| Term | Meaning |
| --- | --- |
| `User` | Global authenticated identity, usually created from verified Google identity. |
| `Organization` | Top-level tenant. Owns branding, organization details, reusable roles/plans, and branches. |
| `Branch` | Physical or operational unit under one organization. Primary operational scope. |
| `OrganizationMembership` | A person's organization-specific profile/relationship. May temporarily be unclaimed for assisted admission. |
| `BranchMembership` | A person's active/pending/inactive relationship to one branch, including branch role assignments, member number, shift, subscription and salary eligibility links. |
| `Member` | Generic product term for an accepted person in an organization/branch. Owner/admin/employee/customer can all have member profiles. |
| `Aspirant` | Signed-in user who submitted a branch join request but is not accepted yet. |
| `Owner` | Protected organization owner with organization-wide ownership capabilities. |
| `Admin/Staff` | Operator with configurable permissions. |
| `Employee` | A member marked as employee/staff. Salary eligibility is a separate boolean/state and is not implied by every role. |
| `Manager` | A member who has other members assigned beneath them in the reporting tree. Manager status alone does not grant permissions. |
| `Role` | Named collection of atomic permissions. |
| `Permission` | Atomic server-enforced capability. May include a data scope such as SELF, TEAM, BRANCH or ORGANIZATION. |
| `Reporting hierarchy` | Explicit parent/manager relationship among branch members. Determines team/subtree scope when a team permission is granted. |
| `Subscription Plan` | Reusable commercial membership/subscription template. |
| `Subscription` | A plan assigned to a member for specific dates and snapshotted commercial terms. |
| `Fee/Charge` | Money owed from a subscription, joining fee, fine, or manual adjustment. |
| `Payment Request` | A member-submitted claim that payment was made, usually with evidence, awaiting review when manual evidence flow is used. |
| `Payment` | Confirmed money received against one or more charges. |
| `Ledger` | Immutable financial entries explaining balances and payment history. |
| `Shift` | Reusable attendance/work schedule assigned to members. |
| `Salary Structure` | Effective-dated salary definition for one salary-eligible employee. |
| `Payroll Run` | Payroll generation for a branch and pay period, producing payslips. |
| `Payslip` | Final or draft payroll result for one employee, containing earnings/deductions and period details. |
| `Attendance Session` | One clock-in/clock-out lifecycle with evidence and derived status. |

Use `member` as the neutral code/documentation term. Avoid business-specific labels unless the organization config supplies them.

### 3.1 Tenant hierarchy

```mermaid
flowchart TD
  U[Global User] --> O[Organization]
  O --> B[Branch]
  O --> OM[Organization Membership]
  OM --> BM[Branch Membership]
  B --> BM
  BM --> RA[Role Assignments]
  BM --> H[Manager / Reporting Relation]
  B --> OPS[Attendance / Shifts / Fees / Payroll / Leaves]
```

### 3.2 Required ownership rules

- `User` is global and must not be duplicated per organization.
- `Organization` is the tenant root.
- Every `Branch` belongs to exactly one organization.
- Every branch-scoped operational record carries both `organization_id` and `branch_id`.
- A user can belong to multiple organizations and branches.
- Owner assignment is organization-scoped; day-to-day owner branch participation is represented by branch memberships.
- Creating a new branch provisions branch membership for current owners when required for branch operations.
- Request-provided organization, branch, member, payroll, attendance, or financial IDs are never trusted without membership and permission validation.

### 3.3 Reporting hierarchy rules

- Each branch membership may optionally have one direct `manager_membership_id` within the same organization/branch scope.
- A member cannot be their own manager.
- Cycles are forbidden.
- The UI may display a tree, grouped cards, or hierarchy path.
- Role does not determine manager hierarchy. A `Sales Manager` role can exist without reports, and a member can have reports without admin permissions.
- Team-scoped permission resolves to the acting member's reporting subtree at request time.
- Re-parenting a member changes future access scope but does not rewrite historical audit actors or payroll/attendance records.

---

## 4. Global UI and Design System

These rules apply to all Stitch generations and implementation unless a later design decision explicitly replaces them.

### 4.1 Visual language

**Target branding decision (2026-12-07):** Retain platform app branding while allowing each Business to configure its logo, colors, and customer-facing appearance within the shared product. This expands the legacy fixed-palette restriction for business-specific surfaces; it does not replace the canonical platform logo or approve separate business app binaries. Theme boundaries, accessibility validation, and branding of documents/messages remain open. See `ARCHITECTURE.md` section 4.28.

- **Light theme only** for the current product screens, with the approved dark branded authentication entry screen as the sole visual exception.
- Use the **canonical supplied app logo only** wherever a logo is required. Do not substitute, redraw, recolor arbitrarily, or invent another logo.
- Derive accent/theme direction from the canonical logo while keeping contrast and accessibility intact.
- Font: **Space Grotesk** throughout the product UI.
- **Confirmed Dailio UI palette:** preserve the existing bottom navigation and font; use the canonical logo orange (`AppColors.brandAccent`) with white surfaces and black text/controls as the primary visual palette. Do not introduce WhatsApp teal or unrelated blue/green/purple accents in redesigned screens.
- **Confirmed compact-page standard:** redesigned pages use a Dailio app bar with overflow actions, left-aligned primary and secondary tabs, compact flat rows with role/status badges, avatar event badges, consistent top/list spacing, and geometry-matched loading skeletons. The only tab alignment exception is the centered period strip inside Self Attendance → Attendance Record. Settings follows the same row pattern; it has no Workspace Settings section or large sign-out panel, and sign out is available from the app-bar overflow menu.
- Overall scale should be slightly reduced compared with default mobile mockup proportions: smaller but still readable typography, compact controls, disciplined icon sizes, and more visible content per viewport.
- The result must remain **super clean, professional, spacious, calm, and premium**.
- Prefer whitespace, clear grouping, thin dividers, low-noise surfaces, and restrained accent usage.
- Avoid decorative gradients, oversized cards, giant headings, glassmorphism overload, or playful consumer styling unless later branding explicitly asks for it.

### 4.2 Layout rules

- Use a consistent page shell, app bar, spacing grid, input height, border radius family, card padding, divider rhythm, and list density.
- Forms should not place every field in separate giant cards. Group related fields into logical sections.
- Primary action is visually obvious but not oversized.
- Destructive actions use clear confirmation and never rely on color alone.
- Important numeric information should use tabular/consistent alignment where practical.
- Long lists must paginate or progressively load.
- Tab bars must preserve selection during refresh when valid.
- Secondary tab bars should be visually subordinate to primary tab bars.
- Filters should show an active-count indicator when applied.

### 4.3 Shared component vocabulary

Prefer reusable components rather than module-specific clones:

- `AppScaffold`
- `ContextSwitcher`
- `ProfileAvatar`
- `OrgLogo`
- `SectionHeader`
- `SettingsCard`
- `MemberCard`
- `HierarchyMemberCard`
- `RoleChip`
- `StatusChip`
- `MetricCard`
- `Timeline`
- `TimelineEvent`
- `FilterButton` / `FilterSheet`
- `SearchField`
- `PrimaryButton`
- `SecondaryButton`
- `DangerButton`
- `FormSection`
- `EmptyState`
- `ErrorState`
- `SkeletonState`
- `EvidenceBadge`
- `EvidenceViewer`
- `MoneyAmount`
- `DateRangePicker`
- `BranchSelector`
- `PermissionToggleRow`
- `SalaryBreakdown`
- `PayslipCard`
- `SubscriptionCard`

### 4.4 Required states for every screen

Every data screen must define:

1. Loading/skeleton.
2. Empty state with appropriate next action.
3. Error/retry.
4. Offline/stale if cached content is shown.
5. Forbidden/insufficient permission.
6. Normal populated state.
7. Mutation success confirmation where applicable.
8. Validation error state for forms.

Financial, payroll, role, hierarchy, and destructive changes must use confirmation where risk warrants it.

---

## 5. App Navigation and Context Resolution

**Target channel decision (2026-12-07):** Business owners and staff use the platform app. Their end customers use QR-first browser workflows with Google authentication and do not install the operator app. Purpose-specific QR codes open the required customer flow; a unified QR opens an app-like business experience in the browser. Preserve the intended Business and flow through login, enforce customer-specific authorization, and minimize interaction steps. Scanning alone is not identity, authorization, or transaction confirmation. Customer UI configuration, QR lifecycle, session persistence, and pre-login visibility remain open; existing navigation contracts below describe the legacy app rather than the complete target experience. See `ARCHITECTURE.md` section 4.10.

**Confirmed customer UI configuration (2026-12-07):** Both business owners and platform representatives may customize customer-facing screens and actions in QR-driven browser flows and the unified business experience. Configuration must remain aligned with underlying workflows and server authorization. Supported controls, preview, publishing, and versioning remain open.

**Confirmed channel restriction, updated responsive requirement (2026-12-07):** Owners and staff use the mobile app only; no owner/staff web dashboard is included in the target architecture. All UI is responsive, and customer web adapts appropriately to phone, tablet, and PC rather than using a centered mobile-only viewport. This explicitly supersedes the earlier customer-mobile-only layout decision. Representatives use the mobile app and a QR/link opened in a PC browser for business configuration. Use guided steps on mobile and a visual connected-step desktop editor with equivalent configuration capabilities. Representative handoff security and detailed responsive/component contracts remain open. See `ARCHITECTURE.md` section 4.36.

**Confirmed role-specific experience (2026-12-07):** Roles within the same Business may have different dedicated workspaces over the shared modules and workflows. A person with multiple roles receives one combined workspace within the active Business rather than switching roles. Workspace presentation must respect Business context and effective RBAC/ABAC permissions; UI configuration never grants server authorization. Composition rules, authorization grant/deny combination, workspace assignment, and attribute-dependent presentation remain open. See `ARCHITECTURE.md` section 4.11.

**Confirmed daily workspace (2026-12-07):** Provide configured role/permission-aware summaries, assigned work, and quick actions; unify tasks/approvals/reminders and permitted cross-module search within the active Business. Owners may delegate module/workflow/report builder rights through explicit RBAC/ABAC permissions, preserving ownership, entitlements, paid-change approval, and publication gates. Each user selects a supported UI language with Business default/fallback; configured content requires supplied translations/fallbacks. Before Business switching, prompt to save/discard unsaved forms; saved workflows/uploads retain original Business/execution context. Refresh configuration/permissions and isolate caches/views on context change. Detailed UI, search, language, and coordination contracts remain open. See `ARCHITECTURE.md` section 4.41.

**Confirmed navigation/productivity (2026-12-07):** Support configured permission-filtered navigation, personal shortcut/widget pinning/reordering, and saved filter/column/sort/group views with controlled sharing under each viewer's permissions. Support configured bulk actions with per-record checks, consequential-change preview/confirmation, and clear outcomes. Show status/progress/failures/results for long operations with configured notifications. Save private online user/Business form drafts periodically, without uploading local files or executing workflows until explicit Save. Drafts do not constitute offline confirmed writes or submitted business transitions; revalidate current permissions/schema/submission rules before final Save. Runtime capacity, bulk atomicity, draft retention/recovery, and UI contracts remain open. See `ARCHITECTURE.md` section 4.42.

### 5.1 Session/context startup

1. Restore secure session if available.
2. Verify/refresh session with backend.
3. Resolve accessible organization/branch contexts.
4. If the user has no membership/context, enter the Auth/Join/Create flow.
5. If exactly one active branch context is available, enter it automatically.
6. If multiple contexts exist, restore the last valid context or show a context selector.
7. Context change refreshes permissions, branch config, navigation, cached scoped queries, and sensitive views.

### 5.2 Primary navigation

**Owner/Admin/authorized staff:**

1. Attendance
2. Fees
3. Organization

**Standard member:**

1. Attendance
2. Fees

Organization/settings features remain permission-aware. Profile, notifications, organization switcher, and settings may be reached from the app bar/profile entry.

### 5.3 Dynamic navigation

- Route visibility uses effective server-returned permissions.
- Data/action visibility additionally checks record state and scope.
- Direct navigation to a hidden route must still fail server authorization.
- Permission/hierarchy changes must invalidate the authorization context promptly.
- A member may see the same screen shell as an admin but receive only self-scoped content/actions.

---

## 6. Authentication and Organization Onboarding Module

**Target authentication and onboarding decisions (2026-12-07):** Google is the sole login method for owners, staff, representatives, and end customers. Both owners and representatives may create Business tenants. Staff may create business-scoped customer records before sign-in, triggering an email continuation link. Email-link and QR entry continue the same customer workflow after Google authentication, including association with an existing pre-created record where authorized. Do not duplicate global identities or let link possession alone authorize access to another customer's record. Claiming rules, invitation lifecycle, and representative-created ownership assignment remain open. The organization/branch flows below describe the legacy baseline.

**Confirmed target customer entry and sessions (2026-12-07):** Automatically onboard customers after Google authentication and validated flow resolution, without a customer approval queue; staff self-request approval remains separate. Keep customers signed in across later scans and visits through persistent application sessions rather than repeated Google prompts. Session implementation and exceptional invalidation/logout behavior remain to be designed. All application QR codes are permanent and system-provisioned, already available without user issuance/generation; no expiring or user-revocable QR modes are selected. QR permanence does not bypass resource status, identity, or server authorization. Resource provisioning timing and archive behavior remain open. See `ARCHITECTURE.md` section 4.10.

**Explicit QR session clarification (2026-12-07):** Customer and representative QR/link entry reuse valid application sessions, restoring/refreshing silently where possible. Request Google sign-in only when no valid session can be restored, not for each scan. Do not sign out/reset Google selection or force an account chooser during normal QR navigation; explicit logout/account switching remains separate. Check Business access and representative grants independently of identity session validity. Permanent QR links do not embed credentials or transfer a phone session to another browser automatically.

**Confirmed customer identity and QR clarification (2026-12-07):** Verified Google identity establishes ownership of the associated customer record without a separate claim-approval step. The mechanism for binding a record created before first sign-in remains open; Google authentication does not authorize claiming arbitrary unlinked records. The proposed mandatory email-mismatch correction procedure was not adopted. A QR targeting an archived resource opens that same Business's unified customer experience rather than only showing unavailable, without exposing archived/private record contents. Provisioning, restoration routing, and unavailable-Business behavior remain open.

**Confirmed customer QR/self-service contracts (2026-12-07):** Customer QR web stays customer-oriented even for an owner/staff Google identity; management remains mobile-only with the separately approved representative PC channel. Capture intended Google email for unclaimed individual customer/contact records, automatically associate after verified matching login, and retain stable global-user binding; Business contact-email edits do not transfer ownership. Ask only for missing action-required fields. Businesses configure authorized self-profile fields without permitting generic identity/role/financial-state edits. Require explicit confirmation for interactive purchases/payments and consequential destructive/security actions; other confirmations follow policy. Show configured authorized own/company statuses, history, and receipts, excluding unrelated/internal data. Claim uniqueness/conflicts and channel contracts require design. See `ARCHITECTURE.md` section 4.43.

### 6.1 Flow overview

```mermaid
flowchart LR
  A[Auth Screen] --> J[Join Org / Discovery]
  A --> C[Create Org]
  J --> D[Org Join Detail]
  D --> P[Join Pending]
  C --> B[Create First Branch]
  B --> APP[Active App Context]
```

### 6.2 Screen A1 — Auth Screen

**Purpose:** Minimal first-touch authentication.

**Audience:** Unauthenticated user or signed-out user.

**Layout/content:**

- Full-screen dark branded surface with warm orange radial light and fine arc details.
- Canonical Dailio logo and the headline `SMART ATTENDANCE IS HERE` are the primary hero content.
- Supporting copy explains attendance, memberships, schedules, and operations in one platform.
- Exactly one main authentication action: **Continue with Google**.
- Minimal legal consent copy below the authentication action.
- No email/password form in the current release.

**Actions:**

- Continue with Google.
- Open Terms/Privacy only if required.

**Account selection and logout:**

- Every explicit Continue with Google attempt clears the previous Google account selection before opening interactive sign-in, so the user can select another account. Cancelling does not sign the previous account back in.
- App logout clears the Dailio session and Google's selected-account session. Provider or notification cleanup failure must not prevent local logout; the next explicit login retries the Google reset.
- Normal app startup restores a valid backend session without opening the Google account chooser.

**Backend behavior:**

- Verify Google token server-side.
- Upsert exactly one global user per provider subject.
- Do not create duplicate users on callback retry.
- Return available organization/branch memberships and states.

**States:** default, Google flow in progress, auth cancelled, network error, disabled-account state.

### 6.3 Screen A2 — Join Organization / Discovery Screen

**Purpose:** Find organizations to join.

**Audience:** Authenticated user without desired branch membership, or an existing user adding another organization.

**Layout/content:**

- Search field at top.
- Nearby/famous/recommended organizations based on coarse/current location when permission is available.
- Organization cards show: logo, organization name, category/type if configured, short address/locality, distance when available, joinability, branch count, and compact public metadata.
- Search results and recommendations are paginated/progressively loaded. Never hard-code a fixed number of organizations.
- Create Organization secondary action remains accessible.

**Search:** name, branch, locality, organization code if supported.

**Privacy:** Public discovery never reveals private member names, salaries, attendance, phone lists, or internal hierarchy.

**States:** location permission denied, no nearby organizations, no search results, network failure, loading.

### 6.4 Screen A3 — Organization Join Detail Screen

**Purpose:** Inspect an organization and select a branch to join.

**Layout/content:**

- Organization hero: logo, name, description, category, public contact, website/social link if configured.
- Public organization summary: branch count, broad member count only if organization allows it, established date if configured, operating status.
- **Members hierarchy preview:** only safe/public hierarchy information approved for discovery. Default is role/leadership summary rather than exposing all private members. Full hierarchy is visible only after membership/permission grants.
- Branch section with a card per joinable branch:
  - branch name
  - address/locality
  - open/closed/joinable status
  - contact
  - working/operating hours when available
  - available subscriptions/plans summary if public
  - distance if available
  - **Join this Branch** action
- Branch selection is explicit. A join request is branch-specific.

**Join action:** opens admission form/sheet if required, then creates one pending request per user + branch.

**States:** already member, already pending, rejected with retry allowed, branch not accepting requests, suspended/inactive organization.

### 6.5 Screen A4 — Create Organization Screen

**Purpose:** Explain organization creation and collect required organization data.

**Top informational section:**

- What an organization is in this product.
- Organization can contain multiple branches.
- Creator becomes protected owner.
- Owner can later configure roles, members, subscriptions, attendance, shifts, fees, and payroll.

**Form fields:**

- Organization name.
- Logo upload (canonical organization logo, separate from app logo).
- Organization type/category.
- Description/about.
- Primary contact name.
- Phone.
- Email.
- Website optional.
- Default timezone.
- Default currency (INR default for first release).
- Registered/general address optional depending on organization type.
- Organization code/slug if supported.

**Validation:** unique slug/code where applicable, normalized phone/email, supported timezone/currency.

**Create behavior:** create organization in DRAFT, create owner organization membership, then require first branch creation before organization becomes operational.

### 6.6 Screen A5 — Create Branch Screen

**Purpose:** Create the first or an additional branch.

**Form fields:**

- Branch name.
- Branch code optional/auto-generated.
- Address lines, locality, city, state, postal code, country.
- Map coordinates from location picker when used.
- Contact phone/email.
- Branch timezone, prefilled from organization/default/device but editable.
- Working days/hours optional.
- Branch status.
- Join requests enabled toggle.
- Attendance enabled toggle.
- Initial attendance defaults: punch/selfie/location/geofence requirements when relevant.
- Optional branch cover/photo.

**First branch transaction:**

- Validate organization ownership.
- Create branch.
- Seed protected system roles if not already available.
- Provision owner branch membership.
- Activate organization if minimum requirements are satisfied.
- Audit all changes.

### 6.7 Supporting auth/onboarding screens

#### Join Pending

- Organization and branch summary.
- Submitted time.
- Pending status.
- Optional cancel request if branch policy permits.
- Explanation that protected branch features remain unavailable until approval.

#### Join Rejected

- Rejected state.
- Reason only when sender chose to share it.
- Retry/reapply when policy allows.

#### Context Selector

- List organizations and branches the user can access.
- Clearly show role/status in each.
- Remember last valid context locally.
- Never let a client-selected context bypass backend membership checks.

---

## 7. Organization Management Module

The Organization module is the primary owner/admin configuration surface. It uses the same global design system and light theme.

### 7.1 Screen O1 — Settings Page

**Purpose:** Central entry point for organization and personal configuration.

**Cards/sections:**

1. **Profile Card**
   - avatar
   - member name
   - email/phone summary
   - current role(s)
   - branch
   - `Edit Profile`

2. **Organization Card**
   - organization logo/name
   - active branch summary
   - organization status
   - `Edit Organization`

3. **Roles & Permissions Card**
   - role count
   - short permission summary
   - `Configure Roles`

4. **Members Card**
   - active/pending/requested counts
   - hierarchy summary
   - `Manage Members`

5. **Subscriptions Card**
   - active subscription-plan count
   - branch availability summary
   - `Configure Subscriptions`
   - visible only to permissions that can configure plans/subscriptions.

6. **Shift Card**
   - active shift count
   - members unassigned count where useful
   - `Configure Shifts`

7. **Payroll Card**
   - salary-eligible employee count
   - current payroll status
   - `Payroll & Salary Structure`

8. Optional existing operational cards when permitted: Holidays, Leaves, Announcements, Reports/Audit.

9. **Logout**
   - visually separated from configuration cards.
   - confirmation optional depending on product behavior.

### 7.2 Screen O2 — Edit Profile Page

Organization profile changes are reflected throughout scoped app read models, including attendance, meals, payments, feeds, announcements and notification actor presentation. A shared API presentation layer applies only fields already selected by the authorized endpoint; it preserves immutable snapshots and user-authored JSON. Saving a member profile invalidates cached read models and refreshes mounted main tabs. Older in-flight cache refreshes must not restore a pre-edit identity. Global authentication identity and other organizations remain separate.

Owners and operators with `ORG_UPDATE` plus branch-wide member-update permission may use **Edit profile** in the member popup in place of Copy link. Organization-wide authorization is required because these profile fields are shared across the organization's branches. The same editor loads the selected member and edits name, phone and photo in an organization-scoped profile override. Global Google identity and other organizations' profiles are unaffected. Member list/detail/search and popup reads use these overrides. Notification preferences remain self-only. Legacy `MEMBER_UPDATE_ALL`/`MEMBER_UPDATE` permissions remain supported alongside `MEMBER_UPDATE_BRANCH`.

**Purpose:** Update the current user's organization/member profile fields.

**Fields:**

- profile photo
- full name
- phone
- optional personal/contact fields configured by organization
- emergency contact if organization uses it
- address fields if collected
- member-facing notes that are self-editable

**Read-only:** membership number, branch, protected role assignments, manager, salary structure, join date unless specific permission allows editing through admin surfaces.

**Actions:** Save changes, discard changes.

**Security:** a member editing their own profile cannot self-assign a role, shift, subscription, manager, salary eligibility, or salary amount.

### 7.3 Screen O3 — Edit Organization Page

**Purpose:** Edit organization-level identity/configuration and browse/edit branches.

**Organization form section:**

- organization name
- logo
- type/category
- description
- primary contact
- phone/email
- website
- default timezone
- default currency
- address/general metadata
- active/archive controls subject to permission

**Middle tab bar: Branches**

- one tab per branch when branch count is small enough
- for many branches, use horizontally scrollable tabs or branch selector
- each tab loads the branch page/form below
- `+ Create Branch` action when permitted

### 7.4 Screen O4 — Branch Detail/Edit Page

This is the branch page shown inside/after the branch tab selection from Edit Organization.

**Fields/data:**

- branch name/code
- address/map
- contact
- timezone
- status
- working hours
- join request enabled
- member/admission defaults
- attendance config summary
- active plans/subscriptions summary
- shift summary
- payroll enabled/config summary if applicable
- branch ownership/admin summary

**Actions:** Edit/save, archive branch, open attendance policy, open branch members, open branch-specific subscriptions/shifts/payroll where permitted.

**Rule:** archive rather than hard-delete when operational/financial/payroll/attendance history exists.

### 7.5 Screen O5 — Roles & Permissions Page

**Primary interaction:** tabs for roles. Each role tab displays the permission groups and toggles for that role.

**Role tab content:**

- role name
- role description
- role scope (organization reusable or branch-local if supported)
- protected/system badge
- assigned member count
- grouped permission toggles
- data-scope selector when permission supports SELF / TEAM / BRANCH / ORGANIZATION

**Permission groups:**

- Organization & Branch
- Members & Admissions
- Roles & Permissions
- Attendance
- Shift/Leave/Holiday
- Subscription/Fees
- Payroll/Salary
- Announcements
- Reports/Audit

**Actions:** create role, rename custom role, clone role, edit permission toggles, delete custom unused role, assign role from Members screen.

**Invariants:**

- `OWNER` cannot lose protected full-access invariant.
- System role keys cannot be deleted.
- Organization must retain at least one active owner.
- Permission changes are audited and refresh affected sessions/context promptly.

### 7.6 Screen O6 — Members Page

**Purpose:** View and manage all people in the active organization/branch according to permission.

**Primary tabs:**

- role-based tabs such as All, Owner, Admin, Employee, Member, plus custom roles where useful
- status tabs/segments for **Joined/Active**, **Requested/Pending**, Suspended/Inactive when applicable

The exact visual implementation may combine role and status without creating an unreadable forest of tabs. One dimension can be a primary tab bar and the other a segmented filter.

**Member card:**

- avatar
- name
- membership number
- role(s)
- branch
- reporting manager
- direct report count when relevant
- shift
- subscription status
- employee/salary eligibility badge
- attendance/current-presence summary when permitted
- `Configure Member`

**Hierarchy view:**

- toggle between list and hierarchy/tree view when useful
- owner/top members appear at roots
- expandable manager nodes
- hierarchy is based on explicit manager relation, not role name

**Requested member card:** applicant name, requested branch, requested time, admission data summary, evidence/docs if collected, approve/reject actions when permitted.

### 7.7 Screen O7 — Configure Member Page

**Purpose:** Administrative configuration of one branch member.

**Sections:**

1. Member/profile summary.
2. Membership status: active/suspended/inactive.
3. Branch assignment/history when cross-branch movement is supported.
4. Assign one or more roles.
5. Assign reporting manager / change hierarchy parent.
6. **Assign Shift.**
7. **Assign Subscription.**
8. **Employee eligible for salary?** toggle/state.
9. If salary eligible: **Configure Salary Structure** action leading to Salary Structure Form Page.
10. Attendance/permission-sensitive admin notes where supported.

**Validations:**

- manager must be valid and cycle-free
- role assignment must be within compatible scope
- shift belongs to branch
- subscription is valid for branch/member
- salary structure cannot be configured unless salary eligibility is enabled
- cannot remove the final owner or create an ownerless organization

---

## 8. Subscription Configuration Module

### 8.1 Screen S1 — Subscription Configuration Page

**Purpose:** Owner/admin defines reusable subscriptions/plans available to customers/members.

**Primary tab bar:** one tab per subscription plan. Include `+ Add Subscription` when permitted.

**Each subscription tab contains an editable form:**

- name
- description
- active/inactive
- applicable branches
- duration type/value
- base amount
- currency
- joining fee optional
- tax metadata optional
- discount metadata optional
- grace days
- benefits/limits structured fields when actually used
- renewal rules
- public visibility in organization discovery optional
- sort/order display optional

**Actions:** save, duplicate, deactivate/archive, add new.

**Historical rule:** editing a plan never mutates commercial terms already snapshotted into existing subscriptions.

### 8.2 Plan and subscription distinction

- Plan = reusable template configured here.
- Subscription = one assigned instance for one member with start/end dates and agreed price snapshot.
- Renewals create a new subscription or linked renewal record; history is never erased.
- Overlap is denied by default except non-overlapping future renewal.

---

## 9. Shift Configuration Module

### 9.1 Screen SH1 — Shift Page

**Primary tab bar:** one tab per configured shift, plus `+ Add Shift`.

**Each shift tab form:**

- shift name
- start local time
- end local time
- overnight indicator derived when end crosses date boundary
- break policy/duration
- weekly work pattern
- effective start/end dates optional
- early arrival allowance
- late grace
- early-leave threshold
- minimum/expected duration
- active/inactive
- branch assignment/scope

**Assignment:** members receive effective shift assignment from Configure Member or bulk assignment tools.

**History rule:** changing a shift does not rewrite historical attendance. Attendance stores the effective shift snapshot used at that time.

---

## 10. Attendance Module

### 10.1 Screen AT1 — Self Attendance Page

**Purpose:** Main self punch and live session screen.

**Hero/interaction area:**

- current date and live time
- large but restrained fingerprint/punch affordance
- state-aware CTA: `Clock In` or `Clock Out`
- clear session state

**When not clocked in:**

- scheduled shift
- allowed clock-in window/status
- evidence that will be required: selfie, location, confirmation
- branch name
- attendance policy summary

**When currently clocked in:**

- ongoing worked duration timer
- clock-in time
- clock-in method/evidence badges
- selfie captured indicator
- location verified indicator/geofence status
- shift status and late/on-time result
- branch
- device/session info only when useful
- next action: Clock Out

**Activity timeline:**

- session opened
- selfie captured
- location verified
- clock-in confirmed
- breaks/events if feature exists
- clock-out when completed
- correction/status events where user may see them

**Punch flow:** gather required evidence according to effective policy, then submit idempotent command. UI becomes confirmed only after server success.

### 10.2 Screen AT2 — Self Attendance Record Page

**Primary tabs:**

- This Week
- This Month
- Custom

**Custom tab:** filter button/date range selector.

**Summary area:** present days, late days, absent/leave/holiday as applicable, total worked duration, expected duration where known.

**Daily record card:**

- date/work day
- status
- shift
- in/out times
- worked duration
- late/early minutes
- evidence indicators
- correction indicator

**Expanded/detail timeline:** full allowed activity timeline for that day/session.

### 10.3 Screen AT3 — All Attendance Record Page

**Audience:** owner/admin/manager only with appropriate scope.

**Primary tabs:** role-based/member-group tabs appropriate to current branch. Tabs are permission-aware.

**Global filter:** top-right filter button applies to the whole screen. Filters may include:

- date/date range
- role
- manager/team
- member
- shift
- attendance status
- evidence issue
- currently open/closed

**Record cards:** member identity, date, in/out, duration, status, shift, evidence badges, hierarchy/role summary where useful.

**Tap:** Attendance Detail.

### 10.4 Screen AT4 — Ongoing Activity Page

**Purpose:** Visually compelling live view of members currently present/clocked in.

**UI:**

- live count and last refresh time
- optional summary metrics: on-time, late, overtime threshold, evidence issue
- interactive grid/list of active member cards
- avatar, name, role, manager/team, shift, clock-in time, elapsed duration, status
- subtle progress/time visualization, not a casino dashboard
- quick filters by role/team/shift
- tap member to open current Attendance Detail

**Refresh:** server polling/realtime event model according to existing stack. Must remain branch-scoped.

### 10.5 Screen AT5 — Attendance Detail Page

**Data:**

- member summary
- logical work date
- branch/timezone
- assigned shift snapshot
- clock-in/out server and captured times
- worked duration
- derived status
- late/early data
- evidence details allowed by permission
- map/location summary when authorized
- selfie viewer when authorized
- device metadata when authorized
- activity timeline
- correction history/audit references

**Admin actions:** correct attendance, close missing session, void/manual record only with explicit permission and reason.

### 10.6 Screen AT6 — Attendance Correction Form

- original values shown read-only
- corrected in/out/status fields as allowed
- reason mandatory
- actor and timestamp recorded
- original evidence remains immutable
- confirmation required

### 10.7 Attendance policy

Multiple attendance policies will be managed centrally in Settings and assigned to people through a branch default, role assignment, or direct member assignment. Attendance policy applies to every active branch member, whether employee, staff, manager, or customer/member; employee status is not a prerequisite.

**Policy precedence:** a direct member policy override wins over the member's effective role policy, which wins over the branch default. If a person has multiple compatible role assignments, the explicitly selected/effective role policy must be deterministic and shown to the user. Every policy assignment has an effective version/date, and each attendance session snapshots the resolved policy used.

- `punch_required`
- selfie required on clock-in and/or clock-out
- location required on clock-in and/or clock-out
- geofence enabled, center, radius, acceptable accuracy
- shift enforcement enabled
- early-arrival allowance
- late grace
- minimum session duration
- maximum open-session duration
- manual record allowance
- offline capture allowance
- evidence retention policy
- policy version and effective date

Attendance session stores the policy version used.

### 10.8 Attendance business rules

- Missing-clock-out reminders apply only to active branch memberships with an open session and no clock-out timestamp beyond a finite, positive snapshotted maximum. Revalidate the recipient, organization, branch and session before inbox creation and every external delivery/retry; resolved or inactive targets are skipped. Preserve historical attendance and notification records.

- One open session per branch membership unless a later multi-session mode is explicitly added.
- Server timestamp is authoritative; client captured time is diagnostic/offline metadata.
- Required GPS must be fresh and accurate enough; missing required evidence is rejected.
- Selfie evidence is live capture by default; gallery upload disabled.
- Duplicate clock-in/out uses idempotency key and returns original result or conflict safely.
- Overnight shift attendance belongs to the shift's logical work date.
- Attendance correction appends corrected values and audit metadata rather than overwriting original evidence.
- Approved leave/holiday/attendance precedence must be deterministic.

### 10.9 Attendance statuses

`PRESENT`, `LATE`, `LEFT_EARLY`, `HALF_DAY`, `ABSENT`, `ON_LEAVE`, `HOLIDAY`, `WEEK_OFF`, `INCOMPLETE`, `MANUAL`, `VOID`.

---

## 11. Payroll and Salary Module

Payroll is current scope and is branch/employee-aware.

### 11.1 Salary eligibility

- A member may be marked `employee`/staff without necessarily being salary-eligible.
- Configure Member contains **Employee eligible for salary**.
- Salary structure actions are hidden/disabled until eligibility is enabled.
- Disabling salary eligibility must not delete past salary structures or payslips.

### 11.2 Screen P1 — Payroll Page

**Primary tab bar:**

1. **Payroll**
2. **Salary Structure**

#### Payroll tab — secondary tabs

- This Month
- Last Month
- Custom

**Payroll content:**

- period summary
- payroll run status
- salary-eligible employee count
- generated/draft/finalized/paid counts
- total gross, deductions, net pay
- payslip cards for each employee
- generate payroll action when permitted
- finalize/approve/pay actions subject to defined workflow and permission

**Payslip card:** employee, role, pay period, gross, deduction, net, status, attendance/payable-days summary.

#### Salary Structure tab — secondary tabs

Role-based tabs. Each tab displays salary-eligible employee cards for that role.

**Employee salary card:**

- employee name/avatar
- role
- branch
- effective salary structure date
- base/gross summary
- recurring earnings/deductions summary
- current shift
- `Edit Salary Structure`

### 11.3 Screen P2 — Salary Structure Form Page

Opened from Configure Member or Salary Structure employee card.

**Fields/sections:**

- employee summary, role, branch
- effective-from date
- pay frequency (monthly default)
- base/basic pay
- earnings components, each with name/type/value
- deductions components, each with name/type/value
- fixed or percentage calculation mode where supported
- attendance/payable-day rules
- overtime component/rule only if product enables it
- unpaid leave/absence effect
- notes
- status active/inactive

**Rules:**

- effective-dated versions; editing creates/updates future/current version safely without rewriting finalized historical payslips.
- monetary components use minor units.
- structure must belong to salary-eligible employee.
- percentage components must define valid base.
- total/net preview shown before save.

### 11.4 Screen P3 — Payroll Period / Detail Page

**Purpose:** Inspect one payroll run/pay period and all payslips.

**Data:**

- branch and pay period
- run status
- generated by/time
- salary structure version snapshot references
- attendance input summary
- total gross/deductions/net
- warning count
- payslip list

**Actions:** regenerate draft before finalization, resolve warnings, approve/finalize, mark payment where supported, export authorized report.

### 11.5 Screen P4 — Payslip Detail Page

**Data:**

- organization/branch identity
- employee name/member number/role
- pay period
- salary structure effective version
- payable days, present/leave/absence data used
- earnings line items
- deductions line items
- gross
- total deductions
- net pay
- payment status/method/reference if tracked
- generated/finalized timestamps
- revision reference if corrected

**Actions:** view/download/share according to implementation, mark paid or correct only through approved payroll workflow, never edit finalized line items in place.

### 11.6 Suggested payroll lifecycle

`DRAFT → GENERATED → REVIEWED/APPROVED → FINALIZED → PAID`

A branch may simplify intermediate states, but finalized history is immutable. Corrections produce a revision/adjustment rather than mutating an issued payslip.

### 11.7 Payroll attendance interaction

**DEFAULT:** payroll may consume attendance/shift/leave summaries to calculate payable days, but the exact salary formula is organization-configurable. The payroll engine must snapshot the inputs used so later attendance correction does not silently change a finalized payslip.

---

## 12. Fees and Member Subscription Purchase Module

### 12.1 Screen F1 — Fees Page

**Primary tabs:**

- This Month
- Last Month
- Custom

**Secondary tabs inside each period:**

1. **Paid**
2. **Requested**
3. **Pending**

A global filter may further filter branch/member/plan/payment method/status.

#### Paid

Shows confirmed fee/subscription payments relevant to the selected period.

A payment can appear for the selected month even when paid earlier if the associated subscription coverage applies to that month. Display both payment date and subscription coverage dates so the meaning is unambiguous.

**Card data:**

- member
- subscription/plan
- coverage dates
- payment date
- amount
- payment method
- receipt/status
- evidence badge if manual evidence was used
- balance after payment when useful

#### Requested

Shows member-submitted payment requests with evidence that are awaiting review/confirmation.

**Card data:** member, selected subscription, claimed amount, submitted time, payment method/reference, evidence thumbnail/attachment indicator, review status.

**Admin actions:** open evidence, approve/confirm, reject with reason, request more information if feature exists.

A `REQUESTED` payment is never counted as paid until confirmed.

#### Pending

Shows members who should renew/pay but do not have valid subscription coverage for the relevant period.

**DEFAULT derivation:** active branch members who have recent/ongoing attendance or active membership status, but no valid renewed subscription covering the period. The UI should explain why each member is considered pending.

**Card data:** member, last subscription, expiry date, current activity/attendance indicator, amount due when determinable, quick reminder/action.

### 12.2 Screen F2 — Buy Subscription Page

**Audience:** member purchasing/requesting a subscription for self, or authorized staff assigning/purchasing for a member.

**Card-based flow:**

1. Select subscription plan.
2. Show plan price, duration, branch availability, description/benefits.
3. Confirm start date and calculated coverage/end date.
4. Show amount/discount/fees.
5. Choose supported payment method.
6. Add payment evidence when manual/offline payment requires it:
   - image/document
   - reference/transaction ID
   - optional note
7. Review card.
8. Submit.

**Result:**

- gateway payment becomes confirmed only after authoritative success/webhook.
- manual evidence payment becomes `REQUESTED` until authorized review confirms it.
- subscription activation rules depend on payment/organization policy and must be explicit.

### 12.3 Screen F3 — Fee/Payment Detail

- member
- charge/subscription
- amount due/paid
- allocations
- payment request/evidence history
- confirmed payment data
- receipt
- reversals/refunds/adjustments
- audit-visible actions according to permission

### 12.4 Screen F4 — Payment Evidence Viewer/Review

- safe evidence preview
- claimed amount/reference
- submitter/time
- linked subscription/charge
- approve/confirm
- reject with mandatory reason
- audit record

### 12.5 Financial rules

**Target configuration decision (2026-12-07):** Owners and representatives configure which available finance capabilities a Business uses; do not impose one uniform choice between full accounting and a smaller invoicing/payment/expense/balance experience. Support both manual payment recording and online gateways with configurable enablement and workflows. This confirms configuration authority and both payment mechanisms, not a complete accounting or statutory-compliance specification. Financial invariants remain mandatory. See `ARCHITECTURE.md` section 4.16.

- Subscription assignment snapshots plan price/terms.
- Generate charges and append-only ledger entries.
- Partial payments are supported.
- Payment amount must be positive.
- Failed/pending/requested payment is not paid.
- Gateway webhook is authoritative for async gateway completion and must be signature-verified/idempotent.
- Never edit a posted ledger entry. Reverse with a linked compensating entry.
- Refund/void requires special permission and audit.
- Receipt number must be unique within selected organization/branch numbering policy.

### 12.6 Partial settlement, dues, and negotiated concessions

- A member may submit a payment request for any positive amount up to the current server-calculated subscription balance. A pending request is not paid; only confirmed payment posts a payment and receipt.
- Show original charge, confirmed cash paid, owner-approved waiver, and remaining due separately. A zero due is derived from immutable ledger entries; it is not a client-editable `resolved` toggle. A concession is never reported as cash collected.
- An authorized `PAYMENT_WAIVE` actor records a negotiated concession with amount, mandatory reason, approver, audit event, and an immutable `SETTLEMENT_WAIVER` credit linked to the subscription. The waiver cannot exceed the current due and must be idempotent. The original plan price and subscription snapshot remain unchanged.
- An authorized `PAYMENT_WAIVE` actor may reverse a mistaken waiver only by posting a linked, reasoned `VOID_REVERSAL` debit and audit event. The original waiver remains visible; fee views show the net waiver and a zero balance cleared by concession as `SETTLED` rather than cash `PAID`.
- A partial payment leaves the rest due until another confirmed payment or a separate explicit waiver. The next month's plan price is unaffected.

### 12.7 Food-service meal tracking

- Organization owners or authorized organization managers may change the organization type from Organization Settings. Changing to `FOOD_SERVICE` enables the meal-management surfaces for the active context after the saved server value is refreshed; changing away hides those surfaces without deleting meal configuration or history.
- `FOOD_SERVICE` organizations may configure branch-local meal slots (for example breakfast, lunch, dinner) and attach per-day serving limits to plans. No meal slots or entitlements are silently created for existing organizations.
- New subscriptions snapshot the plan's branch-specific meal entitlements. Later plan edits affect future subscriptions only. Existing subscriptions without a meal entitlement are not automatically granted one.
- A staff member with `MEAL_SERVE` confirms a serving for an active branch member. The server checks the active subscription, snapshotted entitlement, branch-local serving date and slot window, and daily limit. Unpaid due is visible but does not itself block a meal after the subscription is active.
- `MEAL_SERVE` permits member search and current eligibility checks needed to serve, but does not alone grant the branch's historical serving register.
- Each confirmed serving is branch/organization scoped, timestamped by the server, associated with the member, subscription and slot, and idempotent. An authorized `MEAL_VOID` actor may void it only with a reason and audit history; the record is not deleted.
- Members see only their own serving history; `MEAL_READ_BRANCH` permits the branch register. Slot/entitlement configuration requires `MEAL_MANAGE`.
- The register includes a branch-timezone 30-day count per meal slot and supports member-scoped filtering. Summary counts exclude voided servings and never expose other members to a self-only viewer.
- A `MEAL_ATTENDANCE` permanent QR invite may be printed at the branch counter. An authenticated person scans it; if they are not an active member of another organization, the QR fast-join path automatically activates them for the branch before they select one configured meal slot. The server records the idempotent serving after applying the normal entitlement, window, and daily-limit rules. An active member of another organization receives a clear conflict instead of cross-organization admission.
- Meal operations use compact profile-aligned fields and geometry-matched loading states. Settings exposes configuration only to meal operators; the branch Attendance screen exposes a secondary `Attendance` / `Meal attendance` switch, with small per-slot marked/unmarked indicators and a 30-day frequency badge.

---

## 13. Members, Admissions and Hierarchy Domain

**Target relationship decision (2026-12-07):** A person may simultaneously be staff, customer, and supplier within one Business, without separate authenticated accounts for each capacity. Business relationship data and access roles are distinct; relationship presence alone does not grant privileged access. Exact record structures and unclaimed-party handling remain open. See `ARCHITECTURE.md` section 4.15.

**Confirmed customer/supplier types (2026-12-07):** Customers and suppliers may be individuals or companies. A company relationship record does not automatically create a Business tenant or authenticated user. Company contact-person relationships and authority to act for a company remain to be designed.

**Confirmed company contacts (2026-12-07):** Support multiple contact people with separate permissions for each company customer/supplier. Contact association, verification, and authority to act on behalf of a company require explicit rules; do not equate a contact record with unrestricted company access.

**Confirmed target staff onboarding (2026-12-07):** Support owner invitations and staff self-requests requiring approval. Requests do not grant staff permissions before approval. Identity checks, approval rights, duplicate handling, and initial role assignment remain open.

**Confirmed target relationship lifecycle (2026-12-07):** Manage staff/customer/supplier statuses independently and reuse canonical Business records when adding capacities. Support an authorized Business-wide block preventing new access/QR auto-reactivation, without cross-business effects or automatic cancellation of existing work. Preserve protected ownership. Staff/ownership invitations are configured single-use/revocable/expiring grants separate from permanent QR navigation; accepted access uses distinct lifecycle commands. Ownership transfer requires incoming-owner acceptance before outgoing removal and must retain an active owner. Audit and notify affected owners of critical ownership/access changes through configured push/email. Exact state/permission/expiry/conflict contracts remain open. See `ARCHITECTURE.md` section 4.47.

### 13.1 Member lifecycle

`PENDING_REQUEST → ACTIVE → SUSPENDED | INACTIVE`

Join request lifecycle:

`PENDING → APPROVED | REJECTED | CANCELLED`

### 13.2 Join approval transaction

On approval:

1. Lock pending request to prevent double processing.
2. Create/reuse organization membership.
3. Create active branch membership.
4. Assign configured default member role.
5. Generate branch-unique membership number.
6. Set manager relation if admission workflow selected one.
7. Optionally assign shift.
8. Optionally assign subscription and opening charge.
9. Mark request approved.
10. Write audit and notification events.
11. Refresh effective context immediately.

### 13.3 Assisted admission/invitation

Authorized staff may create an unclaimed organization membership/invitation for someone who has not installed the app. Later verified sign-in claims that profile. Do not create duplicate permanent global users.

### 13.4 Member detail information

A complete member detail view or API may include, permission permitting:

- profile/contact
- organization/branch membership history
- member number
- status
- roles/permissions summary
- manager and reporting path
- direct/indirect reports
- shift
- attendance summary/history
- subscriptions and fee balance/history
- salary eligibility
- salary structure/payslip access according to permission
- leaves
- notes
- audit-visible administrative actions

---

## 14. Leave, Holiday and Workforce Rules

### 14.1 Leave

Lifecycle: `PENDING → APPROVED | REJECTED | CANCELLED`.

- Member creates leave for self unless granted admin/team permission.
- Approver scope follows permission + reporting/branch scope.
- Approval/rejection records actor, time, and optional note.
- Overlapping duplicate leave is rejected or explicitly resolved.
- Cancelling approved leave after attendance/payroll usage requires an explicit resolution path.

### 14.2 Holidays

- Holiday has local date, name, organization/branch scope, optional recurrence metadata.
- Branch-specific exception overrides organization-wide calendar.
- Payroll and attendance must use the same resolved work-calendar snapshot for historical calculations.

### 14.3 Shift assignment

- Shift may be assigned directly to member or through a role/bulk operation, but effective member-level assignment must be resolvable.
- Changes are effective-dated when historical accuracy matters.

---

## 15. Announcements, Notifications, Reports and Audit

### 15.1 Announcements

Statuses: `DRAFT`, `SCHEDULED`, `PUBLISHED`, `EXPIRED`, `CANCELLED`.

Audience:

- all active branch members
- selected roles
- selected reporting team/subtree when supported
- selected members
- organization-wide audience when authorized

Store recipient snapshot at publication so later hierarchy/role changes do not rewrite historical audience.

Published announcements expose an Instagram-like, tenant-scoped feed. Announcement content is stored as validated JSON blocks (text marks, headings, quotes, dividers, images, and slides) while private media is stored by an authenticated storage key. Members can react, comment, and reply to comments; comments are soft-deleted and retry-safe. Announcement media URLs are short-lived and are issued only after the viewer is authorized for the parent announcement. The mobile shell exposes Announcements as its first primary destination, and announcement notifications deep-link to that feed/detail route.

Private feeds live inside the Announcements destination as internal tabs: `Announcement`, then each participant-scoped feed, followed by a permission-aware add action. A feed stores its name, active member participants, whether participants may post, an optional post timeout in minutes, a disbanded state, and a report threshold. Owners or members with the feed-management permissions create and manage feeds; members only see feeds for which they have an active participant record. The creator is always included as a participant. When participant posting is disabled, only feed managers may post; when enabled, active participants may post. Feed posts, reactions, threaded comments/replies, read receipts, and reports are all organization/branch scoped. Posts past their timeout are hidden from normal readers, and reaching the report threshold hides the post for moderation without automatically disbanding the feed. Feed notifications use the central in-app/push/email service and feed lists/posts use the JSON-file stale-while-refresh cache.

### 15.2 Notifications

**Target channel decision (2026-12-07):** Support app push and email. WhatsApp and SMS are not selected for the redesigned platform's scope. Customer invitation emails use this email channel; event coverage, preferences, delivery policies, and customer browser-push support remain open. This supersedes earlier email-as-future wording for the target architecture.

Generate events for at least:

- join request submitted/approved/rejected
- invitation created/expiring
- role/critical membership change where useful
- announcement published
- subscription assigned/expiring/expired/renewed
- fee/payment request submitted/approved/rejected
- payment received/failed and receipt generated
- shift assignment/change
- leave submitted/approved/rejected
- attendance anomaly/missing clock-out
- payroll generated/finalized/paid and payslip available

### 15.3 Reports

**Confirmed target report authoring (2026-12-07):** Owners and representatives may create custom dashboards and reports from permitted module data using no-code configuration. Report execution, aggregates, relationships, field access, and exports must respect the viewer's effective Business-scoped authorization. Supported metrics, views, sharing, and performance limits remain open. See `ARCHITECTURE.md` section 4.22.

**Target data portability requirement (2026-12-07):** Support Excel/CSV import and export across all applicable data surfaces, including custom records where relevant. Enforce Business and field/record authorization, input validation, sensitive-data protections, and immutable-history rules. This does not permit generic overwriting of posted financial or audit records. Formats, mapping, preview, duplication/retry handling, and bulk execution contracts remain open. See `ARCHITECTURE.md` section 4.18.

At minimum:

**Attendance:** present/late/absent/on-leave, currently clocked in, average duration, missing clock-outs/evidence failures.

**Members:** active/pending/suspended/inactive, new admissions, members by role/plan/manager.

**Fees:** collected, requested, outstanding, overdue, refunded, adjusted, expiring subscriptions, collection by method/plan.

**Payroll:** salary-eligible count, total gross/deductions/net by period, payroll status counts, unpaid payslips, variance from previous period where useful.

Every dashboard/report discloses selected organization, branch, date range/pay period, timezone, and last refresh time.

### 15.4 Audit log

**Confirmed target coverage (2026-12-07):** Every module, including custom modules, maintains record change history identifying who changed what and when. Preserve Business and permission scope, immutable audit history, and sensitive-field protections. Normal deletion archives records with an authorized restore option and preserves history. Restoration must respect dependencies, uniqueness, and domain invariants; it does not undo financial postings or completed operations. Audit representation/retention and archive/restore validation require design. See `ARCHITECTURE.md` section 4.27.

Audit at least:

- organization/branch create/update/archive
- role/permission/assignment changes
- manager hierarchy changes
- join approval/rejection and member status changes
- shift assignment/policy changes
- attendance corrections/manual/voids/policy changes
- plan/subscription/payment/evidence/fine/refund/void/adjustment operations
- salary eligibility changes
- salary structure create/update/effective-date changes
- payroll generation/finalization/revision/payment status changes
- announcement publication/deletion
- sensitive exports

Audit entry includes actor, organization, branch, action, target type/ID, timestamp, request ID, safe before/after diff, source and reason when required.

---

## 16. Authorization Model

**Target approval and support controls (QF-062/065):** Published workflows may exclude the initiator from approval. Enforce the rule through assignment, claim, delegation, reassignment and approval, including represented-party actions; surface ineligible routing. Support begins with authorized redacted diagnostics. Operational-data support access is deferred and would require a separately approved, purpose-scoped grant. Representative configuration and identity recovery remain distinct authorities. See `ARCHITECTURE.md` sections 13.5–13.6.

**Target architecture extension (2026-12-07):** The redesigned Business-scoped platform supports custom roles and extensively uses both RBAC and ABAC. RBAC supplies role-derived permissions; ABAC evaluates applicable authoritative attributes and policy conditions. Both business owners and platform representatives may configure access policies, including advanced rules. Server-side enforcement and business isolation remain mandatory. Policy-author authorization and delegation limits, supported attributes, grant/condition composition, deny/allow precedence, and policy implementation remain open; the legacy catalog and evaluation sequence below are not a complete target authorization specification. See `ARCHITECTURE.md` section 4.7.

**Confirmed target OWNER invariant (2026-12-07):** OWNER has `ALL` permitted in both RBAC and ABAC within the owned Business. Ordinary configurable access policies cannot reduce this full business access. This grants no cross-business or platform-internal access and does not bypass domain invariants, immutable history, or publication gates. Ownership assignment/removal safeguards and exact policy representation remain to be specified.

**Confirmed policy precedence and field controls (2026-12-07):** ABAC denial overrides RBAC allowance except for OWNER's business-scoped `ALL`. Support field-level visibility and read-only/editable permissions with server enforcement across applicable read/write, import/export, customer, and automation surfaces. Deny without an explicit applicable grant, except OWNER `ALL`. Permission changes take effect immediately for new work, including for existing sessions; active workflows finish under original permissions even if their initiating account is disabled or loses access. Cached authorization or UI must not preserve revoked access to new or unrelated work. Snapshot representation, ABAC attribute semantics, human handoff, and remaining policy combinations require design. Retained workflow authorization does not bypass Business isolation or domain validation.

### 16.1 Permission naming

Use stable uppercase codes. Prefer `RESOURCE_ACTION_SCOPE` where scope is meaningful.

Scopes:

- `SELF`
- `TEAM` — actor's reporting subtree
- `BRANCH`
- `ORGANIZATION`

Not every permission requires every scope.

### 16.2 Core permission catalog

#### Organization and branch

- `ORG_READ`
- `ORG_UPDATE`
- `ORG_ARCHIVE`
- `BRANCH_READ`
- `BRANCH_CREATE`
- `BRANCH_UPDATE`
- `BRANCH_ARCHIVE`
- `BRANCH_SETTINGS_UPDATE`

#### Roles and hierarchy

- `ROLE_READ`
- `ROLE_CREATE`
- `ROLE_UPDATE`
- `ROLE_DELETE`
- `ROLE_ASSIGN`
- `HIERARCHY_READ_TEAM`
- `HIERARCHY_READ_BRANCH`
- `HIERARCHY_MANAGE`

#### Members/admissions

- `MEMBER_READ_SELF`
- `MEMBER_READ_TEAM`
- `MEMBER_READ_BRANCH`
- `MEMBER_READ_ORGANIZATION`
- `MEMBER_CREATE`
- `MEMBER_UPDATE_SELF`
- `MEMBER_UPDATE_TEAM`
- `MEMBER_UPDATE_BRANCH`
- `MEMBER_SUSPEND`
- `MEMBER_DEACTIVATE`
- `JOIN_REQUEST_READ`
- `JOIN_REQUEST_APPROVE`
- `JOIN_REQUEST_REJECT`

#### Attendance

- `ATTENDANCE_READ_SELF`
- `ATTENDANCE_READ_TEAM`
- `ATTENDANCE_READ_BRANCH`
- `ATTENDANCE_READ_ALL`
- `ATTENDANCE_CREATE_SELF`
- `ATTENDANCE_CREATE_ALL`
- `ATTENDANCE_UPDATE`
- `ATTENDANCE_CORRECT`
- `ATTENDANCE_VOID`
- `ATTENDANCE_DELETE`
- `ATTENDANCE_EXPORT`
- `ATTENDANCE_POLICY_READ`
- `ATTENDANCE_POLICY_ASSIGN`
- `ATTENDANCE_POLICY_MANAGE`
- `ATTENDANCE_EVIDENCE_READ_SELF`
- `ATTENDANCE_EVIDENCE_READ_ALL`

#### Workforce

- `SHIFT_READ_SELF`
- `SHIFT_READ_TEAM`
- `SHIFT_READ_BRANCH`
- `SHIFT_MANAGE`
- `LEAVE_READ_SELF`
- `LEAVE_READ_TEAM`
- `LEAVE_READ_BRANCH`
- `LEAVE_CREATE_SELF`
- `LEAVE_MANAGE`
- `HOLIDAY_READ`
- `HOLIDAY_MANAGE`

#### Subscription and fees

- `PLAN_READ`
- `PLAN_MANAGE`
- `SUBSCRIPTION_READ_SELF`
- `SUBSCRIPTION_READ_TEAM`
- `SUBSCRIPTION_READ_BRANCH`
- `SUBSCRIPTION_CREATE`
- `SUBSCRIPTION_UPDATE`
- `SUBSCRIPTION_CANCEL`
- `PAYMENT_READ_SELF`
- `PAYMENT_READ_TEAM`
- `PAYMENT_READ_BRANCH`
- `PAYMENT_CREATE`
- `PAYMENT_REQUEST_REVIEW`
- `PAYMENT_EVIDENCE_READ`
- `PAYMENT_REFUND`
- `PAYMENT_VOID`
- `PAYMENT_WAIVE`
- `MEAL_READ_SELF`
- `MEAL_READ_BRANCH`
- `MEAL_SERVE`
- `MEAL_VOID`
- `MEAL_MANAGE`
- `FINE_READ_SELF`
- `FINE_READ_BRANCH`
- `FINE_MANAGE`
- `REMINDER_READ_SELF`
- `REMINDER_READ_BRANCH`
- `REMINDER_MANAGE`

#### Payroll and salary

- `SALARY_ELIGIBILITY_MANAGE`
- `SALARY_STRUCTURE_READ_SELF`
- `SALARY_STRUCTURE_READ_TEAM`
- `SALARY_STRUCTURE_READ_BRANCH`
- `SALARY_STRUCTURE_MANAGE`
- `PAYROLL_READ_SELF`
- `PAYROLL_READ_TEAM`
- `PAYROLL_READ_BRANCH`
- `PAYROLL_GENERATE`
- `PAYROLL_APPROVE`
- `PAYROLL_FINALIZE`
- `PAYROLL_MARK_PAID`
- `PAYROLL_EXPORT`

#### Communication/reporting/audit

- `ANNOUNCEMENT_READ`
- `ANNOUNCEMENT_CREATE`
- `ANNOUNCEMENT_UPDATE`
- `ANNOUNCEMENT_DELETE`
- `FEED_READ`
- `FEED_CREATE`
- `FEED_UPDATE`
- `FEED_DISBAND`
- `FEED_PARTICIPANT_MANAGE`
- `FEED_POST`
- `FEED_REACT`
- `FEED_COMMENT`
- `FEED_REPORT`
- `FEED_MODERATE`
- `REPORT_READ`
- `REPORT_EXPORT`
- `AUDIT_READ`

### 16.3 Seed roles

| System key | Display | Protected | Default behavior |
| --- | --- | --- | --- |
| `OWNER` | Owner | Yes | Trusted full organization access; assignment protected. |
| `ADMIN` | Admin | Role key protected; permissions configurable by owner | Broad operational permissions but not ownership transfer by default. |
| `MEMBER` | Member | Yes | Organization/branch read, self attendance, self fees/subscription, own payslip if employee, announcements/self-service. |

Custom roles are allowed.

### 16.4 Role invariants

- System role keys cannot be deleted.
- Owner access cannot be accidentally reduced below protected ownership invariant.
- At least one active owner must remain.
- Only owner may transfer ownership or assign/remove protected owner assignment.
- Role assignments attach to organization/branch membership, never directly to global user.
- Custom role names are unique within their scope case-insensitively.

### 16.5 Authorization evaluation

For every protected request:

1. Authenticate global user.
2. Resolve requested organization and branch.
3. Verify active membership in that context.
4. Reject archived/suspended context as appropriate.
5. Load effective role assignments and permissions.
6. If permission is team-scoped, resolve current reporting subtree.
7. Verify target resource belongs to same organization/branch and permitted data scope.
8. Apply record-state business rules.
9. Audit sensitive mutation and meaningful security denial as appropriate.

---

## 17. Domain Data Model

**Target custom stages and historical links (QF-081/087):** Support configurable stages on custom records. Protected domain substates and configurable action blocking inside protected domains are deferred. Record Business-scoped source, target and purpose links transactionally for confirmed receipts, allocations, reversals and corrections. Protect historical links from ordinary relationship edits and authorize both endpoints before exposing them. Generic line-level quantity lineage is deferred. See `ARCHITECTURE.md` sections 13.3–13.4.

**Target closure design defaults (2026-12-07):** QF-001 through QF-012 in `ARCHITECTURE.md` section 12 specify the initial typed field/link/calculation palette, Business-scoped constraints, relational/validated-JSONB boundaries, target one-open-attendance-session per Business person, explicit subscription/financial commands, team task completion and custom ongoing-state mapping. These are selected under file-answer delegation while answer fields remain blank; written owner answers override them. No schema or live data is changed by this design selection.

Logical model only. Adapt names to repository conventions without changing ownership/invariants.

| Entity | Purpose | Required scope |
| --- | --- | --- |
| `User` | Global identity/base profile | Global |
| `AuthIdentity` | Provider subject linked to user | Global; unique provider+subject |
| `Organization` | Tenant root | Self |
| `Branch` | Operational branch | `organization_id` |
| `OrganizationMembership` | Organization-specific person profile | `organization_id`, optional `user_id` before claim |
| `BranchMembership` | Person-to-branch relationship | `organization_id`, `branch_id`, `organization_membership_id` |
| `ReportingRelation` or manager field | Manager hierarchy | branch membership scope |
| `JoinRequest` | Join/admission request | org + branch + user |
| `Role` | Permission bundle | organization; optional branch-local |
| `Permission` | Canonical permission | system/global |
| `RolePermission` | Role→permission | role scope |
| `RoleAssignment` | Membership→role | organization/branch compatible scope |
| `AttendancePolicy` | Evidence/timing rules | org + branch; optional role override |
| `AttendanceSession` | Clock lifecycle | org + branch + branch membership |
| `AttendanceEvidence` | Selfie/location/device evidence | attendance scope |
| `Shift` | Reusable schedule | org + branch |
| `ShiftAssignment` | Member effective shift | branch membership |
| `LeaveRequest` | Leave lifecycle | org + branch + branch membership |
| `Holiday` | Work calendar exception | org; optional branch |
| `SubscriptionPlan` | Reusable commercial plan | org; branch availability |
| `Subscription` | Member plan snapshot | org + branch + branch membership |
| `Charge` / `LedgerEntry` | Immutable debit/credit | financial scope |
| `PaymentRequest` | Evidence-backed claimed payment | org + branch + member |
| `PaymentEvidence` | Uploaded proof/reference | payment request scope |
| `PaymentAttempt` | Manual/gateway lifecycle | financial scope |
| `PaymentAllocation` | Payment/credit to charges | financial scope |
| `Receipt` | Payment acknowledgement | financial scope |
| `SalaryStructure` | Effective-dated employee compensation config | org + branch + member |
| `SalaryComponent` | Earning/deduction definition/snapshot | salary structure/payslip |
| `PayrollRun` | Branch/pay-period payroll | org + branch |
| `Payslip` | Employee pay-period result | org + branch + member + payroll run |
| `PayslipLine` | Earnings/deductions | payslip |
| `Reminder` | Scheduled/ad-hoc notification | org + branch + target |
| `Announcement` | Targeted content | org; optional branch |
| `AnnouncementRecipient` | Publication audience snapshot | announcement scope |
| `AnnouncementReaction` | One reaction per user per announcement | org + announcement + user |
| `AnnouncementComment` | Threaded announcement comment/reply with soft deletion | org + announcement + user |
| `Feed` | Private participant-scoped communication space | organization + branch |
| `FeedParticipant` | Active/removed branch member participation | feed + member |
| `FeedPost` | Expiring or durable feed content with read/reaction/comment/report state | organization + branch + feed |
| `FeedPostRead` | Member read receipt for a feed post | post + member |
| `FeedReaction` | One reaction per member per feed post | organization + branch + post + member |
| `FeedComment` | Threaded feed post comment/reply with soft deletion | organization + branch + post + member |
| `FeedReport` | Member report and moderation threshold record | organization + branch + post + reporter |
| `MediaAsset` | Private logo/evidence/selfie/attachment metadata | tenant scope |
| `Notification` | Delivery/read state | recipient + tenant |
| `AuditLog` | Append-only sensitive operation trail | org; optional branch |

### 17.1 Common fields

**Target primary-ID override (2026-12-07):** The redesigned system uses decimal epoch-millisecond digits concatenated with an uppercase alphabetic suffix and no separator, replacing legacy UUID/ULID primary IDs. Start at A for the first allocation in an unused millisecond, then B through Z, AA, AB through AZ, BA, and onward, expanding as needed. Store the full ID as TEXT; retain a separate BIGINT epoch component where needed. IDs are server-generated with PostgreSQL coordination, globally unique across record types, and transported as strings. Share each millisecond's counter across record types/processes and persist it; if that millisecond is revisited, continue rather than reset/reuse IDs. Preserve permanent legacy-ID mappings and existing QR/link compatibility during migration. Allocator concurrency/recovery, collation/ordering, and migration execution remain to be designed. Keep authoritative creation/attendance timestamps separate from IDs. See `ARCHITECTURE.md` section 4.35.

Tenant-owned mutable entities generally include:

- stable primary ID (legacy UUID/ULID; target TEXT epoch-millisecond digits plus uppercase expanding alphabetic suffix as defined above)
- `organization_id`
- `branch_id` when operationally branch-scoped
- `created_at`, `updated_at`
- `created_by`, `updated_by`
- optimistic `version` when concurrent edits matter
- `archived_at`, `archived_by` when history requires soft removal

### 17.2 Important constraints

- unique auth identity by provider + subject
- unique claimed org membership by `user_id + organization_id`
- unique branch membership by `organization_membership_id + branch_id`
- unique active join request per `user_id + branch_id`
- unique membership number per branch
- no reporting hierarchy cycle
- manager relation must remain tenant/branch compatible
- protected system role key uniqueness
- at most one open attendance session per branch membership
- subscription dates/amounts valid
- payment request cannot confirm itself without permission
- ledger currency matches organization currency in first release
- salary structure effective dates cannot produce ambiguous overlapping active versions unless explicitly supported
- payslip uniqueness per employee + payroll run/period revision
- finalized payroll cannot be silently mutated
- idempotency key unique within actor/operation scope

### 17.3 Deletion/archive policy

- Hard delete only unreferenced drafts or legally required privacy data where allowed.
- Archive organizations, branches, members, roles, plans, salary structures and similar history-bearing records.
- Financial ledger, finalized payroll/payslips, and audit logs are append-only under normal product operations.
- Media retention/deletion must follow privacy and evidence retention rules.

---

## 18. API Contract Guidelines

**Target caller, approval and view contracts (QF-079/080/088/089):** Declare and verify the allowed entry points for protected commands exposed to the builder or background jobs. Bind pre-execution approval, where supported, to exact command input, expected version and scoped intent; revalidate live state and apply once under eligible authority. Compose views through authorized module queries and identify partial or stale results. Provide versioned action availability and safe blocker reasons for configurable mobile/QR detail views; each command still requires fresh server validation. See `ARCHITECTURE.md` sections 13.5, 13.6 and 13.8.

**Target builder, receipt and bulk contracts (QF-051, QF-055–060, QF-067/068):** Expose typed commands and permissions, authorized dependency usage and draft diffs. Enforce complexity limits and verify consequential changes with saved synthetic cases. Published paths must resolve declared obligations or leave explicit handoffs; unresolved work still blocks affected publication. Keep typed conditions, snapshots and independent template copies. Mandatory second-person publication, general effective-dated decision tables and template upgrades are deferred. Large imports/exports use scoped resumable jobs with recorded outcomes, safe retry and download-time authorization. Confirmed receipts use stable Business-scoped display numbers and retain issued data/presentation versions. See `ARCHITECTURE.md` sections 13.4, 13.6 and 13.8.

**Target closure contract defaults (2026-12-07):** Apply effective QF-013 through QF-018 in `ARCHITECTURE.md` section 12: explicit domain command contracts, safe typed errors, scoped persistent idempotency with request hashes, expected-version edit conflicts, authorized stable query/export contracts and versioned client/configuration compatibility. Defaults are selected under file-answer delegation, not claims of implemented APIs.

Use existing repository API style. If none exists, use versioned REST under `/api/v1` with JSON, typed errors, consistent pagination and idempotency support.

### 18.1 Suggested resource groups

- `/auth/google`, `/auth/refresh`, `/auth/logout`, `/me`
- `/organizations`, `/organizations/{organizationId}`
- `/organizations/{organizationId}/branches`
- `/branches/{branchId}/members`
- `/branches/{branchId}/join-requests`
- `/branches/{branchId}/roles`
- `/branches/{branchId}/hierarchy`
- `/branches/{branchId}/attendance-policy`
- `/branches/{branchId}/attendance-sessions`
- `/branches/{branchId}/shifts`
- `/branches/{branchId}/leave-requests`
- `/branches/{branchId}/holidays`
- `/branches/{branchId}/subscription-plans`
- `/branches/{branchId}/subscriptions`
- `/branches/{branchId}/payment-requests`
- `/branches/{branchId}/ledger`
- `/branches/{branchId}/payments`
- `/branches/{branchId}/salary-structures`
- `/branches/{branchId}/payroll-runs`
- `/branches/{branchId}/payslips`
- `/branches/{branchId}/reminders`
- `/branches/{branchId}/announcements`
- `/organizations/{organizationId}/announcements/{announcementId}/comments`
- `/organizations/{organizationId}/announcements/{announcementId}/reaction`
- `/branches/{branchId}/reports`
- `/branches/{branchId}/audit-logs`

### 18.2 Command-style transitions

Use explicit command endpoints/service methods for state transitions, for example:

- `POST /join-requests/{id}/approve`
- `POST /join-requests/{id}/reject`
- `POST /attendance-sessions/clock-in`
- `POST /attendance-sessions/{id}/clock-out`
- `POST /attendance-sessions/{id}/correct`
- `POST /subscriptions/{id}/pause`
- `POST /subscriptions/{id}/cancel`
- `POST /payment-requests/{id}/approve`
- `POST /payment-requests/{id}/reject`
- `POST /payments/{id}/refund`
- `POST /payroll-runs/generate`
- `POST /payroll-runs/{id}/finalize`
- `POST /payslips/{id}/mark-paid`
- `POST /leave-requests/{id}/approve`
- `POST /announcements/{id}/publish`

Do not accept arbitrary lifecycle state through generic PATCH when transition business rules exist.

### 18.3 Response/error behavior

- Cursor pagination for large/fast-changing lists where practical.
- Error body: machine `code`, safe human `message`, optional field errors, request/correlation ID.
- Never return stack traces/raw DB errors.
- `409 Conflict` for duplicate open attendance, stale transitions, duplicate join request, optimistic lock conflict, invalid payroll finalization conflict, etc.
- `403 Forbidden` for insufficient permission.
- `404` may hide existence of another tenant's resource.
- Idempotency keys on attendance punches, admissions, subscription assignment, payment posting/evidence confirmation, and payroll generation/finalization where retries can duplicate work.

### 18.4 Search/filter rules

- Always tenant/branch scoped.
- Normalize/escape input.
- Bound page size and date range.
- Stable secondary sort by ID.
- Team filters resolve hierarchy on server, not from client-supplied member ID lists.

---

## 19. Security, Privacy and Sensitive Data

**Target proof scope (QF-090):** Reuse private media and verification primitives only for approved launch flows. A general proof engine is deferred. Later short-lived challenges require scoped Business, actor or recipient, record and action binding with attempt and consumption controls. Attendance policy and permanent QR entry retain their existing semantics. See `ARCHITECTURE.md` section 13.8.

**Target session, field and ingress controls (QF-061, QF-063/064/066):** Revoke application sessions individually or for the global account; keep Business access revocation distinct and preserve eligible run continuation. Protect refresh rotation and reuse where refresh tokens are used. Classify standard/custom fields and apply authorized masking/redaction across outputs and diagnostics. Bound request rates and payloads on public and provider entry points. Quarantine documents that need inspection and require validation before evidence acceptance or download. See `ARCHITECTURE.md` sections 13.5 and 13.8.

### 19.1 Authentication/session security

- Verify Google issuer/audience/expiry/nonce/state as appropriate.
- Backend owns application session authorization.
- Use short-lived access token + secure refresh model or equivalent repository standard.
- Store mobile secrets/tokens in secure platform storage.
- Revoke sessions after disablement/high-risk changes.
- Rate-limit auth, join, attendance, evidence upload, payment, payroll, and invitation endpoints.

### 19.2 Tenant security

- Centralize tenant/branch scoping in repository/service/policy layers.
- Include organization/branch in cache keys, object paths, jobs, events and logs.
- Never authorize from client-supplied role/permission/hierarchy arrays.
- Automated cross-tenant isolation tests for every module.

### 19.3 Attendance data

Selfies and precise locations are sensitive:

- clear consent/purpose before first capture
- private object storage
- short-lived signed access
- strip unnecessary image metadata
- permissioned evidence viewer
- retention/deletion policy before production

### 19.4 Payroll/salary data

Salary structure and payslips are highly sensitive:

- self visibility only to the employee plus explicitly authorized payroll/management scope
- do not expose salary in member lists unless the viewer has salary permission
- avoid logging salary amounts in general request logs
- exports must be permission-protected and audited
- object-storage payslip documents are private

### 19.5 Payment evidence

- private media
- only submitter and permitted reviewers can access
- evidence URL must not be public/permanent
- reject raw sensitive banking/card data collection unless explicitly required and secured

---

## 20. Background Jobs, Offline and Media

**Target event, replay and worker claim contracts (QF-082–084):** Expose only declared versioned Business events to the builder and enforce schema compatibility and access to referenced records independently. Separate cached response replay from durable consequential effect deduplication. Accept updates only from the current unexpired worker claim, retain logical effect identity across attempts, and reconcile uncertain external consequences before repeat dispatch. See `ARCHITECTURE.md` sections 13.5 and 13.7.

**Target workflow and delivery controls (QF-049/050, QF-052–054, QF-069–071, QF-075):** Correlate event waits within the Business using declared keys and durable bounded early-event handling, deduplication and timeouts. Validate trigger dependencies, reject automatic recursion and limit fan-out and iteration. Use fair, bounded PostgreSQL job claiming and authorized run timelines with safe recovery controls. Show scoped provider health and observe preferences for optional reminders while preserving mandatory notices. Manual step skip, bulk workflow backfill, public partner interfaces, and quiet hours/digests are deferred. See `ARCHITECTURE.md` section 13.7.

**Target closure runtime/channel defaults (2026-12-07):** Effective QF-019 through QF-030 in `ARCHITECTURE.md` section 12 define PostgreSQL leased durable tasks, checkpoints, scoped retry/reconciliation, persisted waits, atomic publication, selected screen flows, draft/Save/Submit distinction, QR continuation, represented-party context, reconnect validation and original-Business upload attachment. Preserve prior five-retry/original-authority/evidence rules. No worker, client or upload code is changed by these delegated design defaults.

### 20.1 Job principles

**Confirmed target automation failure behavior (2026-12-07):** Retry failed automation automatically at most five times after the initial attempt, then alert responsible staff if still unsuccessful. Preserve idempotency and avoid duplicating completed effects. Retry unit, eligible failures, backoff, recipients, and manual recovery remain open. See `ARCHITECTURE.md` section 4.9.

**Confirmed execution and recovery (2026-12-07):** New automation runs use the initiating user's current permissions; active workflows finish under their original permissions. Scheduled and integration-triggered workflow configuration specifies the business user whose permissions are used. Authorized staff may resume a failed workflow from its failed step, preserving completed actions, with up to five fresh automatic retries after each manual resumption. Trigger authentication, configured-user lifecycle, checkpoints, resume authorization, snapshot representation, and ABAC attribute semantics remain open. Do not replay completed steps or infer a system execution identity.

**Confirmed integration and approval details (2026-12-07):** Integration-triggered workflows specify a business user, check current permissions at start, and retain original permissions for that run. Support K-of-N parallel approval thresholds alongside all/any-one completion, and configurable deadlines/reminders/escalation without automatic cancellation. Validate thresholds and authority. Push/email messages may use configurable localized templates with selectable field placeholders and recipient authorization. Detailed integration authentication, escalation, editor, and template contracts remain open.

- idempotent and tenant-aware
- use outbox/equivalent reliable event handoff
- bounded retry/backoff
- dead-letter/review state for permanent failures
- branch-local calendar/time calculations use branch timezone
- no duplicate notification for same event/channel/recipient

### 20.2 Typical scheduled jobs

- subscription expiring/expired classification
- fee reminders
- missing clock-out/anomaly detection
- payroll period preparation/reminders where configured
- announcement scheduling/expiry
- media orphan cleanup

### 20.3 Offline

**Confirmed target connectivity (2026-12-07):** Business operations require internet connectivity. Offline execution and queued writes for later synchronization are excluded from the target scope. Read-only caching and unsent form drafts remain undecided. Network interruptions must not produce false server-confirmed states, and retries must preserve command idempotency. This extends the existing attendance connectivity requirement across target business operations.

- Read-only cached data may display with clear stale/offline label.
- Role/hierarchy changes, join approval, payment confirmation, salary changes, payroll finalization and attendance correction require server confirmation.
- **DEFAULT:** attendance punch requires connectivity. If offline attendance is later enabled, capture tamper-evident client time, policy version, evidence, device ID and sync status; server can reject/flag it.
- Never show offline attendance as confirmed before server acceptance.

### 20.4 Media

**Confirmed target provider/format (2026-12-07):** Use Cloudinary initially with a focused provider interface permitting later replacement; keep scoped metadata and logical asset references in PostgreSQL. The owner requires WebP throughout the image pipeline. Clarify non-image PDF/CSV/Excel handling before converting documents; their approved structured capabilities must not be silently discarded. The existing 60/100 image-quality policy remains unless revised. Protect sensitive original and derived assets with appropriate authenticated/time-bound delivery; Cloudinary private originals alone must not imply derived-image protection. See `ARCHITECTURE.md` section 4.39.

**Confirmed upload timing and selected document policy (2026-12-07):** Across forms, selecting files creates local previews only; start parallel uploads/attachment after Save. Transport is not yet selected. Track saved metadata separately from pending/verified/failed attachments and preserve required-evidence validation before confirmed business transitions. Under omitted-answer delegation, WebP applies to images while PDF/CSV/Excel and other non-image documents retain appropriate formats. See `ARCHITECTURE.md` section 4.39.

**Confirmed upload presentation/retry (2026-12-07):** Save metadata with explicit Uploading status. Retain saved records on upload failure, show failed attachments, and offer retry without duplication. Evidence-required transitions stay pending until verified files exist. Transport and interrupted-client recovery remain open. See `ARCHITECTURE.md` section 4.40.

- Image upload encoder quality is centrally set to 60/100 across mobile and web, including profile photos, logos, attendance selfies, payment images, announcement images and feed media. API-managed image uploads use the same incoming quality setting. Existing resize/crop limits and private-media protection remain enforced. PDF evidence is preserved as a document rather than recompressed as an image.

- Compress selfies/evidence reasonably while retaining verification quality.
- Secure short-lived upload flow/object service.
- Avoid storing image blobs directly in relational database.

---

## 21. Validation and Critical Edge Cases

Implementation must handle at least:

### Identity/context

- user owns one organization and belongs to another
- user belongs to multiple branches with different roles
- branch archived while active context is open
- permissions revoked during active session
- context switch must not leak cached prior-branch data

### Membership/hierarchy

- two admins approve same request simultaneously
- duplicate invitation + join request
- manager assignment cycle
- manager moved to another branch
- manager loses team permission while still having reports
- member role changes while session is active
- final owner removal attempt

### Attendance

- punch twice / clock out twice
- retry after timeout when first request actually succeeded
- GPS denied/stale/mock/suspicious/low accuracy
- camera denied/upload failure
- overnight shift/date boundary
- holiday + leave overlap
- attendance correction after payroll already finalized

### Subscription/fees

- early renewal, future start, pause/cancel
- past payment whose subscription covers current month
- duplicate payment evidence submission
- evidence approved by two admins concurrently
- partial payment
- failed gateway callback/duplicate webhook
- refund/reversal
- overpayment (reject by default unless credit behavior is approved)
- pending member with attendance but expired/no current subscription

### Payroll

- employee loses salary eligibility after historical payslips exist
- overlapping salary structure effective dates
- salary structure changes after draft payroll generation
- attendance correction after draft payroll generation
- attendance correction after finalized payroll
- payroll generated twice for same branch/period
- employee joins/leaves mid-period
- unpaid leave, holiday and week-off precedence
- finalization with unresolved warnings
- payslip correction/revision
- role/manager permission changes while viewing salary data

---

## 22. Non-Functional Requirements

**Target pilot and recovery gates (QF-072–074, QF-076–078):** Prove an isolated Business-specific backup extraction; live replacement is deferred. Verify release compatibility for clients, published configuration and in-flight work, and use an audited Business-scoped rollout/pause that preserves eligible continuation. Require redacted diagnostics, incident handling, fault and smoke tests, and accessible English/Hindi journeys on representative devices before pilot. See `ARCHITECTURE.md` sections 13.8–13.10 and AC-13 through AC-19.

**Explicit unmet-requirement escalation (2026-12-07):** QF-046's written owner answer requires discussion with the owner whenever a requirement, constraint or target cannot be met, before changing the requirement or selecting a workaround. Record concrete evidence and impact, preserve current authorization and constraints, and continue independent reversible work. The existing free-Vercel feasibility dependency is not silently resolved by discovery closure. See `ARCHITECTURE.md` section 13.10.

**Target closure policy/verification defaults (2026-12-07):** Effective QF-037 through QF-048 in `ARCHITECTURE.md` section 12 require explicit retention policy before purge, protected media/backup/recovery design, separate reviewed erasure, acceptance/security/concurrency tests and measured service/recovery targets. The initial proposed benchmark fixture is ten businesses and 100 concurrently active sessions platform-wide, including one Business with 10,000 operational records; it is not a supported-capacity claim or customer limit. Unknown legal periods, recovery proof thresholds, media backup resources and production feasibility remain holds. Migration/biometrics remain deferred.

**Confirmed target launch/service baseline (2026-12-07):** English and Hindi launch; common actions target three navigation/action taps excluding data entry/evidence/confirmation. Under documented representative load, target server-side warm p95 of 500 ms for simple reads and 1 second for simple committed commands; report cold starts/network/heavy work separately. Target eligible due push/email provider dispatch within 60 seconds normally, with backlog/delay monitoring and no device/inbox delivery guarantee. Initial database objectives are RPO 24 hours and RTO 4 hours, subject to actual successful backup/restore verification and configurable policy compatibility; media-binary recovery is separate. Offline display is limited to previously loaded permission-filtered nonsensitive stale read-only summaries; no offline commands/queued transactions/fresh evidence access. Revalidate on reconnect and clear context on logout/Business switch. Explicit approval of REC-181 through REC-186. These are targets, not measured guarantees or resolution of the free-Vercel feasibility blocker. See `ARCHITECTURE.md` section 10.12.

### 22.1 Reliability

**Confirmed target operations (2026-12-07):** Back up the database daily. Backup method, private/encrypted destination, retention, restoration test cadence, and optional point-in-time recovery remain open. Daily database backups do not themselves recover Cloudinary binary assets. Authorized live UI updates with reconnect resynchronization, scoped/redacted operational monitoring, and isolated development/staging/production with automated checks, compatible migrations, staged cutover, and tested recovery are confirmed. See `ARCHITECTURE.md` section 4.39.

**Confirmed email-backup requirement (2026-12-07):** Send daily database backups to the product owner's email, configured privately rather than committed to public architecture files. Delivery packaging/encryption, retention, execution, and recovery objectives remain open. Adopt omitted REC-090: alert the internal team on backup failures and test restoration monthly in an isolated recovery environment. This is a future requirement, not authorization to dump/send production data during discovery.

**Confirmed configurable backup behavior (2026-12-07):** Delivery and retention follow authorized configuration, not fixed attachment/link behavior or a 30-day policy. Earlier daily cadence and owner-email delivery are current requested settings rather than immutable global rules. Global versus Business-only backup scope, configuration/restore authority, encryption constraints, and controls require design. Business OWNER ALL does not imply full-platform database access. See `ARCHITECTURE.md` section 4.40.

**Confirmed backup controls (2026-12-07):** Support distinct full-platform and Business-only backups/exports. Global backup settings require platform-owner or explicitly assigned internal backup-admin authority; business-authorized roles configure only their Business. Sensitive backups remain encrypted, with delivery/recipients/schedule/retention configurable. Allow audited, authorized on-demand execution alongside schedules. Full-platform backup uses separately privileged maintenance access; ordinary runtime roles do not gain RLS bypass. Exact formats, keys, and restore contracts remain open.

- Transactions protect organization/branch creation, admission, protected role seeding, attendance transitions, ledger posting, payment confirmation and payroll finalization.
- Financial, attendance and payroll commands that can be retried are idempotent.
- Backup/restore procedures defined before production.

### 22.2 Performance

- Paginate members, attendance, subscriptions, payment requests, ledger, payroll/payslips, audit and notifications.
- Composite indexes start with organization/branch scope and match real filters.
- Avoid loading full hierarchy, salary, evidence or history graphs in list endpoints.
- Cache carefully with tenant-aware keys.

### 22.3 Observability

Structured logs: request ID, safe user ID, organization/branch ID, action, duration, result. Avoid salary/private evidence values.

Metrics: request errors/latency, auth failures, attendance punch failures, evidence upload failures, job backlog, payment webhook failures, payroll generation/finalization failures.

### 22.4 Accessibility/usability

- scalable text
- screen-reader labels
- adequate contrast
- keyboard navigation on web where applicable
- minimum touch targets despite reduced visual scale
- never rely only on color for status
- local date/time/currency formatting

### 22.5 Localization

- externalize user-facing strings from the start
- Target redesign launches in English and Hindi with user selection and Business fallback, superseding the earlier English-first/Hindi-ready launch scope.
- domain enum/status values remain language-neutral

---

## 23. Recommended Technical Baseline

**Target module contracts and activation (QF-085/086):** Use declared module interfaces and check private imports and undeclared cycles. Put atomic cross-module operations in one PostgreSQL transaction and use typed outbox handoffs for recoverable asynchronous operations. Activation checks dependencies, configuration, entitlement and mandatory provider readiness before exposing new work. Retain authorized recovery and the dependency/publication gates for disablement. See `ARCHITECTURE.md` section 13.2.

**Target closure connection defaults (2026-12-07):** Effective QF-031 through QF-036 in `ARCHITECTURE.md` section 12 select a dedicated platform-controlled Gmail SMTP sender initially, preferably separately authorized XOAUTH2 with eligible app-password alternative subject to policy, provider-supported Business merchant connections, quota/revocation handling, exact region verification before provisioning and isolated secret/event environments. Keep private mailbox addresses and credentials out of repository documentation. No account, paid service, provider access or deployment is provisioned by these defaults.

Use this only when the repository does not already establish a coherent stack.

### 23.1 Suggested stack

**Confirmed target application host (2026-12-07):** Use Vercel. This does not select a PostgreSQL provider, deployment region, or continuous-worker mechanism. Official Vercel docs describe NestJS Function hosting, external PostgreSQL integrations, and public-beta continuous Daemons. Validate adapter/runtime/plan/environment compatibility before implementation; do not place an unbounded worker loop inside an API Function or keep durable state only in memory. The existing NestJS/pg/raw SQL/RLS/outbox choices remain intact. Concrete worker/provider recommendations remain pending; see `ARCHITECTURE.md` sections 4.39 and 5.15.

**Confirmed host budget and database selection (2026-12-07):** The owner requires permanently free Vercel without a paid upgrade and selected Neon PostgreSQL through raw SQL/pg. Current Vercel Terms section 4 restricts Hobby to personal/non-commercial use, conflicting with the commercial ERP; Hobby Daemon memory quotas also do not support a continuous minimum-size worker for a full month. Record the constraint and feasibility conflict rather than promise a compliant unlimited deployment, silently upgrade, or change hosts. Concrete host/worker/scheduler resolution and Neon region/plan remain open. Sources and pending recommendations are in `ARCHITECTURE.md` sections 4.39 and 5.16.

**Confirmed hosting clarification/external execution (2026-12-07):** Vercel is the owner's familiar preference; alternatives need explanation and no alternative/paid host is selected. Eligible separate worker/scheduler execution within approved free allowances is permitted with PostgreSQL checkpoints. Researched Netlify, Render, and Cloudflare Pages candidates have distinct frontend/runtime/worker limitations; they are not selected replacements. See `ARCHITECTURE.md` section 4.40.

**Latest exclusive-host decision (2026-12-07):** Use Vercel only for application hosting. Netlify and Render are explicitly rejected, including prototype use; do not rely on another application/worker host under the earlier external-execution allowance. Neon and Cloudinary remain the separately approved data/media providers. The free-Vercel constraint and documented commercial-use/worker-capacity conflict remain unresolved; do not infer a paid upgrade or guaranteed perpetual free capacity. See `ARCHITECTURE.md` ADR-144.

**Confirmed target backend and persistence (2026-12-07):** Use native NestJS architecture with modules, decorators, dependency injection, controllers, guards/pipes, DTO boundaries, services, and scoped repositories. Use a modular monolith with API and worker processes sharing code/domain services. Use PostgreSQL through raw parameterized SQL with `pg` pooling: no Prisma, ORM, or query builder in the target. Own transactions, constraints, indexes, and versioned plain SQL migrations with history, checksums, and deployment locking; preserve applied legacy migrations. Evaluate/select Nest's native Node HTTP adapter subject to compatibility and representative load testing; versions and numerical performance targets remain open. Optimize against measured latency and query/concurrency behavior rather than assuming framework or raw SQL alone guarantees speed. The current API remains the migration baseline, not the selected target architecture.

**Confirmed target isolation and contracts (2026-12-07):** Add Business-scoped PostgreSQL row-level security behind server authorization and scoped SQL, using verified transaction-local Business context on pooled connections and runtime DB roles without RLS bypass. Apply equivalent isolation to workers, imports/exports, and representatives; global identity/platform records require separate contracts. OWNER `ALL` does not imply database-superuser access. Use versioned REST/OpenAPI APIs and typed clients, plus separately versioned configured-data/UI schemas. See `ARCHITECTURE.md` section 4.32.

**Confirmed target clients and record storage (2026-12-07):** Retain React/TypeScript for responsive customer browser and representative desktop clients. Flutter and web render typed, versioned configuration using shared component contracts, with server-side enforcement. Keep integrity-sensitive core domains relational and use validated metadata/JSONB for custom fields/records without per-Business physical database schemas. These accept REC-021/022/023. After elaboration, the owner confirmed PostgreSQL-backed durable tasks/outbox and NestJS workers for background processing. Commit required business changes and pending work atomically, track attempts/completed steps, and apply agreed retry/authority/recovery rules. This does not select Redis, BullMQ, an external broker, or a new microservice. Detailed worker/lease/deployment contracts remain open. See `ARCHITECTURE.md` sections 4.30 and 4.31.

**Confirmed target mobile stack (2026-12-07):** Flutter is selected for the redesigned mobile app, supporting both Android and iOS. Other target technology choices remain open unless separately confirmed.

- Mobile: Flutter, feature-first structure using repository/state-management convention already chosen in project.
- API: Node.js + TypeScript with controller/service/repository boundaries.
- Database: PostgreSQL for relational constraints, transactions, financial/payroll history and reporting.
- Cache/jobs: Redis-backed queue only where justified.
- Media: S3-compatible private object storage.
- Push: Firebase Cloud Messaging.
- Auth: Google identity verified by backend; backend owns app session.
- API docs: OpenAPI generated/validated from server contracts.

### 23.2 Modular monolith boundaries

Start/continue as modular monolith unless repository/team/scaling demands otherwise.

Suggested modules:

- auth
- users
- organizations
- branches
- memberships
- hierarchy
- authorization
- attendance
- workforce
- plans
- subscriptions
- fees / ledger / payments
- payroll
- reminders
- announcements
- notifications
- reporting
- audit
- media

### 23.3 Backend responsibility convention

For each feature module, keep responsibilities explicit:

```text
module-name/
  module-name.controller.ts
  module-name.service.ts
  module-name.repository.ts
  module-name.routes.ts
  module-name.validation.ts
  module-name.constants.ts
  module-name.types.ts        # when useful
  module-name.model.ts        # when architecture uses models
```

- Controller: HTTP transport only; parse request, call service, return response.
- Service: business rules, transactions, authorization orchestration, state transitions.
- Repository: persistence/query logic with mandatory tenant/branch scope.
- Routes: endpoint wiring and middleware composition.
- Validation: request/query/params schemas.
- Constants: module-specific stable constants/enums/messages that belong to the module.

Do not scatter business rules into controllers or persistence calls into routes.

---

## 24. Engineering Standards for Codex

### 24.1 General

- clear domain names over abbreviations
- thin controllers
- centralized tenant scoping and permission evaluation
- boundary validation for all external input
- DB transactions for multi-entity invariants
- explicit state machines/enums
- no hidden financial/payroll side effects in model hooks
- comments explain why, not obvious what

### 24.2 Database changes

- forward migrations only; do not rewrite applied migrations
- safe batched backfills
- constraints after data compatibility
- production-query-aligned indexes
- rollback/recovery notes for risky migrations

### 24.3 Testing expectations

Each feature should include:

- unit tests for calculations/policies/state transitions/permission + hierarchy evaluation
- integration tests for constraints/transactions
- API tests for success, validation, forbidden, cross-tenant isolation, retries, conflicts
- UI/widget tests for permission-aware visibility, tab/filter states and critical errors
- E2E for onboarding, join approval, member configuration, attendance, subscription/payment request, and payroll lifecycle

Do not mark a feature complete from happy path alone.

### 24.4 Change summary format

After implementation report:

1. Outcome delivered.
2. Product/technical decisions and assumptions.
3. Files/modules changed.
4. Migration/config steps.
5. Tests/verification run.
6. Remaining risk/open issue.

---

## 25. Screen Inventory — Canonical Page Map

This section is the fast lookup for designers and developers. If a screen exists elsewhere in this document, its detailed section remains authoritative.

| ID | Module | Screen | Primary audience | Key navigation |
| --- | --- | --- | --- | --- |
| A1 | Auth | Auth Screen | Unauthenticated | Continue with Google |
| A2 | Auth | Join Organization | Authenticated/no desired context | Org discovery/search |
| A3 | Auth | Organization Join Detail | Aspirant | Select branch + join |
| A4 | Auth | Create Organization | New owner | Create org |
| A5 | Auth | Create Branch | Owner | First/additional branch |
| A6 | Auth | Join Pending/Rejected | Aspirant | Status/retry |
| A7 | Auth | Context Selector | Multi-context user | Switch org/branch |
| O1 | Org Mgmt | Settings | Active member; cards permission-aware | Profile/org/roles/members/subscription/shift/payroll |
| O2 | Org Mgmt | Edit Profile | Self | Update profile |
| O3 | Org Mgmt | Edit Organization | Owner/authorized | Org form + branch tabs |
| O4 | Org Mgmt | Branch Detail/Edit | Owner/authorized | Branch config |
| O5 | Org Mgmt | Roles & Permissions | Owner/authorized | Role tabs + permission toggles |
| O6 | Org Mgmt | Members | Authorized | Role/status tabs + hierarchy |
| O7 | Org Mgmt | Configure Member | Authorized | Roles/manager/shift/subscription/salary |
| S1 | Subscription | Subscription Configuration | Owner/authorized | Plan tabs/forms |
| SH1 | Workforce | Shift Configuration | Owner/authorized | Shift tabs/forms |
| AT1 | Attendance | Self Attendance | Active member | Clock in/out |
| AT2 | Attendance | Self Attendance Record | Self | Week/month/custom |
| AT3 | Attendance | All Attendance Record | Authorized staff/manager | Role tabs + global filter |
| AT4 | Attendance | Ongoing Activity | Authorized staff/manager | Live present members |
| AT5 | Attendance | Attendance Detail | Self/authorized | Evidence/timeline |
| AT6 | Attendance | Attendance Correction | Authorized | Correct with reason |
| P1 | Payroll | Payroll | Payroll-authorized / employee self portions | Payroll + Salary Structure tabs |
| P2 | Payroll | Salary Structure Form | Authorized | Edit employee structure |
| P3 | Payroll | Payroll Period Detail | Authorized | Payslip list/run actions |
| P4 | Payroll | Payslip Detail | Employee self/authorized | Pay breakdown |
| F1 | Fees | Fees | Member/authorized | Month tabs + Paid/Requested/Pending |
| F2 | Fees | Buy Subscription | Member/authorized | Select plan + evidence |
| F3 | Fees | Fee/Payment Detail | Self/authorized | Ledger/payment detail |
| F4 | Fees | Payment Evidence Review | Authorized reviewer | Approve/reject evidence |
| L1 | Workforce | Leave List/Requests | Self/authorized | Status/date filters |
| L2 | Workforce | Leave Request Form | Self/authorized | Submit leave |
| H1 | Workforce | Holiday Configuration | Authorized | Holiday calendar |
| N1 | Communication | Announcements | Member/authorized | Read/create depending permission |
| R1 | Reporting | Reports | Authorized | Module/date filters |
| AU1 | Audit | Audit Log | Authorized | Search/filter/detail |

### 25.1 Page contract rule

Every implemented page must document/encode:

- actor/persona
- organization + branch context
- required permission and data scope
- input/query parameters
- API/query dependencies
- visible sections/data fields
- available actions
- validation rules
- loading/empty/error/offline/forbidden states
- success feedback
- audit/notification side effects for mutations

---

## 26. Core Product Flows

### 26.1 New user joins organization

1. Open Auth Screen.
2. Continue with Google.
3. Backend resolves no active context.
4. User opens Join Organization.
5. Browse nearby/famous organizations or search.
6. Open Organization Join Detail.
7. Review organization, hierarchy/leadership summary and branches.
8. Choose one branch.
9. Submit admission/join data.
10. Join request becomes PENDING.
11. Owner/admin reviews in Members → Requested.
12. Approval transaction creates active branch membership and default role.
13. Optional shift/subscription may be assigned.
14. User receives notification and enters branch context.

### 26.1a QR-first branch admission

1. Owner/admin creates a permanent branch join invite.
2. The server stores only a SHA-256 hash of the opaque invite token. Every generated invite remains permanently valid; generating another QR never invalidates an existing QR, and invite revocation is not supported.
3. A signed-in user scans the Dailio invite QR and receives a server-resolved organization/branch preview.
4. For a signed-in user who is not already an active member of another organization, QR admission is the fast-join path: the server creates or reuses the branch admission record, marks it approved, creates/reactivates the active branch membership, and continues directly to the original QR purpose. A user who is already an active member of another organization receives a clear conflict and is not cross-admitted.
5. The fast-join command is idempotent and transactional; it assigns the protected default `MEMBER` role and emits audit/notification records. Normal organization discovery join requests remain pending until owner/admin approval.

### 26.2 New owner creates organization

1. Google auth.
2. Create Organization.
3. Organization saved as draft + owner membership.
4. Create first Branch.
5. Transaction provisions owner branch membership, seed roles and activation.
6. Owner enters Organization/Settings and configures roles, members, subscriptions, shifts, attendance and payroll.

### 26.3 Configure member as employee

1. Open Members.
2. Open Configure Member.
3. Assign role(s).
4. Assign manager/reporting parent.
5. Assign shift.
6. Assign subscription if applicable.
7. Enable Employee eligible for salary.
8. Open Configure Salary Structure.
9. Save effective salary structure.
10. Future payroll includes employee according to pay period/effective date rules.

### 26.4 Attendance clock-in/out

1. Member opens Self Attendance.
2. App loads effective attendance policy/shift.
3. Member taps Clock In.
4. Capture selfie/location/confirmation as required.
5. Server validates evidence, geofence, membership, permission, policy version, no open session.
6. Server creates OPEN attendance session.
7. UI displays ongoing timer and timeline.
8. Clock Out gathers required evidence.
9. Server closes session and derives duration/status.
10. Self and authorized All Attendance screens update.

### 26.4a Permanent branch QR attendance

The permanent branch join QR is also the branch gate QR. It remains reusable permanently; generating another QR never invalidates an existing printed QR, and raw tokens are never stored.

1. Owner/admin opens the branch QR display, prints the permanent QR, and posts it at the entrance.
2. A signed-in person scans the QR with the Dailio camera. Gallery QR selection may resolve the branch for discovery, but a QR punch must follow the configured anti-spoof/evidence policy and may require a live camera scan.
3. The server resolves the token and branch. If the person is not an active member, the QR fast-join command automatically approves admission and activates the branch membership before continuing to attendance. If the person is already an active member of another organization, the server returns a conflict and does not create a cross-organization membership.
4. If the person is an active member, the server determines the next action from server state: no open session means Clock In; an open session means Clock Out. The client cannot choose a different action by changing a payload.
5. The app loads and displays the resolved member/role policy, shift, evidence requirements, geofence status, and the action that will be performed. The person confirms.
6. A single idempotent QR-punch command validates the permanent invite, active membership, branch scope, permission, policy version, server time, geofence, required live selfie/location evidence, and open-session transition.
7. The server creates or closes the attendance session and records the QR gate source plus all evidence. The UI shows the confirmed result and timeline; pending/error states never look confirmed.
8. Repeated scans are safe: a retry with the same idempotency key returns the original result, while a new scan after a confirmed transition shows the next action.

### 26.5 Subscription purchase with evidence

QR plan purchase is also supported: the owner/admin creates a permanent purpose-bound plan invite, the member scans it, and the server rejects inactive or incompatible invites. The server confirms active branch membership, creates an idempotent `DRAFT` subscription using snapshotted authoritative plan terms and server-calculated dates, and pre-fills the purchase form. The member submits evidence/reference as `REQUESTED`; only authorized review can create the confirmed payment, immutable ledger allocation, receipt, and active subscription.

1. Member opens Buy Subscription.
2. Select plan card.
3. Review coverage and amount.
4. Select manual payment/evidence method.
5. Attach evidence + reference.
6. Submit Payment Request.
7. Fees → Requested shows pending review.
8. Authorized reviewer approves/rejects.
9. On approval, confirmed Payment + ledger allocation + receipt are created idempotently.
10. Subscription activation/renewal status updates.

### 26.6 Payroll generation

1. Payroll-authorized user opens Payroll → This Month.
2. System resolves salary-eligible members and effective salary structures.
3. System snapshots relevant attendance/shift/leave inputs.
4. Generate draft payroll run and payslips.
5. Show warnings for missing structure/attendance anomalies.
6. Resolve warnings/regenerate draft if needed.
7. Approve/finalize payroll.
8. Finalized payslips become immutable history.
9. Employee can view own payslip.
10. Payment status can later be marked paid when supported.

---

## 27. Safe Defaults and Open Decisions

| Decision | Current default/status |
| --- | --- |
| Product name | Use `Organization Management Platform` in technical copy until branding is final. |
| Branch vs Location | **Confirmed:** product term is Branch. Legacy code may still map from Location. |
| Theme | **Confirmed:** light theme only. |
| Font | **Confirmed:** Space Grotesk. |
| Logo | **Confirmed:** use supplied canonical app logo wherever app logo is shown. |
| Overall UI density | **Confirmed:** scaled down, clean, professional, spacious. |
| Auth methods | Google only for current release. |
| Multiple orgs/branches per user | Yes. |
| Reporting hierarchy | Explicit manager tree, separate from role permissions. |
| Default member approval | Manual by authorized owner/admin. |
| Offline attendance | Disabled by default. |
| Face recognition | Not current scope; selfie is evidence only. |
| Attendance methods | Punch/selfie/location independently configurable. |
| Auto clock-out | Disabled initially; flag for review. |
| Week start | Monday, configurable. |
| Currency | INR, paise for first release. |
| Subscription overlap | Only non-overlapping future renewal by default. |
| Partial payment | Supported. |
| Negotiated concession | Explicit audited settlement waiver; original charge remains unchanged. |
| Food-service servings | Staff-confirmed within configured branch-local slot and snapshotted plan limit; outstanding dues do not auto-block active subscriptions. |
| QR invite lifetime/reuse | QR join and plan invites are permanent and reusable. No expiry, replacement invalidation, automatic invalidation, or revocation is supported; generating another QR leaves all previous QRs valid. |
| Overpayment | Reject by default unless account-credit behavior is approved. |
| Payment evidence | Supported; manual evidence creates Requested state until reviewed. |
| Pending fee definition | Active/recently attending member without valid renewed subscription coverage for period. |
| Payroll | **Confirmed current scope.** |
| Salary eligibility | Explicit per-member toggle/state. |
| Payroll attendance formula | **OPEN:** exact organization-specific payable-day/overtime formula. Default uses configurable attendance summary with snapshotted inputs. |
| Payroll legal/statutory compliance | Not claimed until jurisdiction-specific requirements are implemented/reviewed. |
| Notification channels | In-app + push first; SMS/WhatsApp/email future unless integrated. |
| Admin form factor | Same permission-aware app by default; separate web admin remains future unless repository already has it. |
| Data export | CSV/PDF where applicable only with permission/audit safeguards. |

---

## 28. Delivery Roadmap

### Phase 0 — Foundation

- repository/environment/CI
- design tokens and shared components
- auth/session baseline
- database migrations
- structured errors/logging
- tenant isolation test harness

### Phase 1 — Auth and tenant onboarding

- Auth Screen / Google
- organization discovery
- Organization Join Detail
- Create Organization
- Create Branch
- context switching

### Phase 2 — Organization management and RBAC

- Settings
- Edit Profile / Organization / Branch
- roles and permissions
- members/join requests
- reporting hierarchy
- Configure Member

### Phase 3 — Attendance and workforce

- attendance policy/evidence
- Self Attendance
- Self Attendance Record
- All Attendance Record
- Ongoing Activity
- detail/corrections
- shifts, leaves, holidays

### Phase 4 — Subscription and fees

- subscription configuration
- assignment/purchase
- payment evidence request/review
- Paid/Requested/Pending fee views
- ledger, partial payment, receipt, reminders

### Phase 5 — Payroll

- salary eligibility
- salary structures
- payroll generation
- payroll period detail
- payslips
- finalization/revision/payment state

### Phase 6 — Communications/reporting/hardening

- announcements/notifications
- reports/exports/audit UI
- performance/load tests
- privacy/security review
- backup/restore
- monitoring/alerts
- accessibility/device tests

---

## 29. Acceptance Criteria

### Auth/onboarding

- Google callback retry cannot duplicate user.
- After logout, Continue with Google allows a different account; cancelling the chooser cannot reuse the previous account. Valid app sessions still restore without prompting.
- User can discover/search organization, inspect branches and submit one valid branch join request.
- Owner creation cannot produce an active ownerless organization.
- Multi-context switch never leaks previous tenant data.

### Org/members/RBAC

- Role toggle changes effective UI/API access.
- Manager tree cannot cycle.
- Manager relation without team permission grants no extra access.
- Team permission cannot access users outside reporting subtree.
- Final owner protection is enforced server-side.
- Configure Member supports role, manager, shift, subscription, salary eligibility and salary-structure entry.

### Attendance

- Required selfie/location evidence is validated.
- Duplicate punch/retry safe.
- Self cannot read another member's attendance.
- All Attendance honors role/team/branch scope.
- Ongoing Activity only shows currently active sessions in permitted scope.
- Corrections preserve original evidence and reason.

### Subscription/fees

- Plan edit does not rewrite historical subscription terms.
- Buy Subscription supports evidence submission.
- Requested payment is not counted as Paid before approval.
- Paid can show earlier payment when coverage applies to selected month, with dates clearly shown.
- Pending correctly identifies active/recently attending members without valid coverage.
- Partial payment and duplicate webhook/evidence confirmation cannot double-post money.

### Payroll

- Non-salary-eligible member cannot receive active salary structure/payroll inclusion.
- Salary structure history is effective-dated.
- Payroll generation snapshots inputs.
- Duplicate payroll generation/finalization is safe.
- Employee sees only own payslip unless broader permission.
- Finalized payslip cannot be edited in place.
- Attendance changes after finalization do not silently alter issued payslip.

### UI

- All screens use light theme, Space Grotesk, canonical app logo where applicable, consistent reduced scale, clean spacing.
- Every screen implements loading, empty, error, forbidden and relevant offline/success states.

---

## 30. Seed/Demo Scenario

Use obviously fictional data only:

- Organization: `Northstar Demo Organization`
- Branches: `Central Branch`, `East Branch`
- Users: one owner, one admin, one manager with two reports, one salary-eligible employee, one normal subscribed member, one suspended member, one pending aspirant.
- Roles: Owner, Admin, Manager, Employee, Member, custom Receptionist.
- Subscriptions: Monthly, Quarterly, Annual.
- Shifts: Morning, General, Evening.
- Attendance: open session, completed on-time, late, missing clock-out, leave/holiday example.
- Fees: paid current subscription, payment request with evidence, expired subscription/pending renewal, partial due, refund example.
- Payroll: current effective salary structure for employee, draft payroll, finalized prior-month payslip.
- Announcement: all-member + selected-role example.

Seed data must never run automatically in production.

---

## 31. Definition of Done

A feature is complete only when all applicable items are true:

- behavior/edge cases match this context
- organization/branch ownership enforced on every data access
- permission and reporting-scope enforcement in API and reflected in UI
- external input validated
- schema migration/constraints/indexes included when needed
- audit events included for sensitive operations
- background work idempotent/observable
- unit/integration/isolation/UI/E2E coverage appropriate
- loading/empty/error/offline/forbidden states handled
- accessibility/localization conventions respected
- API/schema docs updated
- no secrets/private evidence/salary/private payment data in logs/fixtures
- product decisions added to Decision Log

---

## 32. Decision Log

| Date | Decision | Reason/status |
| --- | --- | --- |
| 2026-12-07 | Begin comprehensive platform redesign discovery and maintain `ARCHITECTURE.md` throughout the discussion, distinguishing proposals from confirmed decisions. | Product owner requested concise brainstorming and a continuously updated formal architecture record; target architecture remains open. |
| 2026-12-07 | Target a comprehensive ERP for small and mid-sized businesses with dedicated flows aligned with their specific use cases. | Confirmed redesign positioning; business segments, module scope, and customization mechanism remain open. |
| 2026-12-07 | Include gyms, tiffin services, and restaurants within broad small-business coverage; combine comprehensive enterprise-level capability with a lightweight, dedicated experience. | Confirmed product ambition and experience requirement; individual capabilities and delivery order remain open. |
| 2026-12-07 | Reuse shared modules across industries, connect their workflows, and support configurable QR, location, and fingerprint attendance capabilities. | Confirmed composition direction; fingerprint expands the previous target-scope exclusion, while mechanisms and combination semantics remain unresolved. |
| 2026-12-07 | Defer biometric attendance device and phone fingerprint authentication discussion until later. | Explicit product owner direction; no mechanism selected. |
| 2026-12-07 | Use platform representatives to configure workflows for each business. | Confirmed assisted setup model; ongoing customer configuration rights and representative tooling/security remain open. |
| 2026-12-07 | Allow business owners to modify workflows themselves after representative-led setup. | Confirmed ongoing self-service control; delegation and change activation rules remain open. |
| 2026-12-07 | Replace the target Organization/Branch hierarchy with Business as the sole tenant and operational boundary. | Explicit product owner correction; existing schema migration remains open and historical isolation must be preserved. |
| 2026-12-07 | Allow multiple businesses per account and switching between business contexts. | Explicit product owner confirmation; access and data remain business-scoped, while combined reporting is unconfirmed. |
| 2026-12-07 | Support custom roles and extensive RBAC plus ABAC authorization in the Business-scoped redesign. | Explicit product owner decision; policy semantics, authoring rights, and implementation remain open. |
| 2026-12-07 | Allow both business owners and representatives to configure access policies, including advanced rules. | Explicit product owner confirmation; representative access and policy-author authorization limits remain open. |
| 2026-12-07 | Allow owners and representatives to create custom fields, forms, statuses, and approval steps within modules. | Confirmed customization beyond predefined settings; configuration lifecycle and implementation remain open. |
| 2026-12-07 | Support automatic workflow actions across modules. | Confirmed automation capability; individual trigger/action rules and execution semantics remain open. |
| 2026-12-07 | Owners and staff use the platform app; their customers use QR-first, Google-authenticated browser workflows without installing the operator app. | Confirmed separation of operator and end-customer channels, with a lightweight customer experience. |
| 2026-12-07 | Support purpose-specific customer QR codes and a unified QR for an app-like business browser experience. | Explicit product owner direction; customer UI configuration and detailed QR/session rules remain open. |
| 2026-12-07 | Allow owners and representatives to customize customer-facing screens and actions. | Confirmed customer experience configuration authority; tooling and publishing remain open. |
| 2026-12-07 | Base architecture discovery on universal shared modules and configurable experiences, without requiring a specific industry journey. | Explicit product owner clarification; industry classification does not restrict module availability. |
| 2026-12-07 | Provide role-specific dedicated workspaces within a Business over shared modules, governed by effective RBAC/ABAC access. | Explicit product owner confirmation; workspace composition and multi-role behavior remain open. |
| 2026-12-07 | Present one combined workspace for users with multiple roles within the active Business. | Explicit product owner selection; authorization precedence and detailed workspace composition remain open. |
| 2026-12-07 | Allow owners and representatives to create custom modules and record types as well as customize provided modules. | Explicit product owner confirmation of both capabilities; implementation and configuration lifecycle remain open. |
| 2026-12-07 | Require strictly no-code product configuration with no user code-writing facilities. | Explicit product owner constraint covering owners and representatives; internal implementation remains an engineering concern. |
| 2026-12-07 | Use draft, preview/test, and publish stages for configuration changes before live activation. | Explicit product owner confirmation; validation criteria, versioning, and in-progress workflow handling remain open. |
| 2026-12-07 | Block publication while ongoing work exists, allowing configuration only through preview/test until work completes. | Explicit product owner direction; business-wide versus affected-workflow scope and ongoing-state definitions remain open. |
| 2026-12-07 | Limit publication blocking to ongoing work in affected modules/workflows. | Explicit product owner selection; unrelated business activity does not block publication. Impact and ongoing-state rules remain open. |
| 2026-12-07 | Count all ongoing affected activity, including active subscriptions, as publication blockers. | Product owner explicitly selected broad coverage; long-lived active records receive no blanket exemption. Exact lifecycle-state mappings remain open. |
| 2026-12-07 | Limit owners/staff to the mobile app and reserve web for customer flows presented in a mobile viewport. | Explicit product owner channel decision; representative tooling and desktop URL behavior remain open. |
| 2026-12-07 | Provide representatives with mobile configuration and a QR/link entry to PC-browser configuration. | Explicit representative-channel exception to customer-only web; no owner/staff desktop dashboard added. Handoff security and channel responsibilities remain open. |
| 2026-12-07 | Require internet connectivity for business operations and exclude offline execution with later write synchronization. | Explicit product owner connectivity decision; cache and unsent draft behavior remain open. |
| 2026-12-07 | Use Google-only login for all personas and allow owners and representatives to create businesses. | Explicit product owner decisions; representative-created ownership confirmation remains open. |
| 2026-12-07 | Allow pre-created customer records with emailed continuation links and equivalent QR-driven workflow continuation. | Explicit product owner decision; verified identity association and invitation security remain to be specified. |
| 2026-12-07 | Select owner-approved, time-limited, revocable representative configuration access with auditing. | Product owner delegated the recommendation decision; initial onboarding and duration defaults remain open. |
| 2026-12-07 | Allow a person to be staff, customer, and supplier simultaneously within a Business. | Explicit product owner confirmation; relationships remain distinct from permission grants. |
| 2026-12-07 | Make finance capability selection business-configured, with both manual payment recording and online gateways available. | Product owner reiterated owner/representative configuration authority; detailed accounting contracts remain open. |
| 2026-12-07 | Use push and email notifications for the target architecture. | Explicit product owner channel selection; WhatsApp and SMS not selected. |
| 2026-12-07 | Allow multiple Business owners with OWNER granted business-scoped `ALL` in both RBAC and ABAC. | Explicit product owner decision; tenant isolation, domain invariants, and publication gates remain mandatory. |
| 2026-12-07 | Use internal team representatives only and reusable configuration templates adapted for future businesses. | Explicit product owner decisions; template lifecycle and propagation remain open. |
| 2026-12-07 | Keep person profile details separate per Business with global Google-authenticated identity. | Explicit product owner confirmation; no cross-business profile mutation. |
| 2026-12-07 | Keep applied template configurations independent of future template updates. | Explicit product owner decision; template reuse does not propagate changes to existing businesses. |
| 2026-12-07 | Use Flutter for Android and iOS. | Explicit target mobile technology and platform decision. |
| 2026-12-07 | Provide Excel/CSV import and export across all applicable data surfaces. | Explicit portability requirement; authorization, validation, privacy, and history safeguards remain mandatory. |
| 2026-12-07 | Combine per-Business subscription, modules, and usage for platform pricing. | Explicit commercial direction; prices, meters, billing periods, and enforcement behavior remain open. |
| 2026-12-07 | Launch initially in India with monthly and annual billing and read-only access after platform subscription expiry. | Explicit product owner commercial decisions; detailed expiry enforcement remains open. |
| 2026-12-07 | Migrate existing businesses and records into the redesigned platform. | Explicit product owner transition decision; mapping, validation, rollout, and recovery require planning. |
| 2026-12-07 | Consolidate each existing organization and its branches' records into one Business. | Explicit product owner mapping decision; branch-level conflicts and historical provenance require migration rules. |
| 2026-12-07 | Support INR only and multilingual UI localization. | Explicit product owner currency and localization decisions; launch language list remains open. |
| 2026-12-07 | Continue ongoing work and automation after platform subscription expiry while restricting new work. | Explicit clarification superseding blanket read-only expiry; exact continuation/new-work classifications remain open. |
| 2026-12-07 | Apply ABAC-deny precedence over RBAC allowance except OWNER `ALL`, and support field-level visibility/edit control. | Explicit product owner authorization decisions; remaining policy semantics open. |
| 2026-12-07 | Retry failed automation at most five times and alert responsible staff if unsuccessful. | Explicit product owner retry cap and failure-notification decision. |
| 2026-12-07 | Support both owner invitations and staff self-requests requiring approval. | Explicit product owner onboarding choice; identity and initial role-assignment details remain open. |
| 2026-12-07 | Support event-based, scheduled, and manual triggers with sequential, parallel, and conditional approval routing. | Explicit product owner workflow capability decisions; execution semantics remain open. |
| 2026-12-07 | Allow no-code custom dashboards/reports and prebuilt external integrations. | Explicit product owner confirmation; authorization, reporting contracts, provider catalog, and integration security remain to be designed. |
| 2026-12-07 | Use default-deny authorization with OWNER exception and apply permission changes immediately to existing sessions. | Explicit product owner decisions; enforcement mechanisms remain open. |
| 2026-12-07 | Allow restoration of previous published configuration under the same affected-work gate. | Confirmed restoration; validated new publication preserving history selected under delegated recommendation. |
| 2026-12-07 | Preserve ongoing work from interruption by access revocation while applying changes immediately to new work. | Explicit clarification of immediate enforcement; retained completion rights remain open. |
| 2026-12-07 | Use the initiating user's current permissions for automation and allow authorized failed-step resumption. | Explicit product owner decisions; ongoing-access interaction, trigger identity, checkpoints, and retry/resume details remain open. |
| 2026-12-07 | Let active workflows finish under original permissions, with current permissions used for new runs. | Explicit resolution of ongoing-work preservation versus permission freshness; snapshot and ABAC attribute details remain open. |
| 2026-12-07 | Select a business user for scheduled workflow authority and grant up to five fresh retries after manual resumption. | Explicit product owner decisions; checkpoints, scheduled-user lifecycle, and integration-triggered identity remain open. |
| 2026-12-07 | Support teams within a Business and both individual and company customer/supplier relationships. | Explicit product owner decisions; team semantics and company representation remain open. |
| 2026-12-07 | Support cross-module multi-record links and comprehensive no-code calculated fields. | Explicit product owner capabilities; integrity, access, dependencies, and evaluation contracts remain open. |
| 2026-12-07 | Use flat teams with multiple-team membership and individual/team/multiple task or record assignees. | Explicit product owner decisions; assignment responsibility and access contracts remain open. |
| 2026-12-07 | Support direct roles and explicitly inherited team roles while protecting OWNER as direct ownership. | Recommended assignment model selected under delegated authority; ABAC denial and tenant isolation remain mandatory. |
| 2026-12-07 | Allow multiple company contacts with separate permissions and automatic authenticated customer onboarding. | Explicit product owner decisions; company association and secure claiming remain open. |
| 2026-12-07 | Make all application QR codes permanent and system-provisioned without user issuance/generation. | Explicit product owner lifecycle decision; underlying resource/access validation remains required. |
| 2026-12-07 | Persist customer login across subsequent scans and browser visits. | Explicit product owner experience requirement; session implementation and exceptional invalidation behavior remain open. |
| 2026-12-07 | Use verified Google identity for associated customer-record ownership and route archived-resource QRs to the unified Business experience. | Explicit replies supersede REC-002/003 recommendations; secure pre-sign-in association and unavailable-Business behavior remain open. |
| 2026-12-07 | Adopt configuration-only templates, import preview/confirmation, authorized contact management, and equivalent-capability guided mobile/richer representative desktop builders. | Recommendations REC-001/004/005/006 adopted after omitted answers under standing delegation. |
| 2026-12-07 | Let ongoing work finish system-wide, including after account disablement or loss of scheduled-run access. | Explicit product owner completion-first rule; new work remains governed by current eligibility and permissions. |
| 2026-12-07 | Adopt public pre-login business information, configurable all/any-one approvals defaulting to all, and stale-edit conflict handling. | REC-007/011/012 adopted under omitted-answer delegation; cancellation REC-010 left open due to explicit-rule conflict. |
| 2026-12-07 | Confirm reasoned terminal cancellation, retry-exhausted runs as ongoing, started-run schedule scope, and authorized human-step reassignment. | Explicit approval of REC-013/014/015/016 resolves the prior cancellation conflict. |
| 2026-12-07 | Require explicit revalidated publication after blockers finish and start ongoing status at operational submission/activation. | Explicit approval of REC-017/018; drafts/history alone do not block publication and active subscriptions remain covered. |
| 2026-12-07 | Select native NestJS backend architecture and raw PostgreSQL without Prisma, other ORMs, or query builders. | Explicit product owner stack decision; preserve current implementation until designed migration and measure performance. |
| 2026-12-07 | Accept React/TypeScript clients, typed/versioned configured UI, and relational core plus validated JSONB custom records. | Explicit acceptance of REC-021/022/023; background processing REC-024 remains pending elaboration. |
| 2026-12-07 | Use PostgreSQL-backed durable tasks/outbox and NestJS workers for background processing. | Explicit acceptance of REC-024 after elaboration; detailed worker/lease/deployment contracts remain open. |
| 2026-12-07 | Confirm modular API/worker processes, pg driver, native Node adapter direction subject to validation, and tracked/locked plain SQL migrations. | Explicit acceptance of REC-025/026/027/028; detailed deployment and version choices remain open. |
| 2026-12-07 | Add Business-scoped RLS and versioned REST/OpenAPI contracts with typed clients and versioned configuration schemas. | Explicit acceptance of REC-029/030; application authorization and domain invariants remain mandatory. |
| 2026-12-07 | Confirm validated module definitions, canonical shared business data, and generated standard custom-module capabilities. | Explicit acceptance of REC-031/032/033; detailed contracts and master catalogs remain open. |
| 2026-12-07 | Confirm dependency-safe module disablement, server validation on every write path, and shared authorized raw-SQL query services. | Explicit acceptance of REC-034/035/036; no user code, ORM, or query-builder dependency introduced. |
| 2026-12-07 | Preserve stable record/field references, archived removed-field data, safe linked archival, scoped uniqueness, and finalized calculation snapshots. | Explicit acceptance of REC-037 through REC-042. |
| 2026-12-07 | Require epoch-millisecond primary IDs throughout the target system, replacing legacy UUID/ULID direction. | Explicit product owner addition; literal timestamps collide under concurrency, so generator/format/representation/migration decisions remain open. |
| 2026-12-07 | Use epoch-millisecond IDs with expanding alphabetic collision suffixes and global PostgreSQL-coordinated server allocation. | Explicit format selection and acceptance of other recommendations; alphanumeric IDs require correction of the incompatible BIGINT full-ID recommendation. |
| 2026-12-07 | Transport IDs as strings and preserve permanent legacy mappings plus QR/link compatibility. | Explicit acceptance of remaining recommendations, with decimal-only content superseded by alphabetic suffix format. |
| 2026-12-07 | Confirm TEXT full-ID storage, uppercase A-to-Z/AA progression, no separator, first suffix A, and globally persisted per-millisecond counters. | Explicit acceptance of REC-049 through REC-054; revisited milliseconds resume prior allocation state and do not reuse IDs. |
| 2026-12-07 | Confirm approval thresholds/deadlines, configured integration-user authority, guided mobile/visual desktop no-code editors, and localized notification templates. | Explicit acceptance of REC-055 through REC-059; detailed contracts remain open. |
| 2026-12-07 | Make all UI responsive, including appropriate PC layouts for customer web. | Explicit replacement of REC-060 and the earlier customer-mobile-only layout restriction; owner/staff mobile-only channel remains intact. |
| 2026-12-07 | Reaffirm blank no-code module creation alongside optional templates; accept the six proposed capability groups as template examples rather than a closed catalog. | Explicit product owner clarification; shared runtime and integrity rules apply to both paths. |
| 2026-12-07 | Confirm multiple record types, structured field palette, custom authorized actions, workflow lifecycle categories, conditional forms, and simulated preview/test. | Explicit approval of REC-067 through REC-072; contracts and implementation remain open. |
| 2026-12-07 | Confirm capability-based charges, OWNER/entitlement separation, disclosed usage allowances, and limit handling preserving ongoing work. | Explicit approval of REC-073 through REC-076; prices/units remain open. |
| 2026-12-07 | Require paid-change preview/billing approval and migration grace with explicit plan acceptance. | Explicit approval of REC-077/078; no live or retroactive charge authorized by architecture decisions. |
| 2026-12-07 | Use Cloudinary initially with future replacement support, WebP image format, Vercel application hosting, and daily database backups. | Explicit replacements for REC-079/080/081; document format scope, database/worker hosting details, and backup details remain open. |
| 2026-12-07 | Confirm live updates/reconnect synchronization, scoped/redacted monitoring, and isolated staged release/recovery. | Explicit acceptance of REC-082/083/084; selected provider limits require validation. |
| 2026-12-07 | Require permanently free Vercel and select Neon PostgreSQL. | Explicit budget/provider choices; current Hobby commercial-use terms and continuous-worker quotas require architecture resolution. |
| 2026-12-07 | Preview files locally and upload/attach in parallel after Save; send daily database backups to the owner by email. | Explicit user changes; protected transition/media consistency and backup packaging remain open. |
| 2026-12-07 | Preserve document formats and enable backup-failure alerts/monthly restore tests. | REC-087/090 adopted under standing omitted-answer delegation. |
| 2026-12-07 | Clarify Vercel preference, permit eligible external execution within free allowances, and confirm pending/failed upload presentation/retry. | Explicit response/acceptance of REC-091 through REC-094; host selection remains open. |
| 2026-12-07 | Make backup delivery/retention configuration-driven instead of fixed packaging/retention recommendations. | Explicit replacement of REC-095/096; scope, authority, and security controls require design. |
| 2026-12-07 | Require Vercel-only application hosting and reject Netlify/Render, including prototype use. | Explicit rejection of REC-097/098; free-tier feasibility remains unresolved and approved Neon/Cloudinary providers remain unchanged. |
| 2026-12-07 | Confirm separate global/Business backup scopes, scoped setting authority, encryption, and audited on-demand execution. | Explicit acceptance of REC-099 through REC-102; formats and restore contracts remain open. |
| 2026-12-07 | Confirm combined home, unified work inbox/search, delegated staff builders, per-user language/fallback, and safe Business switching. | Explicit approval of REC-103 through REC-108; detailed contracts remain open. |
| 2026-12-07 | Confirm configured navigation, personal preferences, shared views, bulk actions, background progress, and private online drafts. | Explicit approval of REC-109 through REC-114; authorization, publication rules, and no pre-Save upload/workflow execution remain intact. |
| 2026-12-07 | Confirm customer QR channel behavior, verified Google-email association, minimal missing inputs, protected self-editing, consequential confirmations, and own/company history. | Explicit approval of REC-115 through REC-120; duplicate/conflict and channel contracts remain open. |
| 2026-12-07 | Confirm reusable/versioned workflow blocks, safe parallel steps, per-step retries, durable waits, external-outcome reconciliation, and bounded iteration. | Explicit approval of REC-121 through REC-126; runtime/join/item and scheduling contracts remain open. |
| 2026-12-07 | Confirm timezone/calendar scheduling, missed-run policies, scoped trigger idempotency, progressive retries, and transient-only retry eligibility. | Explicit approval of REC-127 through REC-132; precise runtime/calendar contracts remain open. |
| 2026-12-07 | Confirm owner/representative setup, configurable 24-hour representative grants, permanent authorized PC entry, staff invite/request rules, and owner access visibility. | Explicit approval of REC-133 through REC-138; detailed setup/claim/grant contracts remain open. |
| 2026-12-07 | Reuse valid sessions for QR entry with silent restoration/refresh and no repeated Google prompts. | Explicit user clarification; current access authorization remains separate and mandatory. |
| 2026-12-07 | Confirm independent relationships, scoped Business-wide blocking, canonical reuse, configured invitation validity, protected owner transfer, and owner security notifications. | Explicit approval of REC-139 through REC-144; exact lifecycle/permission/expiry contracts remain open. |
| 2026-12-07 | Defer migration until explicitly requested; treat REC-145 through REC-150 as provisional planning recommendations. | Explicit owner clarification; finalize migration details when migration is requested. No execution authorized. |
| 2026-12-07 | Confirm typed policy conditions, safe missing-attribute evaluation, independent linked-resource authorization, safe denials, and synthetic policy tests. | Explicit approval of REC-151 through REC-156; OWNER and ongoing-work rules remain intact. |
| 2026-12-07 | Adopt architecture consolidation, proposed missing-section drafts, focused material-decision reviews, scenario validation and an implementation baseline. | Explicit acceptance of the document-completion method; pending product proposals remain pending and migration stays deferred. |
| 2026-12-07 | Confirm phased first-release capabilities, blank-module creation, initial integration scope, essential reporting/import/export and a controlled pilot. | Explicit approval of REC-163 through REC-168; provider selection, pending finance contracts and execution remain separate decisions. |
| 2026-12-07 | Confirm original-authority/live-fact separation, bounded child continuation, persistent-record/subscription blocker rules, transitive impact and authorized blocker visibility. | Explicit approval of REC-169 through REC-174; snapshot representation and enforcement remain detailed engineering work. |
| 2026-12-07 | Confirm shared finance, independent fulfillment/payment states, explicit allocations, optional advances/credits, reconciliation and confirmed-only payment receipts. | Explicit approval of REC-157 through REC-162; providers and detailed financial command contracts remain design work. |
| 2026-12-07 | Confirm identity-conflict review, invitation account switching, verified company representation, acting-party selection, bounded contact delegation and separate identity recovery. | Explicit approval of REC-175 through REC-180; routine unique verified association remains automatic. |
| 2026-12-07 | Confirm English/Hindi launch, interaction simplicity, initial API/dispatch/recovery targets and stale read-only offline summaries. | Explicit approval of REC-181 through REC-186; targets require verification and hosting feasibility remains unresolved. |
| 2026-12-07 | Confirm attendance combination/precedence, extended configuration-only templates, conflict-aware restoration, recovery authority and safeguarded retention. | Explicit approval of REC-187 through REC-192; B-01.1 resolved, exact security/retention contracts remain open. |
| 2026-12-07 | Select Gmail SMTP explicitly; confirm FCM, Razorpay, Business merchant ownership and integration environment isolation. | Gmail SMTP overrides incompatible Resend/sender-domain recommendations; remaining recommendations accepted. Credentials/authentication/onboarding remain design work. |
| 2026-12-07 | Consolidate remaining closure questions in ARCHITECTURE.md with owner-answer precedence and recommended defaults for blank answers. | Explicit file-answer delegation; effective QF-001 through QF-048 defaults recorded by domain, with policy/feasibility holds and execution deferrals preserved. |
| 2026-12-07 | Complete the 48-question file review and consolidate the discovery architecture baseline in ARCHITECTURE.md section 13. | QF-046 explicit owner instruction requires discussion of unmet requirements before changing course; other 47 recommendations apply under delegation. Production/policy holds remain DEP-01 through DEP-08; no execution or migration authorized. |
| 2026-12-07 | Reconcile the 30 OORG follow-up questions after owner review. Apply their recommendations and deferrals under file-answer delegation. | QF-049 through QF-078 had blank answer fields. ADR-190 through ADR-194 and AC-13 through AC-19 capture the effective workflow, builder, security, integration and pilot contracts. Existing production and migration gates still apply. |
| 2026-12-08 | Close the revised OORG follow-up review and apply the 12 recommendations and deferrals under file-answer delegation. | QF-079 through QF-090 had blank answer fields. ADR-195 through ADR-198 and AC-20 through AC-24 record the command, workflow, module and client contracts. Phase 1 design and feasibility remain next. |
| 2026-12-07 | Maintain change history in every module and archive normal deletions with restoration. | Explicit product owner decisions; audit privacy, restore validation, and domain integrity remain mandatory. |
| 2026-12-07 | Keep platform app branding while allowing business logos, colors, and customer appearance. | Explicit product owner branding direction within the shared platform. |
| 2026-12-07 | Use five-to-six-question batches with concise recommendations and adopt recommendations for omitted answers. | Explicit discovery-format update and delegated authority for unanswered items in subsequent replies; no time-based approval or production-execution authority. |
| 2026-08-22 | Multi-tenant `Organization → Location → Member` original model. | Initial blueprint. |
| 2026-08-22 | Strict tenant/location isolation, configurable RBAC, immutable financial ledger. | Engineering/product baseline retained. |
| 2026-09-09 | Product-facing operational unit is **Branch**, replacing the old Location wording in new UX/docs. | Later UI/product planning consistently uses Branch. |
| 2026-09-09 | Auth Screen has only **Continue with Google** plus themed graphics. | Latest Stitch screen direction. |
| 2026-09-09 | Organization discovery shows nearby/famous organizations, search, org detail, hierarchy/leadership information and selectable branches. | Latest onboarding direction. |
| 2026-09-09 | Global UI is light-only, Space Grotesk, canonical logo, reduced scale, clean/professional/spacious. | Latest design direction. |
| 2026-09-09 | Settings contains Profile, Organization, Roles & Permissions, Members, Subscriptions, Shift and Payroll entry cards. | Latest Org Management direction. |
| 2026-09-09 | Member configuration includes Assign Shift, Assign Subscription, salary eligibility and Salary Structure. | Latest member-management direction. |
| 2026-09-09 | Attendance includes Self Attendance, Self Record, All Records, Ongoing Activity and timeline/evidence detail. | Latest Attendance direction. |
| 2026-09-09 | Payroll/Salary Structure moves from future/non-MVP into current product scope. | Explicit later product expansion overrides old non-goal. |
| 2026-09-09 | Fees period tabs use Paid / Requested / Pending; Requested is evidence-backed unconfirmed payment; Pending includes active/recently attending members without renewed coverage. | Latest Fees direction. |
| 2026-09-09 | Multiple attendance policies managed in Settings and assigned to employees. | Replaces branch-wide attendance configuration. |
| 2026-09-09 | Reporting hierarchy is modeled independently from role permissions; team access requires both hierarchy and suitable permission. | Required to support hierarchy safely without implicit admin power. |
| 2026-09-25 | Branch admission and plan purchase use purpose-bound opaque QR invites that are permanently reusable; generating another QR never replaces or invalidates a previous one. | Supports the approved fast-join/customer journey while preserving tenant derivation, server pricing, idempotency, and auditability. |
| 2026-09-25 | QR codes are lifetime permanent by product decision; expiry inputs, expiry checks, replacement invalidation, and revocation are removed. | Printed QR displays remain valid for recurring customer use without regeneration or operator maintenance. |
| 2026-09-26 | Attendance policy applies to every active branch member, with precedence direct member override > effective role policy > branch default. | Supports different rules for people and roles without making employee status a prerequisite; sessions snapshot the resolved policy. |
| 2026-09-26 | The permanent branch join QR is also the reusable physical gate QR. Active members use it to trigger the server-determined next punch (clock-in or clock-out); non-members retain the fast-join flow. | One printed branch QR supports admission and attendance while preserving server-side membership, policy, evidence, geofence, idempotency, and tenant checks. |
| 2026-09-26 | Attendance operations use branch-local time, stable cursor pagination, live activity refresh, and deduplicated in-app/push alerts for late, incomplete, evidence-failure, and missing-clock-out events. | Keeps reporting consistent across timezones and makes operational exceptions visible without allowing notification delivery to affect attendance state. |
| 2026-09-26 | Attendance authorization uses explicit self/team/branch/all read scopes, self/all evidence scopes, and dedicated policy read/assign/manage permissions; `ATTENDANCE_CREATE_ALL` is the authorized cross-member clock-out scope. | Aligns the product permission catalog with the server-enforced authorization contract and prevents UI-only policy management or evidence disclosure. |
| 2026-09-26 | Attendance UI redesign keeps the existing bottom navigation, Space Grotesk font, and canonical Dailio logo; redesigned Attendance screens use only the logo orange, white, and black as the primary palette with compact WhatsApp-like information hierarchy. | Approved screen-by-screen UI direction for the member and attendance-policy flows. |
| 2026-09-30 | Attendance “delete” is implemented as a permissioned reversible void/removal action: the operational list hides the session while its evidence and audit history are retained. | Preserves the required attendance audit trail and avoids destructive hard deletion. |
| 2026-09-27 | The compact Dailio row standard is the baseline for all future page reworks: Dailio app bar, left-aligned tabs, compact event rows, avatar status badges, consistent spacing, and geometry-matched loading skeletons. Settings removes Workspace Settings and the large sign-out panel; sign out remains in the overflow menu. | Consolidates the approved Attendance, Fees, Payments, and Settings visual language for the remaining screens. |
| 2026-09-27 | Self Attendance removes the redundant app-bar subtitle; its Attendance Record period strip is intentionally centered, while its Today view uses a large branch-local time, concentric direct-punch/QR action control, accurate Check in/Check out/Total hrs metrics, compact policy parameters, and a live timeline for an open session. | Makes personal attendance more glanceable without changing evidence collection, server confirmation, or self-scope rules. |
| 2026-09-29 | Announcements use validated rich JSON content, permanent durable reactions, threaded soft-deletable comments, authenticated private media, and a first-position mobile feed with notification deep links. | Provides the approved simple Instagram-like announcement experience without introducing a separate social service or unscoped public media. |
| 2026-09-29 | Feeds are private participant-scoped tabs inside Announcements. Feed managers create/disband/manage participants; participant posting is configurable; post timeouts hide expired posts; report thresholds hide posts for moderation; read receipts, reactions, threaded comments/replies, notifications, and JSON stale-while-refresh cache are included. | Adds focused team communication without a separate bottom-nav destination or cross-tenant audience. |
| 2026-09-30 | The authentication entry screen uses a dark Dailio-branded hero with warm orange light arcs, `SMART ATTENDANCE IS HERE` messaging, a white Google sign-in pill, and compact legal consent copy. | Approved visual direction for the login screen; the rest of the product remains light-theme. |
| 2026-09-30 | Facing Issue opens WhatsApp with a prefilled support message; Leaves & Holidays uses branch-scoped holiday CRUD with reusable templates; attendance streaks ignore unattended configured holidays but count attendance on holidays; birthdays generate one branch announcement per member and local date through the app-open daily coordinator. | Approved scope for the Leaves, Holidays, Streak, and birthday-announcement phase. |
| 2026-09-30 | Holidays support explicit non-contiguous local dates and recurring ISO weekdays (1 Monday through 7 Sunday); streak calculations ignore every matching holiday date while attendance on those dates still counts. Attendance lists prioritize open sessions, and fee lists prioritize expiring-soon then expired then ongoing records. | Keeps calendar exceptions expressive and operational queues focused on the most urgent records. |
| 2026-09-30 | Active members of the same branch may view one another’s attendance streak summary from member profiles, the avatar profile surface, and member detail; detailed attendance records and evidence remain permission-scoped. | Makes streaks a lightweight consistency signal without exposing attendance evidence or full attendance history. |
| 2026-09-30 | Attendance policies may independently require the permanent branch QR scan for clock-in and clock-out; direct self-punch requests are rejected when enabled, while the QR gate path remains allowed. | Keeps QR requirements enforceable per resolved member policy instead of relying on the mobile UI. |
| 2026-09-30 | Every active member of a branch may open another active/inactive branch member’s profile popup and read-only detail summary, including safe identity, role, membership and subscription history; management actions and attendance evidence remain permission-scoped. | Makes avatar-to-profile discovery work consistently for all branch users without exposing credentials, notification tokens, raw role permissions or attendance evidence. |
| 2026-10-02 | Add a React + TypeScript + Tailwind member web client for QR-first access to authentication, branch attendance, subscription purchase, payment-request submission, self attendance and fees. New QR displays use HTTPS web payloads while legacy permanent Dailio QR payloads remain compatible; browser refresh sessions use an HttpOnly cookie. | Reduces the need for members to install the mobile app while reusing the existing API, tenant isolation, server-derived attendance action, evidence rules, idempotency and immutable financial workflow. Browser QR attendance requires the effective live evidence policy, but a forwarded web link is not treated as cryptographic proof of physical QR presence. |
| 2026-10-02 | Browser QR links may open a new tab, so the web client persists the access-token cache across same-origin tabs and continues to use the HttpOnly refresh cookie as the durable session authority; logout and rejected tokens clear both stores. | Prevents repeated Google sign-in during normal same-browser QR use while preserving server refresh, expiry, logout, and authorization behavior. |
| 2026-10-02 | The member web client adopts the supplied Dailio authentication and self-attendance references: dark branded login, compact branch-local attendance time/tabs/action rings/policy/timeline, shared Dailio app bar, and overflow-menu sign-out confirmation on authenticated pages. | Keeps the QR web experience visually aligned with the mobile member experience while preserving server-confirmed attendance and permission boundaries. |
| 2026-10-02 | QR admission for attendance and plan-purchase links uses an authenticated fast-join command. Users without an active membership in another organization are auto-approved and activated for the scanned branch, then continue to the original QR purpose; users already active in another organization receive a conflict instead. | Removes the unnecessary admin approval step from printed QR onboarding while preserving server-side tenant checks, idempotency, audit history, and the original attendance/financial flow. |
| 2026-10-04 | Add food-service meal slots, plan-snapshotted meal entitlements, and staff-confirmed per-slot servings; active subscriptions remain meal-eligible despite unpaid dues. Show partial payment, remaining due and owner-authorized settlement waiver as separate facts derived from immutable ledger history. | Supports mess/cafeteria operators and negotiated collection without falsifying cash receipts or changing plan terms. |
| 2026-10-04 | Add scoped 30-day meal frequency summaries and auditable waiver reversal by compensating debit; a negotiated zero due is `SETTLED`, not cash `PAID`. | Keeps serving counts useful for mess operators and preserves the distinction between collections, concessions, and later corrections. |
| 2026-10-05 | Organization Settings can edit the organization type. The saved type is synchronized into the active mobile context so switching to `FOOD_SERVICE` immediately exposes meal tools; switching away hides them while retaining existing meal data. | Lets authorized owners adapt an organization’s operating model without recreating the tenant or losing historical records. |
| 2026-10-05 | Add a permanent branch meal-attendance QR. A person without an active membership in another organization is auto-approved through the existing QR fast-join path, then chooses the meal slot and submits a server-confirmed idempotent serving; staff see compact per-slot marks and 30-day frequency in Attendance, while self-only meal access is not shown as a Settings history screen. | Supports mess counter attendance with one reusable printed QR, removes unnecessary approval for QR admission, and keeps meal history, entitlement enforcement, and operational reporting in the appropriate surfaces. |
| 2026-10-05 | Extend the central notification contract to meal operations, settlement concessions, and organization-type changes. Register device tokens through a dedicated authenticated endpoint, replay recent push deliveries skipped only for missing tokens after registration, and version/invalidate mobile caches for meal and notification read models. | Keeps new features tenant- and branch-scoped, makes push delivery resilient to first launch/token rotation, and prevents stale meal or notification screens after mutations. |
| 2026-10-05 | Meal attendance uses the shared compact attendance-row contract: circular avatar count badge, member/title badge, one-sentence last-punch subtitle, and a right-side date/today summary. Meal configuration uses the shared picker bottom sheet, consistent field spacing, circular settings icons, and the same compact visual language on web. | Keeps meal operations recognizable as attendance/settings instead of introducing a separate visual system. |
| 2026-10-05 | Meal entitlements are operational access rules: changing a plan's meal inclusion synchronizes the meal-entitlement portion of active, upcoming, paused, and draft subscription snapshots while preserving immutable financial terms, dates, and payment history. | Ensures a saved meal entitlement is usable by current members without rewriting the subscription's financial agreement. |
| 2026-10-16 | Explicit mobile Google login resets the previous account selection, and logout clears both the Dailio and Google selected-account sessions; normal backend session restoration remains automatic. | Fixes the reported inability to sign in with another account while keeping cancellation and logout cleanup safe. |
| 2026-11-09 | Member popup editing reuses the existing editor with organization-only name, phone and photo overrides; missing-clock-out reminders exclude inactive memberships and revalidate state before delivery. | Confirmed organization scope; daily reminders were traced to a historical Barari session attached to an inactive membership. |
| 2026-11-09 | Apply organization profile presentation across all scoped app pages and notification actors, and invalidate mounted tabs/cached identities after profile saves. | Fixes edited member photos and names appearing only in the member popup while other pages kept the original user profile. |
| 2026-11-09 | Flattened fee-list member identities are resolved through organization-scoped membership IDs, in addition to nested user identities. Cache version 4 invalidates earlier list presentations. | Verified the connected debug phone's previously stale fee row reloads with the saved name and photo after applying the fix. |
| 2026-11-09 | Set image upload quality to 60/100 across mobile, web and API-managed image uploads. Preserve document/PDF evidence. | User requested a consistent global image upload quality of 60%. |

---

## 33. Future Backlog

After current scope is stable:

- face recognition/liveness with explicit consent/security review
- QR/NFC/biometric attendance hardware
- trainer/classes/bookings
- workout/nutrition/member progress
- inventory/equipment maintenance
- WhatsApp/SMS/email notification channels
- recurring online mandates/provider-specific payment automation
- jurisdiction-specific GST/payroll/tax statutory compliance modules
- web owner/admin console if not already present
- platform super-admin control plane
- white-label/custom domains
- spreadsheet imports
- public API/webhooks/partner integrations

---

## 34. Ready-to-Use Codex Task Protocol

Before editing a feature, Codex must resolve:

1. Which persona/member is acting?
2. Which organization and branch own the target data?
3. Which permission is required?
4. Is the permission SELF, TEAM, BRANCH or ORGANIZATION scoped?
5. If TEAM, what reporting subtree is valid?
6. What lifecycle transition occurs?
7. Which entities/constraints/transactions are affected?
8. What retry/idempotency behavior is required?
9. What audit and notification events are required?
10. What sensitive data must be hidden?
11. What UI fields/actions/tabs/filters/states are required by the screen contract?
12. What cross-tenant, concurrency, timezone, attendance, financial or payroll edge cases apply?
13. Which tests prove the behavior?

If a material product rule is absent and the default would create irreversible financial/payroll/security behavior, do not invent it silently. Record the unresolved decision in the implementation summary and use only a clearly safe reversible default.

