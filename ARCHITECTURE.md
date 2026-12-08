# Platform Architecture

## Resume Here

**Checkpoint: 2026-12-08 · Phase 0 complete · Resume at Phase 1**

Discovery and both OORG follow-up reviews are recorded. Section 13 is the effective target baseline, including ADR-190 through ADR-198 and AC-01 through AC-24. The existing application remains on its current operational baseline. Phase 1 engineering design and feasibility evidence are the next deliverables.

**Next work when authorized**

1. Read the current `CONTEXT.md` and compare the existing repository with sections 13.2–13.8. Record legacy-to-target conflicts and preserve operational compatibility.
2. Draft the versioned schema and DTOs, NestJS module boundaries, and Business isolation and authorization design. Specify how to prove RLS scope, concurrent ID allocation, and durable execution before building the secure foundation.
3. Probe the documented free Vercel-only constraint against commercial eligibility, scheduler and worker needs. Check provider connectivity and launch file inspection with mock or sandbox inputs as authorized. Bring any unmet requirement to the owner before changing course (QF-046).
4. Use the acceptance matrix to define the design exit evidence and identify which production dependencies still need resolution before the pilot.

**Open gates:** Vercel commercial/runtime feasibility, provider and region validation, retention/recovery policy, media backup and keys, commercial terms, and implementation evidence. Migration and biometrics require explicit reopening. See sections 13.9–13.10 for the full gates and sequence.

**Keep this checkpoint current:** At each substantive milestone, update this section with what was completed, the first outstanding deliverable, open blockers, and the evidence available. Regenerate the PDF from that revision before handing off. The PDF identifies the Markdown revision it contains.

## 1. Document Control

| Attribute              | Value                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Status                 | Discovery complete; architecture baseline recorded; implementation and production readiness subject to explicit gates |
| Last updated           | 2026-12-08                                                                                                            |
| Purpose                | Formal target architecture baseline and decision history for the platform redesign                                    |
| Decision authority     | Product owner confirmation during the architecture discussion                                                         |
| Existing specification | `CONTEXT.md`                                                                                                          |

## 2. Mandate

Reconsider the application system comprehensively through iterative product and architecture discussions. Maintain this document in a formal format as the discussion progresses toward an approved target architecture.

**Reading order:** Start with section 13, the final discovery baseline, and its production/policy dependency register. Section 12 preserves the 48 closure questions and owner-answer fields. Sections 14 and 15 record both completed OORG reviews. Sections 10 and 11 provide supporting design detail, and sections 4 through 9 retain decision history. Later effective decisions supersede earlier proposals.

## 3. Decision Governance

1. Keep conversational responses concise. Present discovery questions in batches of five to six, each with a concise recommended answer, as requested by the product owner. This supersedes the earlier three-to-four-question format.
2. Under the product owner's standing delegation, adopt the stated recommendation for questions omitted from a subsequent reply, recording the decision as selected under delegated authority. Pending questions are not resolved merely because time passes. Recommendations must remain explicit and consistent with confirmed requirements; this protocol does not authorize destructive execution or production changes.
3. Update this document after each substantive architecture discussion with confirmed decisions, proposals, rationale, impacts, and unresolved questions as applicable.
4. Distinguish proposed, confirmed, and superseded decisions. Suggestions require explicit confirmation or the recorded recommendation-adoption delegation before becoming approved architecture.
5. Record confirmed changes to existing product requirements in the relevant sections and Decision Log of `CONTEXT.md` in the same change. Until explicitly revised, that file remains the governing specification for implementation.
6. Assess implications for existing users, operational history, security, data migration, compatibility, and delivery before implementing the redesign.
7. For the consolidated section 12 questionnaire, use a written product owner answer when present, otherwise its stated recommendation under the owner's explicit file-answer delegation. This supersedes the batch-only conversational format for closure. Preserve provenance, deferrals and unresolved feasibility; do not treat missing production evidence as approval or success.

## 4. Target Architecture Decision Evolution

**Historical discovery record:** The following subsections retain decisions as they evolved. Their earlier unresolved notes are reconciled by the current disposition register in section 6 and the final baseline in section 13; they do not independently reopen settled decisions.

The confirmed target decisions are specified below. Detailed contracts, module catalogs, operational targets, and migration implementation remain open. Legacy product features and technical choices are background context unless explicitly reaffirmed here.

| Area                                            | Status                                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Product vision, audience, and core problem      | ERP direction and small-to-mid-sized business audience confirmed; priority problems open                                                        |
| Scope, modules, and primary workflows           | Universal shared/custom modules and configurable automation confirmed; detailed module/action catalogs open                                     |
| Identity, tenancy, ownership, and permissions   | Business tenancy, account switching, custom roles, and extensive RBAC/ABAC confirmed; detailed policy model open                                |
| Domain model and data lifecycle                 | Business boundary, profiles, teams, counterparties, custom records, history, and archive/restore confirmed; schemas open                        |
| Application channels and user experience        | Owner/staff app and QR-first customer browser experience confirmed; detailed channel and UI contracts open                                      |
| Services, integrations, and infrastructure      | NestJS modular API/workers, raw PostgreSQL, Flutter/React, outbox, and prebuilt integrations confirmed; deployment details open                 |
| Security, privacy, reliability, and performance | RBAC/ABAC, RLS, original-permission continuation, bounded retries, and measured-performance goal confirmed; detailed contracts and targets open |
| Migration, rollout, and acceptance criteria     | Existing organization maps to one Business; history preservation confirmed; conflict resolution and rollout plan open                           |

### 4.1 Product Vision and Audience

**Confirmed:** The platform is intended to become a comprehensive enterprise resource planning (ERP) platform for small and mid-sized businesses. Each supported business use case shall receive a dedicated operational flow aligned with its actual requirements.

The ERP direction expands the earlier organization-management positioning. It does not, by itself, confirm individual ERP modules, supported industries, implementation technology, or a mechanism for tailoring workflows.

**Unresolved:** Shared-module requirements, priority operational problems, launch scope, and the configuration model for dedicated business experiences. No industry-specific journey is required as the architectural foundation.

### 4.2 Business Coverage and Experience Requirements

**Confirmed audience:** The long-term scope covers small businesses across industries. Gyms, tiffin-service businesses, and restaurants are explicitly included as examples; these examples do not establish a launch order or an exhaustive industry list. The previously confirmed small-to-mid-sized business audience remains applicable.

**Confirmed capability ambition:** Provide enterprise-level capabilities and comprehensive coverage of the features each supported business needs. Specific capabilities and their acceptance criteria must be defined through business workflow discovery; comprehensive coverage is a product ambition, not a completed feature specification.

**Confirmed experience requirement:** Deliver a lightweight, dedicated experience appropriate to the business's actual operations, while retaining the required depth of capability. Both operational completeness and simplicity are design requirements.

**Confirmed architecture direction:** Shared modules are reusable across business types and compose into business-specific experiences. Business type must not impose a fixed feature bundle that prevents a business from adopting another applicable module. Detailed module boundaries, configuration mechanisms, and application packaging remain undecided. Progressive disclosure of advanced controls remains a proposal.

**Unresolved:** Whether "lightweight" primarily concerns interaction simplicity, setup effort, runtime performance, application size, or all of these; measurable experience targets will be established during discovery.

### 4.3 Shared Modules and Cross-Module Composition

**Confirmed:** Businesses may adopt applicable shared capabilities irrespective of industry. For example, both a restaurant and a gym may use the same attendance capability, presented within their respective dedicated experiences.

**Confirmed clarification:** Shared modules, rather than predefined industry journeys, are the foundation of the platform. Any kind of business may use the available modules irrespective of industry classification. Dedicated experiences are assembled through business configuration; they are not separate industry-specific implementations or mandatory industry bundles. Business examples in this document illustrate possible configurations and do not define privileged or exclusive product paths.

Modules must support connected operational workflows rather than function as isolated applications. Ownership of shared entities, module dependencies, cross-module contracts, consistency rules, authorization, and audit behavior must be specified before implementation. The requirement does not select microservices, a plugin framework, or any other deployment mechanism.

### 4.4 Configurable Attendance Methods

**Confirmed:** Attendance must support configurable combinations of methods and evidence requirements. The product owner explicitly identified QR, location, and fingerprint capabilities, including QR with location for a restaurant and fingerprint with location for a gym. These combinations are examples, not industry restrictions.

**Scope change:** Fingerprint capability is now part of the target architecture discussion, expanding the previous baseline that excluded biometric hardware integration. This confirms the capability requirement but does not select hardware, vendors, biometric storage, or an implementation approach.

**Unresolved:** Whether a configured combination requires every method or permits alternatives; assignment scope of attendance policies; whether fingerprint refers to a dedicated attendance device, a phone's biometric authentication, or both. Phone biometric authentication and biometric attendance hardware must be evaluated as distinct mechanisms.

**Discussion deferred (2026-12-07):** At the product owner's request, defer biometric device and phone fingerprint authentication discussion until a later session. Retain the attendance extensibility requirement; do not select or implement a biometric mechanism at this stage.

### 4.5 Representative-Led Business Configuration

**Confirmed:** A platform representative configures workflows for each business. The dedicated operational experience is therefore provisioned through assisted configuration rather than requiring the business to design its initial workflows.

**Confirmed ongoing control:** Business owners may modify their workflows themselves after the representative's initial setup. Routine workflow changes do not require going through a representative.

**Confirmed business creation:** Both business owners and platform representatives may create businesses. Ownership assignment and confirmation when a representative creates a business require further specification.

**Confirmed representative affiliation:** Representatives belong to the platform's internal team. External representative partners are not included in the target model.

**Confirmed reusable templates:** Representatives may save reusable configuration templates and modify them for future businesses. Applying a template produces an independent business configuration; subsequent template changes do not propagate to that Business. Under the omitted-answer delegation, templates include module definitions, forms, workflows, roles/policies, dashboards, and branding configuration, but exclude operational records and credentials. Catalog ownership and versioning remain to be specified.

**Selected representative access policy (product owner delegated decision):** Access to an existing Business requires owner approval, is scoped to the authorized configuration work, expires after an explicit period, and can be revoked by the owner before expiry. There is no permanent unrestricted representative access by default. Record access grants, revocations, expiry, and configuration changes in the audit trail. Operational or sensitive data access is not implied by configuration access. The PC QR/link handoff does not bypass these requirements.

**Unresolved:** Access duration defaults and renewal UX, initial onboarding before ownership confirmation, configuration tools, reusable setup templates, and delegation of configuration rights to other business administrators.

### 4.6 Business Tenancy and Account Context

**Confirmed core model:** `Business` is the sole business-level tenant and operational boundary. The target platform has no Organization-to-Branch hierarchy or equivalent mandatory parent-child business structure. This replaces the previous Organization/Branch tenant model for the redesign; it does not imply the absence of users, operational records, or module-specific entities.

**Confirmed account behavior:** One account may access multiple businesses and switch between them. Each selected business provides its own configured modules, workflows, and dedicated experience. The account-to-business relationship does not create a parent organization or establish cross-business access to records.

**Isolation requirement:** Business-owned records and operations must be scoped to the authorized business. Switching must resolve that business's permissions and configuration and isolate caches and displayed data. A shared account must not implicitly merge business records or authorize cross-business operations.

**Unresolved:** Business membership and role structures, representative access, ownership lifecycle, whether combined reporting is desired, and migration of existing organizations, branches, memberships, and historical records. No migration or destructive schema change is authorized by this discovery decision.

**Confirmed ownership and profiles:** A Business may have multiple owners. A person's profile details are separate per Business while Google-authenticated identity remains global. Editing a business-specific profile must not silently modify another business's profile or the person's authentication identity. Ownership transfer, removal, and initial claim procedures remain to be designed.

### 4.7 Authorization: Custom Roles, RBAC, and ABAC

**Confirmed:** The platform shall support custom roles and make extensive use of both role-based access control (RBAC) and attribute-based access control (ABAC). Fixed role names alone shall not define the target authorization model.

RBAC expresses permissions granted through role assignments. ABAC evaluates access using applicable attributes and policy conditions. Both operate within the authorized Business boundary; neither a role assignment nor an attribute condition implicitly permits access to another business.

**Design requirements:** Protected operations require server-side authorization, including direct API requests and workflow-triggered actions. Attribute values used for authorization must come from validated, authoritative sources. UI visibility shall reflect effective access but shall not constitute authorization.

**Confirmed policy authors:** Both business owners and platform representatives may configure access policies, including advanced rules. This confirms policy-authoring capability for both personas; it does not establish unrestricted representative access, a right to grant oneself access, or authority to change platform security invariants.

**Confirmed OWNER invariant:** Each Business owner has `ALL` permitted under both RBAC and ABAC within that Business. Ordinary configurable access policies must not reduce OWNER's full business access. This does not grant cross-business or internal platform-administration access and does not bypass domain validation, immutable history, or the confirmed publication gate. The target OWNER policy representation and safeguards for assigning or removing ownership remain to be specified.

**Confirmed conflict precedence:** For non-owner access, an ABAC denial overrides an RBAC grant. OWNER retains the confirmed business-scoped `ALL` exception. Exact evaluation semantics for other policy combinations and default outcomes remain open.

**Confirmed field-level control:** Permissions may govern individual fields, including visibility and read-only versus editable access. These restrictions must be enforced in server reads and writes, not only in workspace presentation; import/export, customer screens, and automation must respect their applicable authorization context.

**Confirmed default outcome:** Deny access unless an applicable permission explicitly allows it, retaining OWNER's business-scoped `ALL` invariant. An ABAC denial still overrides an RBAC allowance for non-owners.

**Confirmed permission freshness, clarified:** Permission changes take effect immediately for new work, including for already authenticated users. Access revocation must not interrupt existing ongoing work. Existing sessions and cached workspaces must not preserve revoked access to unrelated or new work. Authoritative server enforcement and prompt authorization and presentation refresh are required.

**Confirmed ongoing-access resolution:** An already-running workflow finishes using its original permissions, including when its initiating account is disabled or loses access. New workflow runs resolve current permissions and account eligibility. Retained authority is scoped to completion of existing work and does not grant permission to start unrelated work or access another Business. Permission snapshot representation, ABAC attribute treatment, and required human-interaction handling remain open; retaining authorization does not freeze domain data or bypass business validation.

**Unresolved:** Permission catalog, role scopes, supported attribute categories and operators, authorization and delegation limits for policy authors, remaining policy-composition cases, policy versioning, and attribute-change propagation mechanisms. No particular policy engine or production dependency is selected.

### 4.8 Business-Level Module Customization

**Confirmed:** Business owners and platform representatives may create custom fields, forms, statuses, and approval steps within modules, beyond predefined settings. These customizations form part of the business's dedicated operational experience and are scoped to that Business.

**Confirmed extension:** Business owners and platform representatives may also create entirely new business-scoped modules and record types, in addition to customizing platform-provided modules. Custom modules may define their own fields and workflows and connect to other modules. An equipment-maintenance module was discussed as an illustrative example, not a mandatory launch module.

**Confirmed blank-start clarification:** Starting a module does not require choosing a template or modifying a named built-in module. Owners and representatives may begin with a blank definition and configure the module through the same no-code capabilities. The products, orders, inventory, bookings, workforce, and finance groups discussed later are acceptable template examples, not an exhaustive or restrictive set of module types.

This confirms product-level module and record-type creation. Configuration is strictly no-code as defined in section 4.12. Physical database schema generation and plugin deployment mechanisms remain undecided internal implementation matters.

**Unresolved:** Supported field types and validation, custom record relationships, relationships to shared entities, module registration and navigation, custom permissions and ABAC attributes, status-transition constraints, approval assignment and escalation, configuration permissions, versioning, publishing, rollback, and treatment of existing records or in-progress workflows after configuration changes. Platform-provided and custom modules must preserve server authorization, tenant isolation, audit history, and financial and operational integrity.

### 4.9 Cross-Module Workflow Automation

**Confirmed:** Workflows shall support automatic actions across modules. Business events may trigger connected operational actions without requiring users to repeat the same work manually in each module.

An illustrative flow discussed is a delivered tiffin order triggering stock updates, charge creation, and customer notification. This confirms the automation capability, not a universal rule that delivery is the inventory deduction or billing point for every business. Specific triggers, timing, conditions, and actions must be defined per workflow.

**Design requirements:** Automated actions must enforce Business scope, effective authorization, domain validation, auditability, and retry safety. They must preserve financial history and operational invariants. The acting identity, execution context, duplicate prevention, partial-failure handling, and reliable handoff between committed operations and asynchronous actions must be specified before implementation.

**Confirmed failure handling:** Failed automation supports automatic retries, with at most five retries after the initial attempt. If it remains unsuccessful, alert the responsible staff. Retries must not duplicate already committed effects. Each authorized manual resumption receives a fresh allowance of up to five automatic retries. The retry unit, eligible failure categories, delay/backoff, alert recipients, and manual recovery controls remain to be defined.

**Confirmed execution authority:** New automation runs resolve the initiating user's current permissions, not a dedicated Business automation identity. Scheduled and integration-triggered workflow configuration specifies the business user whose permissions are used. Check that user's current eligibility and permissions at run start; once running, a workflow completes under its original permissions, as clarified in section 4.7. Trigger authentication, user selection permissions, and scheduled/integration-user lifecycle handling require detailed design.

**Confirmed scheduled-work continuation:** Losing access or account eligibility must not interrupt an existing scheduled workflow run. Its original authority remains scoped to completion of that run. This does not grant authority to start future runs; new-run eligibility is evaluated separately. The specific user-facing handling of ineligible future runs remains open.

**Selected parallel-approval completion under omitted-answer delegation:** Configure whether all parallel approvers or any one approver must approve; default to all. Rejection, abstention, and changes to the approver set still require design.

**Confirmed manual recovery:** Authorized staff may resume execution from the failed step while preserving completed steps and effects. Resumption must not replay already completed actions and provides a fresh allowance of up to five automatic retries. Checkpoint storage, authorization to request resumption, concurrency control, and continuation under changed configuration require design. Resuming staff authorization and retained execution authority of the existing workflow are distinct concerns.

**Confirmed trigger categories:** Support event-based, scheduled, and manual workflow triggers. Schedule timezone, duplicate prevention, catch-up behavior, and manual invocation authorization require specification.

**Confirmed approval routing:** Support sequential approval steps, parallel approvers, and conditional routing through no-code controls. Parallel completion supports everyone, anyone, or a configured minimum count (K of N); validate thresholds. Configure approval deadlines, reminders, and escalation without automatic cancellation of ongoing work. Approver resolution, rejection/abstention handling, separation of duties, delegation, and escalation authority require detailed design.

**Unresolved:** Detailed trigger and action catalogs, conditions, execution order, synchronous versus asynchronous boundaries, schedule semantics, cycle prevention, compensation, and permissions at configuration and execution time. No event-bus product, distributed service architecture, or automation engine is selected.

### 4.10 Operator App and QR-First Customer Experience

**Confirmed personas:** The platform's direct customers are business owners and their staff. Their end customers interact through a separate, lightweight browser experience without installing the operator app.

**Confirmed operator channel:** Business owners and staff use the mobile app exclusively for their authorized business operations. There is no owner/staff web dashboard in the target scope. The mobile app shall use Flutter and support both Android and iOS. Representatives have the separate configuration channel described below.

**Confirmed end-customer channel:** End customers scan a QR code and use the resulting browser UI, authenticating with their Google account to complete the business's intended customer workflow. The customer experience must minimize steps and provide an app-like feel within the browser. QR scanning opens the relevant experience; it does not itself establish identity, authorize an operation, or constitute a confirmed business transaction.

**Confirmed authentication scope:** Google is the sole login method for everyone, including owners, staff, representatives, and end customers.

**Confirmed assisted customer onboarding:** Staff may create a business-scoped customer record before the customer has signed in. This sends an email continuation link. After Google login, the customer continues the intended business flow through the same underlying experience available from the corresponding QR entry. QR entry must also support continuation against a pre-created customer record. Email and QR are entry channels, not separate implementations of the business flow.

**Identity requirements:** Pre-created customer records must not create duplicate global authenticated identities. Claiming or associating a record requires server-verified identity and authorization; possession of a forwarded email link or QR alone must not expose another customer's record. Customer-specific association and invitation rules require further design.

**Confirmed identity clarification:** The customer's verified Google account establishes their identity and ownership of their associated customer record; do not add a separate claim-approval step when that association is established. This answer replaces REC-002's proposed mandatory email-mismatch correction procedure. The binding mechanism for a record created before first sign-in remains to be specified; authentication alone does not identify which arbitrary unlinked record belongs to the user or authorize claiming another person's record.

**Confirmed customer onboarding:** Customer onboarding is automatic after the required Google authentication and validated flow resolution; do not introduce a customer approval queue. This does not replace the separately confirmed approval path for staff self-requests or permit automatic claiming of another customer's existing record.

**Confirmed QR lifecycle:** All application QR codes are permanent and provisioned automatically by the system as part of the applicable business/resource lifecycle. They are already available where needed; users do not issue or generate them manually. Do not offer expiring or user-revocable QR modes. Permanent QR availability is separate from authorization to the resolved business, resource, or operation; it does not bypass current domain/access checks. If the target resource is archived, the same QR acts as that Business's unified QR and opens its customer experience, rather than showing only an unavailable resource. This does not expose archived/private record contents or transfer the QR to another Business. Resource coverage, provisioning timing, restoration routing, and behavior when the Business itself is unavailable remain to be designed.

**Confirmed customer session experience:** After the first Google login, keep the customer signed in across subsequent scans and browser visits rather than prompting on each flow. Persist and restore the application session and renew credentials without unnecessary interaction. The technical credential/session mechanism and behavior on logout, invalid credentials, account disablement, or cleared browser storage remain to be specified; persistent experience does not require treating a Google token as permanently valid.

**Explicit all-QR session clarification:** Customer and representative QR/link entry reuse an already valid application session. Restore/refresh silently when possible; request Google sign-in only when no valid session can be restored, not on every scan. QR navigation must not clear Google selection, sign the user out, or force an account chooser. Explicit logout/account switching remains separate. Evaluate current Business/representative access independently; an expired grant does not itself mean the person's Google identity must be reauthenticated. Apply this per browser/client session without embedding credentials in permanent QR links.

**Confirmed responsive customer web, superseding mobile-only layout:** Every UI must respond appropriately to its screen size. Customer web adapts to phone, tablet, and PC with appropriate layouts rather than a narrow mobile viewport centered on desktop. Responsive delivery remains one configured customer experience, not separate business products. Owners/staff remain mobile-app-only; representatives retain their separately approved desktop configuration channel.

**Confirmed representative channels:** Representatives use the mobile app and a QR/link entry that they open in a PC browser to perform business configuration work. This is an explicit exception to the previously stated customer-only web restriction. It does not establish a general owner/staff desktop dashboard.

**Selected builder presentation under omitted-answer delegation:** Use guided configuration controls on mobile and a richer desktop editor for representatives, retaining the same configuration capabilities. Desktop convenience must not remove confirmed owner configuration capabilities from mobile.

**Unresolved representative handoff:** QR/link generation, Business and configuration context transfer, desktop authentication, link lifetime and reuse, device/session binding, and the division of configuration work between mobile and desktop remain to be defined. A handoff URL alone must not grant unauthorized access to a Business or sensitive data.

**Confirmed QR entry modes:**

- Purpose-specific QR codes open the relevant customer task or flow.
- A unified QR opens an app-like browser entry point for the business's available customer workflows.

The configured business workflow determines the customer-facing task and required interaction. QR entry, Google authentication, and continuation must preserve the intended Business and flow. Customer-visible data and actions remain server-authorized and limited to the applicable workflow and identity.

**Confirmed customer experience configuration:** Both business owners and platform representatives may customize customer-facing screens and actions for purpose-specific QR flows and the unified browser experience. Customer UI configuration must remain consistent with the underlying business workflow and server-authorized actions.

**Selected pre-login visibility under omitted-answer delegation:** Public business information may appear before login. Personal information and customer actions require Google-authenticated access.

**Unresolved:** QR purposes and target granularity, provisioning timing, supported customer UI customization controls, pre-login public content, persistent-session implementation, email-invitation lifecycle and security, required confirmations, customer relationship modeling and record claiming, and workflows behind the unified entry point.

### 4.11 Role-Specific Business Workspaces

**Confirmed:** Dedicated experiences vary by role within the same Business. Different roles may receive different workspaces suited to their responsibilities while using the same shared modules and underlying business workflows.

Workspace presentation must respect the active Business, configured experience, and effective RBAC/ABAC authorization. A configured screen or action must not grant access that server-side policy denies. Role-specific presentation does not create separate tenant hierarchies or duplicate module implementations.

**Confirmed multi-role behavior:** A person with multiple roles receives one combined workspace within the active Business, rather than switching between role-specific workspaces. Combined presentation remains subject to effective authorization; it does not establish RBAC/ABAC grant-merging or deny-precedence rules.

**Unresolved:** Workspace composition controls, assignment rules, deduplication and ordering of shared views and actions, attribute-dependent presentation, default landing views, and behavior when permissions change during an active session.

### 4.12 Strictly No-Code Configuration

**Confirmed:** The platform shall not expose any facility requiring or allowing users to write code. This applies to business owners and platform representatives configuring modules, record types, fields, forms, statuses, approvals, workflows, automations, access policies, workspaces, and customer-facing screens and actions.

Supported behavior must be expressed through structured configuration controls. User-authored scripts, SQL, executable snippets, and textual programming or policy-expression editors shall not be offered as advanced configuration paths. Platform engineers may implement internal code; this decision governs product-facing configuration capabilities.

**Unresolved:** Builder interaction design, available structured conditions and calculations, supported action catalog, configuration validation and limits, preview, and publishing. Custom module creation remains confirmed within the capabilities supported by the no-code configuration model.

### 4.13 Configuration Review and Publication

**Confirmed:** Configuration changes follow `DRAFT -> PREVIEW/TEST -> PUBLISHED`. Owners and representatives can review and test proposed changes before making them effective for live operations. Editing or previewing a draft must not itself alter the published configuration or execute real operational side effects.

**Confirmed publication gate:** Publication is allowed only when there is no ongoing work in the affected modules or workflows. Unrelated business activity does not block publication. While affected work is ongoing, configuration may progress only through preview/test; publication is blocked. The product owner selected this gate rather than allowing publication while affected work continues under an older version.

**Confirmed breadth of ongoing work:** All ongoing activity in the affected scope counts, including long-lived active subscriptions as well as unfinished orders, payments, approvals, and open attendance sessions. There is no general exemption for long-lived active records. Historical completed records are not ongoing merely because they are retained.

**Operational implication:** A change affecting active subscriptions may remain unpublishable until those subscriptions end. No force-publish bypass, automatic cancellation, or automatic migration of ongoing activity has been approved.

**Unresolved impact and state rules:** The rules for identifying affected modules and workflows, including cross-module dependencies, remain undefined. Each module must map its lifecycle states to the confirmed broad ongoing-work rule; the treatment of persistent relationships and states without a natural end requires further specification.

**Concurrency requirement:** The server must enforce the gate at activation and prevent a race in which new work starts after the check but before publication. The admission/locking mechanism and behavior of new requests during activation remain undecided.

This lifecycle applies to configurable modules, record types, forms, workflows, automations, access policies, workspaces, and customer experiences. Publication remains subject to the acting person's authorization within the Business; the lifecycle does not establish a separate approval persona or four-eyes review requirement.

**Confirmed configuration restoration:** Authorized users may restore an earlier published configuration, subject to the same affected-ongoing-work gate. Under the product owner's delegated recommendation, restoration creates a new publication based on the selected prior version, preserving version history and audit records. Validate compatibility with current records, modules, policies, and integrations and use draft/preview/test before activation. Restoration changes configuration only; it does not reverse financial entries, erase audit history, or undo completed business operations.

**Confirmed publication after completion:** When blockers finish, revalidate and require an explicit authorized Publish action. Do not automatically publish a configuration merely because it reached preview or became eligible.

**Unresolved:** Impact analysis and ongoing-state definitions, required validation and test criteria, preview data isolation, publication permissions, version storage, concurrent edits, activation consistency, and compatibility of historical records with new or restored configuration.

### 4.14 Connectivity Requirement

**Confirmed:** Business operations require an internet connection. Offline transaction execution and queued writes for later synchronization are not part of the target scope.

**Design requirements:** Network loss must be communicated clearly. Operations must not appear server-confirmed before server acceptance. Retries after interruption must preserve idempotency where an earlier request may already have succeeded. Publication and access-policy enforcement continue to require server validation.

**Unresolved:** Whether read-only cached content is displayed during disconnection, reconnect behavior, and handling of unsent form drafts. None of these may imply offline authorization or confirmed transactions.

### 4.15 Multiple Relationships Within a Business

**Confirmed:** The same person may simultaneously be staff, a customer, and a supplier within one Business. These relationships must not be treated as mutually exclusive personas or require separate authenticated accounts.

**Confirmed staff onboarding:** Support both owner invitations and staff self-requests requiring approval. Requesting access must not itself grant staff permissions. Invitation identity checks, approval permissions, duplicate handling, and the assigned initial roles remain to be specified.

Relationship data and role-derived access remain distinct concerns: having a customer or supplier relationship does not by itself establish staff permissions. The record structure and rules for unclaimed people and non-person suppliers remain open.

### 4.16 Configurable Finance and Payments

**Confirmed configuration principle:** Business owners and representatives choose and configure the finance capabilities appropriate to the Business. Do not impose a single platform-wide choice between full accounting and a smaller invoicing/payments/expenses/balances experience. This defines how available capabilities are selected, not a complete specification of the platform's accounting features or compliance commitments.

**Confirmed payment capability:** Support both manual payment recording and online payment gateways. Which methods are enabled and how they participate in business workflows are configurable per Business. Gateway selection, settlement handling, and detailed finance capability contracts remain open. Financial validation, immutable posted history, and server-authorized payment confirmation remain mandatory regardless of configuration.

### 4.17 Notification Channels

**Confirmed:** Support app push and email notifications. WhatsApp and SMS are not selected for the target scope. Customer invitation/continuation emails use the confirmed email channel. Event coverage, recipient preferences, delivery policies, and customer browser-push support remain to be specified.

### 4.18 Data Import and Export

**Confirmed:** Provide Excel/CSV import and export broadly across all applicable data surfaces, including configured/custom records where relevant. Treat data portability as a cross-module platform capability rather than a feature limited to selected industry modules.

**Design requirements:** Imports must enforce Business scope, permissions, input validation, and domain transitions. Exports must enforce the caller's authorized record and field scope. Financial history, audit records, private media, and sensitive personal data retain their existing protections; import/export does not authorize direct overwrites or unrestricted disclosure.

**Selected import interaction under omitted-answer delegation:** Preview field mappings and row errors, then explicitly confirm create/update behavior. Do not silently merge records.

**Unresolved:** Exact spreadsheet formats, module-specific mappings, custom field support, duplicate detection, partial failures, command idempotency, bulk processing, and export auditing.

### 4.19 Platform Commercial Model

**Confirmed:** Platform pricing combines per-Business subscription, enabled-module, and usage dimensions. This concerns charges from the platform to businesses, separate from each Business's configurable customer-facing finance and payment workflows.

**Confirmed custom-module pricing basis:** Apply module charges through enabled platform capabilities rather than user-chosen module names, alongside Business subscription and usage. Renaming or recreating a module must not evade a capability entitlement; defining a module is distinct from authorizing its platform operations.

**Confirmed OWNER/entitlement separation:** OWNER ALL does not bypass platform entitlements or restrictions on new work. Preserve authorized reading and completion of existing work.

**Confirmed usage direction:** Meter disclosed workflow runs, integration calls, message delivery, and storage with bundled allowances, not ordinary clicks or views. Exact units, counting points, rates, and duplicate/retry treatment remain open.

**Confirmed limits and paid changes:** Warn before limits and restrict new starts when reached; ongoing work and authorized reading continue. Do not incur unapproved paid overages silently. Preview the pricing/entitlement impact of configuration changes and require explicit approval from a billing-authorized user before new paid commitments take effect. Ordinary configuration access does not imply billing authority.

**Confirmed migration billing transition:** Provide a migration grace period, usage/plan preview, and explicit plan acceptance without surprise retroactive charges. Duration, eligibility, and commercial terms remain open.

**Confirmed launch and billing:** Launch in India. Offer both monthly and annual billing periods. International launch is not selected for the initial scope.

**Confirmed expiry behavior, clarified:** When a Business's platform subscription expires, existing ongoing work continues, including its necessary actions and automation; starting new work is restricted. Retain authorized reading access. This replaces the earlier blanket read-only interpretation: completion of ongoing work may still require writes. Do not confuse platform subscription expiry with subscriptions a Business sells to its customers.

**Unresolved expiry boundary:** Define which operations constitute new work versus continuation, including new child records generated by an existing workflow, customer submissions against existing records, configuration changes, renewal, and subscription reactivation. The platform must not silently cancel ongoing work on expiry.

**Unresolved:** Plans, price points, usage meters, entitlements, trials, invoicing, proration, usage-limit behavior, renewal/reactivation, and the exact treatment of automations, customer submissions, configuration publishing, and in-flight writes during expiry. No specific price or billing formula is selected.

### 4.20 Existing-System Migration

**Confirmed:** Migrate existing businesses and records into the redesigned platform. Each existing organization becomes one Business, including its branches' records; do not create a separate Business for each existing branch. The target Business model does not retain a branch hierarchy. A separate fresh-start product that leaves existing users permanently on the old system is not the selected transition strategy.

Migration must preserve global identities, business isolation, operational history, financial and audit integrity, and relevant media references. This direction does not authorize destructive schema changes, data merging, or an immediate cutover.

**Unresolved:** Consolidation of branch-specific memberships, roles, policies, numbering, and settings into the Business; preservation of historical source provenance without reintroducing a live branch hierarchy; profile and permission conversion; record compatibility; staged rollout; validation/reconciliation; backups; rollback; downtime expectations; and treatment of existing client versions. Branch-local uniqueness and timezone assumptions require explicit migration rules.

### 4.21 Currency and Localization

**Confirmed currency:** Support INR only in the initial target scope. Preserve integer minor-unit money representation and domain validation.

**Confirmed localization:** Support multiple UI languages through localization. The product owner has not selected an exhaustive launch language list. Localization must cover mobile and customer browser experiences, and its interaction with configurable labels, forms, templates, and messages requires design.

**Unresolved:** Launch languages, fallback and language-selection behavior, translations for user-configured content, and responsibility for providing translations. Localization does not imply multi-currency support.

### 4.22 Configurable Dashboards and Reports

**Confirmed:** Business owners and representatives may build custom dashboards and reports from permitted module data through no-code configuration. These capabilities are shared across businesses and must accommodate applicable custom modules and fields.

Saved report definitions and dashboard layouts do not grant data access. Execution, aggregates, cross-module combinations, field selection, and exports must honor the viewer's effective Business-scoped authorization without leaking restricted fields or records.

**Unresolved:** Supported metrics, aggregation and relationship controls, chart types, refresh behavior, performance limits, saved-view sharing, and localization.

### 4.23 Prebuilt External Integrations

**Confirmed:** No-code workflows may connect to external services through platform-provided prebuilt integrations. This capability does not introduce user-authored code, generic script execution, or an unrestricted technical request editor.

**Design requirements:** Integration credentials and access must be Business-scoped where applicable, kept out of user-visible configuration exports and reusable templates, and protected independently of workflow layout. External actions must obey authorization, domain validation, audit, and retry/idempotency requirements.

**Unresolved:** Initial providers, supported triggers/actions, connection authorization, credential rotation/revocation, inbound event verification, rate limits, failure recovery, and integration usage metering. No individual vendor or integration is selected by this capability decision.

### 4.24 Teams Within a Business

**Confirmed:** Support teams as staff groupings within a Business. Teams do not create another tenant level or restore the Organization/Branch hierarchy. Departments are not selected as a separate grouping model.

**Confirmed structure:** Teams are flat, with no nested subteams. One person may belong to multiple teams within the Business.

**Selected role-assignment policy (product owner delegated decision):** Assign ordinary custom roles directly to individuals and/or to teams. Members inherit the roles explicitly assigned to their teams; combine those grants with direct assignments and then enforce the confirmed ABAC-deny precedence and default-deny rules. OWNER remains a protected direct ownership assignment and is not granted through team inheritance. Changes to team membership or role assignment apply immediately to new work, subject to the original-permission completion rule for active workflows.

**Confirmed assignments:** Tasks and records may be assigned to individuals, teams, or multiple assignees. Assignment alone does not grant access unless an explicit RBAC/ABAC policy provides it. Assignment, execution authority, and approval rules are distinct concepts.

**Unresolved:** Team-based record scope, membership lifecycle, assignment responsibility and completion rules, team-role management permissions, and team-specific workspace composition.

### 4.25 Individual and Company Relationships

**Confirmed:** Customers and suppliers may be individuals or companies. A company customer/supplier record represents a relationship within the Business; it does not automatically create a platform Business tenant or a Google-authenticated account.

**Confirmed company contacts:** A company customer or supplier may have multiple contact people with separate permissions. Each person's authority to act for the company must be represented explicitly rather than assuming all contacts share unrestricted access.

**Selected contact management under omitted-answer delegation:** Authorized business staff manage company contacts. Company contacts may manage contacts only when explicitly granted delegated permissions.

**Unresolved:** Contact creation and association, company representation authority, deduplication, and relationship-specific profile/contact data.

### 4.26 Cross-Module Record Relationships and Calculations

**Confirmed record relationships:** Custom records may link to records in other modules, including multiple linked records. Relationship access, lookups, selection, reporting, and automation must respect Business isolation and applicable record/field permissions.

**Confirmed calculated fields:** Provide comprehensive calculated-field capabilities through no-code controls, including totals, date differences, percentages, and conditional values. The product owner's request for broad calculation coverage does not introduce code editors or an arbitrary scripting escape hatch.

**Unresolved:** Exact relationship cardinalities and integrity rules, supported calculation operators and value types, related-record aggregation, dependency tracking, cycle prevention, null/error handling, evaluation limits, recalculation timing, localization, and historical snapshot behavior. A derived value must not reveal data the viewer is not authorized to access, and recalculation must not silently rewrite immutable financial history.

### 4.27 Audit History and Restorable Archives

**Confirmed audit coverage:** Every module, including custom modules, maintains record change history showing who changed what and when. Authorization, Business context, and safe field handling apply to audit reads and writes; change tracking must not create unrestricted copies of secrets or sensitive data.

**Confirmed normal deletion behavior:** Normal deletion archives records and provides authorized restoration while preserving history. This does not authorize destructive removal of posted financial records or audit history, or reversal of completed business operations by restoring a record.

**Unresolved:** Audit representation and retention, sensitive-field redaction, archive visibility, dependency handling, restore validation, uniqueness conflicts, and explicit privacy-driven deletion procedures.

### 4.28 Platform and Business Branding

**Confirmed:** Retain platform branding for the app while permitting each Business to configure its logo, colors, and customer-facing appearance. Business presentation is configuration within the shared platform, not a separate app binary per Business.

**Unresolved:** Theme controls, shared-shell versus business-surface boundaries, accessibility validation, branding inheritance into templates, and notification/document branding. Business customization must preserve a coherent, usable experience.

### 4.29 System-Wide Completion-First Principle

**Confirmed:** Ongoing work is allowed to finish before changes affecting its continuation take effect throughout the system. This includes permission changes, account disablement, scheduled-run authority, configuration publication, and platform subscription expiry. Preserve the previously confirmed separate rules for new work: evaluate current permissions and account eligibility, and restrict new work after subscription expiry.

This principle does not itself reverse domain validation, tenant isolation, retry limits, or historical integrity. Failed work retains the confirmed bounded-retry and manual-resumption behavior. Exact boundaries for a workflow instance, pending/waiting states, human handoff, and final completion require explicit lifecycle definitions.

**Confirmed terminal resolution:** Authorized cancellation with a reason is an explicit terminal resolution compatible with completion-first. Preserve history and completed effects; use separate explicit compensating actions where needed. This resolves the earlier REC-010 conflict and does not authorize automatic cancellation on account, policy, configuration, or subscription changes.

**Confirmed ongoing-state boundaries:** Work becomes ongoing when its operational workflow is submitted/activated. Drafts and retained completed records alone do not count. Each started scheduled run counts; a saved recurring schedule alone does not. After retry exhaustion, a failed run remains ongoing and blocks affected publication until it completes or is explicitly resolved. This does not exempt the previously confirmed long-lived active subscriptions.

**Confirmed human handoff:** If a disabled user is needed for a manual step, permit authorized, audited reassignment so the existing work can finish. Reassignment does not itself grant the recipient unrestricted access or authorize new unrelated work.

**Selected concurrent-edit behavior under omitted-answer delegation:** Reject stale record edits and require refresh/review rather than silently overwriting a newer change. The conflict-resolution UI and implementation remain open.

### 4.30 Confirmed Technical Foundation

**Backend:** Use NestJS with its native architecture and TypeScript conventions: explicit modules, decorated controllers/providers, dependency injection, guards, pipes, DTO boundaries, services, and scoped data-access repositories. This replaces the proposed Express-led API structure for the target system. Keep transport, authorization, domain rules, and persistence responsibilities explicit; the existing running API remains the migration baseline until replacement is implemented.

**Database access:** Use PostgreSQL through raw, parameterized SQL with `pg` (node-postgres) as the low-level pooled driver. Do not use Prisma, another ORM, or a query-builder abstraction. Own SQL queries, transactions, constraints, indexes, and versioned SQL migrations explicitly. Do not rewrite already-applied legacy migrations.

**Performance goal:** Optimize for fast operation through measured latency, query plans, appropriate indexes, bounded scoped queries, connection pooling, and concurrency/load verification. Raw SQL or framework choice alone is not a performance guarantee. Numerical targets remain open.

**Browser implementation:** Retain React and TypeScript for responsive customer browser flows across phone/tablet/PC and representative PC configuration.

**Configured UI:** Flutter and web render typed, versioned configuration through shared component contracts. All protected rules remain server-enforced.

**Record storage:** Keep core integrity-sensitive domains relational. Support validated metadata and JSONB for custom fields and records, without physical schemas per Business. All queries and relationships remain Business-scoped and permission-aware.

### 4.31 Durable Background Processing

**Confirmed after elaboration:** Commit required business changes and a pending-work/outbox entry in the same PostgreSQL transaction, then let durable NestJS workers execute background workflow steps, schedules, integrations, and notification delivery. Committed pending work survives an application-process restart; workers track claims, attempts, and completed steps to support bounded retries and safe recovery.

Critical synchronous authorization, validation, and database invariants must still complete transactionally before the corresponding command is confirmed. An asynchronous notification or integration must not make an uncommitted or failed financial/attendance operation appear successful.

Use PostgreSQL-backed work records and raw SQL. Redis, BullMQ, an external broker, a new microservice, or another queue dependency is not selected. API and worker run as separate processes from the shared NestJS codebase. Deployment sizing, locking/leases, schedule timing, backoff, and external-effect deduplication remain to be designed. Apply the confirmed five-retry, completion-first, original-permission, and manual-resumption requirements.

### 4.32 Deployment, Isolation, and Contracts

**Confirmed deployment structure:** Use a modular NestJS monolith with separate API and worker entry points sharing domain services and business rules. Separate worker processes do not introduce independently owned microservices or an external event bus.

**Confirmed HTTP direction:** Evaluate/select Nest's native Node HTTP adapter, subject to compatibility checks and representative load tests before implementation. Framework version, runtime version, adapter compatibility, and numerical latency/throughput targets remain open; approval does not substitute for verification or guarantee a speed advantage.

**Confirmed migration mechanism:** Use versioned plain SQL migration files, an applied-migration history with checksums, and deployment locking to prevent concurrent application. Preserve the existing applied legacy migration history and define a deliberate target baseline/cutover rather than rewriting it.

**Confirmed database isolation:** Enforce Business-scoped PostgreSQL row-level security in addition to API/service authorization and explicit tenant-scoped SQL. Set verified Business context locally for each transaction on pooled connections; use runtime database roles that do not bypass RLS. App-level OWNER `ALL` is not database-superuser authority and cannot cross the Business boundary. Worker, import/export, and representative paths require the same verified context. Global identity/platform records and migration roles require separately defined access contracts.

**Confirmed API contract:** Use versioned REST APIs with OpenAPI documentation and typed clients. Keep separate versioned schemas for business-configured records and UI; OpenAPI does not enumerate or authorize every tenant-specific custom field. Compatibility, generation tooling, and schema publication contracts remain to be specified.

```mermaid
flowchart LR
  Mobile[Flutter mobile app] --> API[NestJS API process]
  Web[React customer and representative web] --> API
  API --> Access[Business context and RBAC / ABAC]
  Access --> Domain[Shared domain services and configuration runtime]
  Workers[NestJS worker processes] --> Domain
  Domain --> DB[(PostgreSQL via raw SQL / pg and RLS)]
  DB --> Jobs[Durable tasks and transactional outbox]
  Jobs --> Workers
```

This diagram shows runtime responsibilities; exact Nest module boundaries and worker claim/transaction contracts remain to be designed.

### 4.33 Shared-Module Engine

**Confirmed module definition contract:** Every module declares its records/fields, permissions, actions, events, dependencies, and configuration version in a validated definition. Built-in and custom modules participate in explicit platform contracts; a business-authored definition cannot grant protected platform authority or bypass domain safeguards.

**Confirmed shared data:** Modules reference canonical Business-scoped people, companies, and items rather than duplicating the same entity per module. Module-specific relationship data may extend those records without creating duplicate global identities or cross-business sharing. Exact master catalogs and schema ownership remain to be designed.

**Confirmed standard custom-module capabilities:** Generate list, detail, and form views, search, change history, archive/restore, and applicable import/export from module definitions. All generated views and commands must enforce record/field authorization, Business isolation, and lifecycle rules.

**Confirmed dependency safety:** Prevent disabling a module while enabled modules or workflows require it. Show dependencies and require valid reconfiguration first. Any configuration change also follows the affected-ongoing-work publication gate; disabling a module must not interrupt active work.

**Confirmed validation:** Typed field and record validation is enforced server-side on every write path, including imports, customer submissions, integrations, and automation. Mirror applicable validation in clients for immediate feedback. Published configuration must not make client validation the only enforcement point.

**Confirmed query services:** Centralize permission-aware search, filtering, sorting, pagination, and report access in raw-SQL services. Use parameterized values and validated/allowlisted identifiers and operations. This is scoped domain data access, not permission for users to write SQL or selection of an ORM/query-builder dependency.

**Unresolved:** Detailed module-definition schemas, action/event contracts, shared-master ownership, dependency version compatibility, custom-constraint storage, indexed query patterns, and configuration/runtime limits.

### 4.34 Record Identity and Change Integrity

**Confirmed identity model:** Use permanent internal record IDs and separately configurable human-readable record numbers. Field definitions also retain permanent IDs so renaming labels preserves values and references. Primary IDs use the confirmed epoch-millisecond plus alphabetic suffix format in section 4.35.

**Confirmed field removal:** Archive/hide removed field definitions and retain historical values. Validate dependent workflows and reports before publishing removal; do not silently erase data or break published references.

**Confirmed linked-record archival:** Preserve historical links and block archival that would interrupt ongoing work. Restrict new use according to the archived record's lifecycle and authorization rules.

**Confirmed uniqueness:** Support Business-scoped unique fields and combinations of fields with concurrency-safe enforcement. The constraint representation for custom records and behavior during import/migration remain to be designed.

**Confirmed calculation history:** Recalculate operational views as configured, while preserving explicit snapshots in finalized historical records. Recalculation must not silently rewrite posted financial history or finalized agreements. Dependency/evaluation contracts remain open.

### 4.35 Epoch-Millisecond Primary IDs with Alphabetic Collision Suffixes

**Confirmed product request:** All system primary IDs use an epoch-millisecond timestamp with an alphabetic collision sequence, replacing the legacy UUID/ULID primary-ID direction. Use a one-letter suffix where possible and increase suffix length when the 26-letter capacity is exceeded. This is a timestamp-based alphanumeric identifier, not a literal timestamp alone. Record IDs remain stable and separate from configurable display numbers.

**Confirmed allocation and compatibility:** Generate IDs server-side with PostgreSQL-coordinated allocation across API and worker processes. IDs are unique across platform record types. APIs transport IDs as strings; the newly selected alphabetic format supersedes the previous decimal-only description. During migration, allocate new IDs while preserving permanent old-to-new mappings and existing QR/link compatibility.

**Confirmed storage:** Store the complete primary ID as PostgreSQL TEXT. Store the epoch component separately as BIGINT where needed. Explicit approval of REC-049 replaces the incompatible earlier BIGINT full-ID recommendation.

**Confirmed encoding:** Concatenate decimal epoch-millisecond digits and an uppercase alphabetic suffix with no separator. The first allocation for a previously unused millisecond ends in A. Progress through A to Z, then AA, AB through AZ, BA, and so on; increase the suffix length as needed. Example: `1790000000000A`. The counter for a millisecond is shared across record types and API/worker processes.

**Confirmed clock-revisit behavior:** A previously unused millisecond starts at A. If the clock revisits an allocated millisecond, continue from that millisecond's persisted counter; never reset it and reuse an ID. Allocate atomically with database coordination.

**Remaining implementation details:** Allocator concurrency/recovery, retention of allocation state, restore consistency, indexes, collation/sort contracts, and migration execution. Actual creation/punch timestamps remain separately recorded authoritative values and must not be inferred solely from IDs. Text sorting of variable-length suffixes is not a substitute for an explicit chronological/sequence ordering contract. No generator or migration is implemented by this discussion.

Technical references: [PostgreSQL epoch/time functions](https://www.postgresql.org/docs/current/functions-datetime.html) and [JavaScript integer precision](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/MAX_SAFE_INTEGER). No generator or schema migration is implemented by this discussion.

### 4.36 Workflow Authoring, Messages, and Responsive Delivery

**Confirmed no-code editing:** Use guided workflow steps on mobile and a visual connected-step editor in representative desktop tooling. Both provide equivalent configuration capabilities and remain code-free.

**Confirmed notification authoring:** Businesses may customize push/email templates using selectable field placeholders and localization. Validate placeholders and recipient data authorization; templates must not expose credentials, private media references, or restricted fields. Rendering/versioning, preview, and delivery details remain open.

**Confirmed responsive delivery:** All UI adapts to available screen size and input context. Customer browser layouts must work appropriately on phones, tablets, and PCs. This explicitly replaces the earlier customer-mobile-viewport-only requirement and rejects REC-060's centered mobile-width recommendation. It does not authorize owner/staff web operations or separate business app binaries.

**Unresolved:** Shared responsive design tokens, component breakpoints, device-specific configuration controls, desktop table/form behavior, visual-editor interaction contracts, and localized template rendering.

### 4.37 Templates and Modules Created from Scratch

**Confirmed product model:** The platform supplies a shared no-code foundation for constructing business modules. There are two valid creation paths: instantiate an optional reusable template, or start with a blank module definition. Both produce configurable Business-scoped module definitions using the same engine and integration contracts.

**Blank-module configuration:** Define records/fields, forms and responsive views, relationships, permissions and ABAC conditions, validation, calculations, statuses, approval steps, workflows, automation, and reports through supported structured controls. New modules connect to other modules through declared relationships/actions/events and receive the confirmed standard generated capabilities.

**Role of templates:** Templates package reusable configurations to accelerate setup. They are starting points, not exclusive module categories, mandatory business journeys, or restrictions on what module definitions can be created. The six REC-061 through REC-066 groups are accepted as template/capability examples; they do not establish a closed catalog or complete domain specifications.

**Integrity and implementation boundary:** Blank-created and template-created modules share the same Business isolation, authorization, validated runtime, storage, history, and publish/ongoing-work rules. No user code is introduced. Exact engine primitives, action catalogs, domain-specific integrity services, and configuration contracts remain to be designed; creating a module definition does not override protected platform invariants.

### 4.38 Blank-Module Builder Primitives

**Confirmed record composition:** One module may define multiple related record types. Their relationships and permissions remain explicit and Business-scoped; module boundaries do not require duplicating canonical shared records.

**Confirmed field palette:** Support text, numeric, money, date/time, choice, boolean/checkbox, file, link, relationship, and calculated fields through structured controls. Detailed field types, constraints, file limits, and input/rendering contracts remain to be designed. Money retains the confirmed INR integer-minor-unit representation.

**Confirmed custom actions:** Builders may add named buttons/actions that invoke configured workflows and supported domain commands. Authoring an action does not bypass server authorization, validation, transaction boundaries, or protected financial/attendance rules, and does not introduce user-written code.

**Confirmed workflow lifecycle classification:** Classify custom workflow statuses as draft, ongoing, completed, or cancelled to make ongoing-work publication gates deterministic. Waiting and unresolved/retry-exhausted failures remain ongoing until completed or explicitly resolved. These classifications apply to workflow lifecycle, not an automatic declaration that every active master record is ongoing work.

**Confirmed conditional forms:** Forms may conditionally show fields/sections based on record values and effective permissions. Visibility conditions are presentation behavior; server validation and authorization remain independent requirements.

**Confirmed preview/test model:** Provide synthetic sample data, simulated role/customer views, workflow outcomes, and external actions without real operational effects or implicit production-record access. Preview must not use real delivery/integration credentials to execute effects or impersonate a production user. Exact test fixtures and simulation fidelity remain open.

### 4.39 Hosting, Media, Backups, and Operations

**Confirmed media provider:** Use Cloudinary initially, with the ability to replace it later. Keep Business-scoped asset metadata and logical asset references in PostgreSQL behind a focused provider interface rather than coupling domain records and workflow definitions to Cloudinary URLs.

**Confirmed format request:** Use WebP throughout the system's image pipeline. The scope of the phrase "all in WebP" for non-image documents and interchange files must be clarified against the approved PDF/document and Excel/CSV capabilities. Do not silently rasterize or discard structured documents. Existing 60/100 image-quality policy remains unless explicitly revised; exact encoding, originals, previews, and asset migration require design.

**Media privacy requirement:** Protect sensitive originals and derived WebP images. Cloudinary's private-original setting alone must not be assumed to protect derived assets; use appropriately authenticated/protected delivery with time-bound authorized access or a controlled proxy as required. A signed URL is not automatically an expiring URL. Public branding assets and sensitive evidence require explicit access classifications. See [Cloudinary access controls](https://cloudinary.com/documentation/control_access_to_media) and [upload parameters](https://cloudinary.com/documentation/upload_parameters).

**Confirmed requested hosting constraint:** Use Vercel's free plan permanently, with no paid Vercel upgrade. This is a product-owner constraint, not a validated promise of perpetual provider availability or sufficient free capacity. Keep the commercial-use and worker-capacity conflict below unresolved rather than silently selecting a paid plan or changing hosts.

**Verified hosting conflict (2026-12-07):** Vercel's Terms section 4 restricts Hobby to personal or non-commercial use, conflicting with the intended commercial ERP. The Hobby Daemon quota is 420 GB-hours of provisioned memory per month with a minimum 1 GiB instance, which cannot sustain one continuous minimum-size worker throughout a full month; reaching quotas stops daemons. Hobby legacy cron jobs also have daily scheduling/precision limits. These facts prevent approval of the prior continuous-worker recommendation as a reliable forever-free commercial deployment. Do not evade provider limits or present an unvalidated workaround as equivalent. See [Terms section 4](https://vercel.com/legal/terms), [Daemon quotas](https://vercel.com/docs/daemons/limits), and [cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing). Provider terms/quotas must be rechecked at implementation.

**Runtime requirements retained:** The modular NestJS API/worker separation and PostgreSQL durable work remain logical architecture requirements. Concrete hosting, scheduling, and worker execution need reconciliation with the zero-Vercel-spend constraint. Do not run an unbounded worker loop inside an ordinary API Function or keep workflow progress only in memory. No paid resource or alternative provider is provisioned by this discussion.

**Confirmed database provider:** Use Neon PostgreSQL, retaining raw SQL, pg, and the RLS/transaction requirements. Database region, Neon plan, connection/pool behavior, and selected app-host integration remain to be validated. Choosing Neon does not imply Prisma or another ORM. See [Neon/Vercel integration](https://neon.com/docs/guides/vercel-managed-integration).

**Confirmed backup delivery:** Back up the database daily and send it to the product owner's email. Keep the recipient in private platform configuration, not public architecture text or tenant-visible settings. The exact attachment/link mechanism, encryption, retention, backup execution, and recovery objectives remain open. This is a future platform requirement; no live database dump or email is created or sent during discovery. Daily backups alone do not select PITR or back up Cloudinary binary assets.

**Selected backup readiness under omitted-answer delegation:** Alert the internal team on backup failures and test restoration monthly in an isolated recovery environment. REC-090 was omitted and is adopted under ADR-082.

**Selected non-image policy under omitted-answer delegation:** WebP applies to images; PDF, CSV, Excel, and other non-image documents retain their appropriate formats. Protected image previews may be generated separately. REC-087 was omitted and is adopted under ADR-082.

**Confirmed system-wide upload timing:** Selecting a file in a form creates only a local preview. Do not begin upload on selection. After Save, run file uploads in parallel and attach verified results to the saved record. Direct-to-provider versus API-proxied transport is not selected by this timing clarification.

**Upload consistency requirements:** Distinguish saved record metadata from pending/uploaded/failed attachments; do not claim upload success before verification. Preserve Business ownership and record binding during retries/navigation. Required evidence must be available and validated before confirming the protected business transition; an interim draft/pending record may be needed. The generic post-Save experience does not remove attendance/payment evidence requirements. Concrete pending/failure/resume UX and transport require selection.

**Confirmed live updates:** Update authorized foreground views as changes occur and resynchronize on reconnect. Use push/email for configured background notifications. Select the transport with Vercel runtime/reconnection limits in mind; internet-required operations and server confirmation remain mandatory.

**Confirmed monitoring:** Track errors, latency, slow queries, durable-work backlog/failures, and usage with Business-scoped identifiers and sensitive-data redaction. Monitoring access is distinct from customer-visible record history.

**Confirmed release process:** Isolate development, staging, and production; use automated checks, compatible migrations, staged cutover, and tested recovery. Validate the selected Vercel worker option's environment support rather than assuming preview deployments run workers identically. No resources, paid plan, live backup, or deployment are provisioned by this design decision.

### 4.40 Hosting Candidates and Configurable Backups

**Confirmed exclusive application host:** Use Vercel only for application hosting; Netlify evaluation and Render prototypes are explicitly rejected. Keep Neon PostgreSQL and Cloudinary as the separately approved data/media providers. Treat application/worker compute on other hosts as unselected rather than relying on the earlier external-execution allowance. The zero-paid-Vercel requirement and documented commercial-use/worker-capacity conflict remain unresolved deployment constraints; selecting Vercel only is not a promise that the free tier satisfies them.

**External execution history:** Separate eligible free-allowance execution was previously permitted, but the later Vercel-only instruction supersedes reliance on another application/worker host. Durable PostgreSQL progress and logical API/worker separation remain required; a compliant, quota-compatible Vercel execution design still needs validation.

**Hosting research, not selection:** Netlify explicitly permits commercial products on its free plan and is a Vercel-like candidate for React web clients, but credits can be exhausted and projects paused. Render supports conventional Node/NestJS prototypes, but free instances sleep after inactivity and the provider advises against production use of them. Cloudflare Pages is a static-client option; Nest's own documentation does not officially support Nest execution on Workers, so do not silently adopt an edge adaptation of the chosen Nest architecture. Backend and durable-worker suitability must be evaluated separately from frontend hosting.

Sources: [Netlify web-app FAQ](https://www.netlify.com/solutions/web-applications/), [Netlify pricing](https://www.netlify.com/pricing/), [Render free limits](https://render.com/docs/free), [Cloudflare Pages](https://developers.cloudflare.com/pages/), and [Nest Workers FAQ](https://docs.nestjs.com/faq/cloudflare-workers). Recheck current plans/runtime limits before deployment.

**Confirmed upload presentation/recovery:** Save metadata with explicit Uploading status while attachments are processed. On upload failure, retain the record, show the failed attachment, and offer retry without creating duplicate records. Evidence-required transitions remain pending until verified files exist. Transport and interrupted-client recovery remain open.

**Confirmed configurable backup behavior:** Delivery and retention follow authorized settings; do not hard-code attachment/link behavior or a 30-day retention period. Daily database backup and owner-email delivery are the previously requested current settings rather than immutable global behavior. This explicitly replaces the fixed REC-095/096 recommendations. Configuration must preserve tenant isolation and sensitive-data protection.

**Confirmed backup scopes:** Support separate full-platform database backups and Business-only logical backups/exports. Business OWNER ALL cannot retrieve other businesses' data. Global settings require platform-owner or explicitly assigned internal backup-administrator authority; business-authorized roles configure only their Business's backups. Representative status alone does not grant global backup authority. Keep actual recipients and credentials private.

**Confirmed backup security and invocation:** Sensitive backups remain encrypted while authorized delivery, recipients, schedules, and retention are configurable. Support authorized on-demand backup/export alongside schedules with audit history and scope checks. Use separately privileged maintenance access for full-platform backup operations; ordinary application/worker DB roles retain their no-RLS-bypass requirement. Business-only backup/export must not expose unrelated tenant or global authentication secrets. Exact backup formats, keys, restore authority, and scoped restore contracts remain to be specified.

### 4.41 Daily Workspace Experience

**Confirmed combined home:** Provide relevant summaries, assigned work, and quick actions according to the active Business configuration and effective role/attribute permissions. Multiple roles continue to produce one combined workspace rather than a role switcher.

**Confirmed unified work inbox:** Gather assigned tasks, approvals, and actionable reminders across modules within the active Business. Inbox assignment does not itself grant unrelated module access; ongoing-work completion rights remain scoped to their existing workflow.

**Confirmed unified search:** Search permitted records across enabled modules in the active Business. Enforce Business, record, and field authorization, including suggestions, snippets, counts, filters, and result navigation. This is not a cross-business aggregate search.

**Confirmed delegated configuration:** Owners may delegate module, workflow, and report builder access to staff through explicit RBAC/ABAC permissions. Ordinary staff status does not grant builder rights. Preserve protected ownership, plan entitlements, approval of paid commitments, and configuration publication rules.

**Confirmed language selection:** Each user may choose a supported UI language, with a configured Business-default/fallback. User-configured labels/content use supplied translations and fallbacks; multilingual support does not imply automatic translation of all content. The launch language list and exact fallback chain remain open.

**Confirmed Business switching:** Prompt to save or discard unsaved forms before changing context. Already-saved workflows and uploads continue under their original Business and execution context; switching must not rebind background requests or attachments to the newly active Business. Refresh configuration/permissions and isolate displayed data and caches on context change.

**Unresolved:** Home/inbox component contracts, navigation composition, search indexes, delegated permission catalog, language preferences/fallback implementation, and client context/operation coordination.

### 4.42 Navigation, Views, Bulk Work, and Drafts

**Confirmed navigation:** Configure navigation per Business/role with sensible defaults, filtering destinations and actions through effective authorization. Multiple roles still resolve to one combined workspace. Menu configuration cannot confer access.

**Confirmed personal workspace preferences:** Users may pin/reorder permitted shortcuts and widgets within their own workspace without modifying shared workflows or gaining new permissions. Store preferences within the appropriate user/Business context; shared configuration remains subject to publication rules.

**Confirmed saved views:** Support saved filters, columns, sorting, and grouping, with permission-controlled sharing. A shared view definition does not share its creator's authority; results, counts, and fields use each viewer's current authorized scope.

**Confirmed bulk actions:** Support configured multi-record actions with per-record authorization/validation, previews and confirmation for consequential changes, and clear outcomes. Do not allow bulk operations to bypass lifecycle commands or overwrite immutable history. Batch atomicity/partial-success rules and recovery contracts remain open.

**Confirmed long-operation presentation:** Display background progress, status, failures, and results for imports/exports/bulk work; send completion notifications as configured. A queued or running operation is not reported as completed. This UX requirement does not resolve the documented Vercel-free execution-capacity constraint.

**Confirmed online form drafts:** Periodically save private drafts scoped to user/Business while online. Keep selected files local and do not execute workflows or start uploads until explicit Save. Draft persistence is not a submitted business transition or general offline write queue. Revalidate current permissions, schema compatibility, and full submission requirements before final Save; retain the established distinction between saved metadata and pending attachments.

**Unresolved:** Navigation/schema controls, personal-preference storage, view/query limits, bulk execution semantics, progress transport, draft debounce/retention/recovery, and treatment of files after a browser/app session ends.

### 4.43 Customer QR Identity and Self-Service

**Confirmed channel experience:** An owner/staff member opening a customer QR receives the configured customer experience, even if the Google account also has operator roles. Management remains in the mobile app, with the separately approved representative PC channel unchanged. Exact API/session channel contracts remain to be designed; UI presentation does not replace server authorization.

**Confirmed pre-sign-in association:** Capture the intended Google email when creating an unclaimed individual customer/contact record. Automatically associate it after a backend-verified matching Google login, without a separate claim-approval step. Retain the stable global-user association thereafter; editing an ordinary Business profile contact email must not transfer ownership. Company records are not Google identities. Claim uniqueness, duplicates, and conflict handling require transactional/idempotent design.

**Confirmed action-specific completion:** After login, ask only for missing configured fields required by the selected action before execution. Customer onboarding remains automatic, but does not bypass required inputs, evidence, authorization, or valid lifecycle transitions.

**Confirmed self-profile editing:** Businesses configure which profile fields customers can read/edit under effective permissions. Generic self-editing cannot change identity binding, privileged roles, or financial state. Google identity remains global; Business profile edits remain Business-specific.

**Confirmed customer confirmations:** Interactive purchases/payments and consequential destructive/security actions require explicit customer confirmation. Other confirmations follow the configured flow and domain policy. This does not require a new interactive confirmation for every previously authorized automated posting; financial/domain command safeguards remain mandatory.

**Confirmed customer history:** Provide configured statuses, history, and receipts only for the customer's own records and company records they are explicitly authorized to access. Exclude unrelated customers and restricted internal data; shared definitions and permanent QR links do not grant data access.

**Unresolved:** Identity-claim conflict resolution, session/channel scope, self-field catalogs, action-specific required-data validation, and customer-history projection contracts.

### 4.44 Reusable and Durable Workflow Execution

**Confirmed reusable blocks:** Support reusable workflow blocks with explicit inputs, outputs, dependencies, and versions. Definition changes follow draft/preview/publish and affected-ongoing-work rules. Reuse is configuration composition, not user-authored executable code.

**Confirmed parallel execution:** Independent steps may run concurrently while respecting declared prerequisites and transactional domain invariants. Do not parallelize steps in a way that publishes effects before their prerequisites commit or weakens atomic financial/attendance operations. Join and partial-failure semantics require detailed contracts.

**Confirmed retry unit:** Apply at most five automatic retries to the failed step execution, preserving completed steps. Authorized manual resumption renews that step's retry allowance. Persist attempt/completion state so process restarts do not reset counters or replay completed work. Loop-item/parallel-step identity details remain to be designed.

**Confirmed durable waits:** Workflows may wait for dates/times, events, or human input by persisting state and resuming later, rather than holding an API request open. Waiting active instances remain ongoing; a saved recurring schedule alone is not an active instance. The concrete wake-up mechanism remains subject to unresolved Vercel-free execution constraints.

**Confirmed ambiguous external outcomes:** If an integration times out with an unknown result, check/reconcile external status before retrying the consequential action. If the outcome cannot be verified, wait for authorized review instead of blindly repeating the action. This is unresolved ongoing work, not automatic cancellation or assumed success.

**Confirmed iteration:** Support bounded for-each processing of selected records with progress, authorized scope, and domain validation. Prevent unbounded loops; preserve completed item effects during retry/resume. Item selection consistency, bounds, concurrency, and quota-admission contracts remain open.

### 4.45 Scheduling, Calendar Rules, and Retry Eligibility

**Confirmed timezone:** Use a configurable Business IANA timezone, defaulting to Asia/Kolkata for India. Store execution timestamps in UTC and business date-only values as local dates. Preserve historical effective timezone/calendar context where required; detailed timezone-change and daylight-saving behavior remains to be specified.

**Confirmed recurrence:** Schedules support configured weekdays, time windows, recurring patterns, and excluded dates/holidays. These are reusable scheduling capabilities, not mandatory calendar restrictions for every Business.

**Confirmed missed-work policy:** Configure skip/catch-up/review behavior per workflow. Consequential missed work defaults to authorized review rather than silent omission or a large automatic catch-up batch. Define occurrence identity, catch-up bounds, and required financial reconciliation before implementation.

**Confirmed trigger deduplication:** Use scoped idempotency keys for authenticated external events and scheduled occurrences. A repeated delivery must not create a second execution/effect; intentionally distinct operations remain allowed. Resolve Business/source context authoritatively rather than trusting event payload tenant IDs.

**Confirmed retry timing:** Use progressively longer delays with a small random spread within configured bounds and the five-retry-per-failed-step cap. Persist next-attempt timing rather than holding a request open. Exact delays and achievable scheduler timing require runtime validation; no quota-incompatible precision guarantee is made.

**Confirmed retry eligibility:** Automatically retry eligible transient failures. Invalid inputs, denied access, and permanent failures require correction or authorized review rather than automatic repetition. Unknown external outcomes follow the separately confirmed reconciliation rules. Unresolved failed work remains ongoing until completed or explicitly resolved.

### 4.46 Business Creation, Invitations, and Representative Access

**Confirmed owner-created setup:** The authenticated Business creator receives protected direct OWNER access, then chooses blank setup or a template. No branch creation is required. Provision ownership atomically and idempotently; naming/setup requirements and activation details remain to be specified.

**Confirmed representative-created setup:** Keep the Business in setup/DRAFT until the intended owner accepts through verified Google identity. Do not activate an ownerless Business. Representatives may prepare authorized configuration and synthetic previews; initial setup authority and production-data handling require explicit contracts rather than an assumed unrestricted owner role.

**Confirmed representative duration:** Default approved access to 24 hours, with owner-configurable duration, renewal, and revocation. Apply existing original-permission completion rules to ongoing work and current authorization to new actions. Expiry prevents new unauthorized work without automatically cancelling active workflows.

**Confirmed PC QR/link:** Use a permanent context/navigation link, not credentials or automatic authorization. Reuse a valid Google-backed application session; otherwise sign in and resume the intended context. Independently verify current authorized representative access. Permanent links do not become unrestricted access grants.

**Confirmed staff onboarding distinction:** An authorized owner invitation provides the approval; verified matching Google acceptance activates only server-approved staff roles. Self-requests remain pending until authorized approval. Preserve direct protected ownership rules and never trust client-requested effective permissions.

**Confirmed owner visibility:** Show active representative grants, expiry, renewal/revocation controls, and scoped configuration activity in the mobile app. Audit access and configuration actions without exposing secrets or cross-business data.

**Unresolved:** Invite/claim lifecycle, setup activation prerequisites, duration bounds, grant enforcement, handoff/session implementation, and detailed permission contracts.

### 4.47 Relationship Lifecycle, Blocking, and Ownership

**Confirmed independent relationships:** Manage staff/customer/supplier statuses independently. Removing or suspending one capacity does not automatically remove the others. Effective role/team/relationship authorization still needs explicit lifecycle rules; do not infer privileges merely because another relationship remains active.

**Confirmed Business-wide block:** Authorized operators may block a person across the Business, preventing new access and automatic QR reactivation without affecting their other businesses. Existing work follows the confirmed completion-first and authorized-handoff rules. Preserve protected ownership, including the last-active-owner invariant; the block is not a way to create an ownerless active Business.

**Confirmed canonical identity reuse:** When a person/company gains another capacity, reuse the canonical Business-scoped record and add the relationship. Do not duplicate the global identity or profile. Historical duplicates/conflicts require controlled resolution, not silent financial/audit history merging.

**Confirmed invitation lifecycle:** Staff/ownership invitations are single-use, revocable, and expiring under configured rules. Invitation validity is distinct from permanent QR navigation and an existing session. Consuming/revoking an invitation does not itself erase accepted memberships or historical work; subsequent access changes use authorized relationship/role commands.

**Confirmed ownership transfer:** Require verified incoming-owner acceptance before outgoing-owner removal and retain at least one active owner. Ownership remains a protected direct assignment, not a role inherited through teams. Transfer commands must be atomic, idempotent, and audited.

**Confirmed security notifications:** Notify affected owners of ownership and critical access changes through configured push/email and preserve audit history. Scope recipient content and links appropriately; a notification must not grant access or disclose unrelated Business data.

**Unresolved:** Exact state enums, block/restore commands and approval scopes, invite expiry defaults, duplicate remediation, role lifecycle effects, and security-event delivery contracts.

### 4.48 Structured Authorization Controls

**Confirmed policy authoring:** Offer typed attribute selectors for actor relationships/teams, record ownership/assignment/status/value, and Business-local calendar/time. Compose nested ALL/ANY groups using typed comparison controls and plain-language summaries; never expose user-authored expressions.

**Confirmed evaluation:** Missing or unevaluable required attributes deny ordinary policy-dependent operations. Preserve protected OWNER behavior and original-permission completion rules for ongoing work. Parent/link access never implicitly grants related-record or field access; authorize each resource independently.

**Confirmed explanations and tests:** Present actionable privacy-safe denial messages. Restrict detailed diagnostics to authorized administrators. Provide synthetic allowed/denied policy scenarios covering roles, teams, states, missing attributes, and cross-Business rejection before publication. Exact attribute catalogs, operator semantics, snapshot representation, and testing contracts remain open.

## 5. Decision Register

| ID      | Date       | Status                                                              | Decision                                                                                                                                                                                                                           | Rationale                                                                                                                                                                                      |
| ------- | ---------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ADR-001 | 2026-12-07 | Confirmed                                                           | Begin a comprehensive platform redesign through brainstorming and maintain `ARCHITECTURE.md` as the evolving formal architecture record.                                                                                           | Product owner requested a concise, iterative discussion with continuously maintained documentation.                                                                                            |
| ADR-002 | 2026-12-07 | Confirmed                                                           | Position the platform as a comprehensive ERP for small and mid-sized businesses, with dedicated workflows aligned with their specific use cases.                                                                                   | Product owner established the target audience and use-case-oriented product direction.                                                                                                         |
| ADR-003 | 2026-12-07 | Confirmed                                                           | Pursue broad small-business coverage, explicitly including gyms, tiffin services, and restaurants, with comprehensive enterprise-level capabilities and a lightweight, dedicated business experience.                              | Product owner identified capability depth and experience simplicity as simultaneous requirements. Industry rollout and individual feature commitments remain open.                             |
| ADR-004 | 2026-12-07 | Confirmed                                                           | Make shared modules available across business types, support configurable capability combinations, and connect modules into operational workflows while retaining dedicated business experiences.                                  | Product owner rejected industry-exclusive feature bundles and required reuse and integration between modules.                                                                                  |
| ADR-005 | 2026-12-07 | Confirmed                                                           | Include configurable QR, location, and fingerprint attendance capabilities in the target scope.                                                                                                                                    | Product owner provided combined-method attendance examples; combination semantics and fingerprint implementation remain open.                                                                  |
| ADR-006 | 2026-12-07 | Confirmed                                                           | Defer discussion and selection of biometric attendance devices and phone fingerprint authentication.                                                                                                                               | Product owner requested revisiting these mechanisms later; shared-module planning continues.                                                                                                   |
| ADR-007 | 2026-12-07 | Confirmed                                                           | Platform representatives configure business workflows through an assisted setup process.                                                                                                                                           | Product owner clarified who configures the dedicated business experience; subsequent customer editing rights remain open.                                                                      |
| ADR-008 | 2026-12-07 | Confirmed                                                           | Business owners may independently modify workflows after representative-led initial setup.                                                                                                                                         | Product owner confirmed ongoing self-service workflow control. Delegation and change activation rules remain open.                                                                             |
| ADR-009 | 2026-12-07 | Confirmed                                                           | Replace the Organization/Branch hierarchy with Business as the sole tenant and operational boundary in the target architecture.                                                                                                    | Product owner explicitly rejected organization and branch structures. Existing-data migration remains undecided.                                                                               |
| ADR-010 | 2026-12-07 | Confirmed                                                           | Allow one account to access multiple businesses and switch between business contexts.                                                                                                                                              | Product owner explicitly confirmed multiple businesses per account and switching. Combined reporting and detailed roles remain open.                                                           |
| ADR-011 | 2026-12-07 | Confirmed                                                           | Support custom roles and extensively combine RBAC and ABAC for authorization.                                                                                                                                                      | Product owner explicitly selected both models; policy semantics and implementation remain open.                                                                                                |
| ADR-012 | 2026-12-07 | Confirmed                                                           | Allow both business owners and platform representatives to configure access policies, including advanced rules.                                                                                                                    | Product owner explicitly selected both personas; access grants, delegation limits, and representative authorization remain open.                                                               |
| ADR-013 | 2026-12-07 | Confirmed                                                           | Allow business owners and representatives to create custom fields, forms, statuses, and approval steps within modules.                                                                                                             | Product owner confirmed customization beyond predefined settings; configuration lifecycle and technical mechanisms remain open.                                                                |
| ADR-014 | 2026-12-07 | Confirmed                                                           | Support automatic workflow actions across modules.                                                                                                                                                                                 | Product owner confirmed connected automation; individual workflow rules and execution semantics remain open.                                                                                   |
| ADR-015 | 2026-12-07 | Confirmed                                                           | Serve business owners and staff through the platform app; serve their end customers through QR-first browser workflows with Google authentication and no operator-app installation.                                                | Product owner established distinct operator and customer experiences, prioritizing minimal customer effort.                                                                                    |
| ADR-016 | 2026-12-07 | Confirmed                                                           | Provide purpose-specific customer QR flows and a unified QR opening an app-like business experience in the browser.                                                                                                                | Product owner explicitly requested both task-oriented and unified customer entry modes.                                                                                                        |
| ADR-017 | 2026-12-07 | Confirmed                                                           | Allow both business owners and representatives to customize customer-facing screens and actions.                                                                                                                                   | Product owner confirmed configuration authority for the QR-driven browser experience; tooling and publishing remain open.                                                                      |
| ADR-018 | 2026-12-07 | Confirmed                                                           | Base the platform on shared modules usable by any business irrespective of industry; derive dedicated experiences from configuration rather than mandatory industry journeys.                                                      | Product owner clarified that architecture discovery must not be organized around a specific business journey or industry-specific feature restrictions.                                        |
| ADR-019 | 2026-12-07 | Confirmed                                                           | Support different dedicated workspaces for different roles within the same Business.                                                                                                                                               | Product owner confirmed role-specific experiences over shared modules; assignment and composition rules remain open.                                                                           |
| ADR-020 | 2026-12-07 | Confirmed                                                           | Present one combined workspace to a person with multiple roles in the active Business.                                                                                                                                             | Product owner selected combined presentation instead of role switching; effective authorization remains independently enforced.                                                                |
| ADR-021 | 2026-12-07 | Confirmed                                                           | Allow business owners and representatives both to customize provided modules and to create new business-scoped modules and record types.                                                                                           | Product owner explicitly selected both capabilities after contrasting existing-module customization with a new equipment-maintenance module. Technical mechanisms remain open.                 |
| ADR-022 | 2026-12-07 | Confirmed                                                           | Make all product-facing configuration strictly no-code, with no user code-writing facilities or advanced scripting path.                                                                                                           | Product owner explicitly prohibited user-authored code; applies to business owners and representative configuration experiences.                                                               |
| ADR-023 | 2026-12-07 | Confirmed                                                           | Require draft, preview/test, and publish stages for configuration changes before they affect live operations.                                                                                                                      | Product owner confirmed review and testing before activation; versioning and in-progress workflow behavior remain open.                                                                        |
| ADR-024 | 2026-12-07 | Confirmed                                                           | Block configuration publication while ongoing work exists; permit draft and preview/test only until the publication gate is satisfied.                                                                                             | Product owner explicitly selected a no-ongoing-work gate. Its scope, ongoing-state definitions, and concurrency mechanism remain open.                                                         |
| ADR-025 | 2026-12-07 | Confirmed                                                           | Limit the publication gate to ongoing work in affected modules or workflows; unrelated activity does not block publication.                                                                                                        | Product owner explicitly selected affected scope. Dependency impact rules and ongoing-state definitions remain open.                                                                           |
| ADR-026 | 2026-12-07 | Confirmed                                                           | Count all ongoing activity in the affected scope, including active subscriptions and other long-lived active records, as publication blockers.                                                                                     | Product owner selected all ongoing activity after being asked explicitly about active subscriptions versus unfinished operations; per-module state mapping remains open.                       |
| ADR-027 | 2026-12-07 | Confirmed                                                           | Provide owners and staff with a mobile app only; reserve web for their customers with a mobile-viewport experience.                                                                                                                | Product owner explicitly excluded an operator web dashboard and desktop-oriented customer experience. Representative tooling channels and desktop URL behavior remain open.                    |
| ADR-028 | 2026-12-07 | Confirmed                                                           | Let representatives configure businesses through the mobile app and a QR/link opened in a PC browser.                                                                                                                              | Product owner specified a representative desktop configuration exception to customer-only web; owner/staff mobile-only and customer mobile-viewport requirements remain unchanged.             |
| ADR-029 | 2026-12-07 | Confirmed                                                           | Require internet connectivity for business operations; exclude offline execution and later write synchronization.                                                                                                                  | Product owner explicitly selected internet-required operations. Read-only cache and draft behavior remain open.                                                                                |
| ADR-030 | 2026-12-07 | Confirmed                                                           | Use Google as the only login method for every persona.                                                                                                                                                                             | Product owner explicitly selected Google-only authentication for everyone.                                                                                                                     |
| ADR-031 | 2026-12-07 | Confirmed                                                           | Allow both business owners and platform representatives to create businesses.                                                                                                                                                      | Product owner selected both; representative-created business ownership assignment remains open.                                                                                                |
| ADR-032 | 2026-12-07 | Confirmed                                                           | Allow staff to pre-create customer records and send email links continuing the same customer flows supported by QR entry.                                                                                                          | Product owner confirmed assisted onboarding with equivalent email-link and QR continuation; identity association rules remain open.                                                            |
| ADR-033 | 2026-12-07 | Selected under delegated authority                                  | Require owner-approved, time-limited, revocable, configuration-scoped representative access with audit records.                                                                                                                    | Product owner asked for the recommended choice; avoids permanent unrestricted access while supporting assisted configuration. Duration and initial onboarding details remain open.             |
| ADR-034 | 2026-12-07 | Confirmed                                                           | Allow one person to be staff, customer, and supplier simultaneously within a Business.                                                                                                                                             | Product owner explicitly confirmed overlapping relationships; relationship and authorization models remain distinct.                                                                           |
| ADR-035 | 2026-12-07 | Confirmed                                                           | Let owners and representatives configure the Business's finance capabilities and enable manual payment recording, online gateways, or both.                                                                                        | Product owner emphasized business-configured capability selection rather than one fixed finance experience; both payment mechanisms confirmed.                                                 |
| ADR-036 | 2026-12-07 | Confirmed                                                           | Support push and email as notification channels.                                                                                                                                                                                   | Product owner selected these channels; WhatsApp and SMS are outside the selected target scope.                                                                                                 |
| ADR-037 | 2026-12-07 | Confirmed                                                           | Allow multiple owners per Business and grant OWNER full business-scoped access through both RBAC and ABAC (`ALL`).                                                                                                                 | Explicit product owner decision; tenant isolation and domain invariants remain mandatory.                                                                                                      |
| ADR-038 | 2026-12-07 | Confirmed                                                           | Restrict platform representatives to the internal team.                                                                                                                                                                            | Product owner explicitly selected internal representation only.                                                                                                                                |
| ADR-039 | 2026-12-07 | Confirmed                                                           | Keep person profile details separate per Business while retaining one global authenticated identity.                                                                                                                               | Product owner explicitly selected business-specific profiles.                                                                                                                                  |
| ADR-040 | 2026-12-07 | Confirmed                                                           | Reuse configuration templates and modify them when setting up future businesses.                                                                                                                                                   | Product owner confirmed template-based setup; template lifecycle and contents remain open.                                                                                                     |
| ADR-041 | 2026-12-07 | Confirmed                                                           | Instantiate templates as independent business configurations unaffected by later template updates.                                                                                                                                 | Explicit product owner selection; no automatic propagation to existing businesses.                                                                                                             |
| ADR-042 | 2026-12-07 | Confirmed                                                           | Build the mobile app with Flutter for both Android and iOS.                                                                                                                                                                        | Explicit product owner technology and platform decision.                                                                                                                                       |
| ADR-043 | 2026-12-07 | Confirmed                                                           | Provide Excel/CSV import and export across all applicable data surfaces.                                                                                                                                                           | Product owner requested broad availability; scoping, validation, privacy, and domain integrity remain mandatory.                                                                               |
| ADR-044 | 2026-12-07 | Confirmed                                                           | Combine per-Business subscription, module, and usage dimensions in platform pricing.                                                                                                                                               | Product owner selected combination pricing; commercial details remain open.                                                                                                                    |
| ADR-045 | 2026-12-07 | Confirmed                                                           | Launch initially in India and support both monthly and annual platform billing.                                                                                                                                                    | Explicit product owner market and billing-period decisions.                                                                                                                                    |
| ADR-046 | 2026-12-07 | Confirmed                                                           | Preserve read-only access after a Business's platform subscription expires.                                                                                                                                                        | Explicit product owner expiry behavior; detailed write/automation boundaries remain open.                                                                                                      |
| ADR-047 | 2026-12-07 | Confirmed                                                           | Migrate existing businesses and records into the redesigned system.                                                                                                                                                                | Product owner selected migration; mapping, rollout, and recovery plans remain to be designed.                                                                                                  |
| ADR-048 | 2026-12-07 | Confirmed                                                           | Map each existing organization and all its branch records into one Business.                                                                                                                                                       | Product owner explicitly selected one Business rather than a Business per branch; conflict resolution and history preservation remain open.                                                    |
| ADR-049 | 2026-12-07 | Confirmed                                                           | Use INR only and support multilingual UI localization.                                                                                                                                                                             | Explicit product owner decisions; specific launch languages and configured-content translation remain open.                                                                                    |
| ADR-050 | 2026-12-07 | Confirmed; clarifies ADR-046                                        | Allow ongoing work and its automation to continue after platform subscription expiry while restricting new work and retaining authorized reading access.                                                                           | Product owner corrected blanket read-only behavior; exact continuation/new-work classification remains open.                                                                                   |
| ADR-051 | 2026-12-07 | Confirmed                                                           | Let ABAC denial override RBAC allowance, except for OWNER's business-scoped `ALL`.                                                                                                                                                 | Explicit product owner conflict-precedence decision; remaining evaluation cases remain open.                                                                                                   |
| ADR-052 | 2026-12-07 | Confirmed                                                           | Support field-level visibility and edit permissions.                                                                                                                                                                               | Product owner explicitly confirmed hiding fields and making them read-only; enforce across authorized read/write surfaces.                                                                     |
| ADR-053 | 2026-12-07 | Confirmed                                                           | Retry failed automation automatically at most five times, then alert responsible staff if unsuccessful.                                                                                                                            | Explicit product owner retry limit; delay, retry unit, and recovery details remain open.                                                                                                       |
| ADR-054 | 2026-12-07 | Confirmed                                                           | Support both owner-invited staff and staff self-requests with approval.                                                                                                                                                            | Explicit product owner selection of both entry paths; identity and role assignment details remain open.                                                                                        |
| ADR-055 | 2026-12-07 | Confirmed                                                           | Support event-based, scheduled, and manual workflow triggers.                                                                                                                                                                      | Product owner explicitly selected all three trigger categories.                                                                                                                                |
| ADR-056 | 2026-12-07 | Confirmed                                                           | Support sequential approvals, parallel approvers, and conditional routing.                                                                                                                                                         | Explicit product owner confirmation; detailed completion and assignment rules remain open.                                                                                                     |
| ADR-057 | 2026-12-07 | Confirmed                                                           | Let owners and representatives build custom dashboards and reports from permitted module data.                                                                                                                                     | Explicit product owner confirmation; no-code authoring and effective data authorization remain mandatory.                                                                                      |
| ADR-058 | 2026-12-07 | Confirmed                                                           | Support prebuilt external integrations in no-code workflows.                                                                                                                                                                       | Explicit product owner confirmation; provider catalog and connection/security contracts remain open.                                                                                           |
| ADR-059 | 2026-12-07 | Confirmed                                                           | Deny access without an explicit applicable grant, except OWNER's business-scoped `ALL`.                                                                                                                                            | Explicit product owner default-deny decision.                                                                                                                                                  |
| ADR-060 | 2026-12-07 | Confirmed                                                           | Apply permission changes immediately, including to existing authenticated sessions.                                                                                                                                                | Explicit product owner freshness requirement; enforcement and invalidation mechanism remain open.                                                                                              |
| ADR-061 | 2026-12-07 | Confirmed; restoration mechanics selected under delegated authority | Allow authorized restoration of an earlier configuration through validated new publication under the same ongoing-work gate.                                                                                                       | Product owner confirmed restoration and requested recommended behavior; preserve history and do not undo transactions.                                                                         |
| ADR-062 | 2026-12-07 | Confirmed; clarifies ADR-060                                        | Do not interrupt ongoing work when access is revoked; enforce changed permissions immediately for new work.                                                                                                                        | Product owner explicitly excluded ongoing work from immediate revocation effects; retained rights and enforcement remain open.                                                                 |
| ADR-063 | 2026-12-07 | Confirmed                                                           | Run automation using the initiating user's current permissions.                                                                                                                                                                    | Explicit product owner selection; scheduled-run identity and interaction with ongoing-work protection remain open.                                                                             |
| ADR-064 | 2026-12-07 | Confirmed                                                           | Allow authorized staff to resume a failed workflow from its failed step without repeating completed steps.                                                                                                                         | Explicit product owner confirmation; checkpoints, retry budgets, and resume authorization require design.                                                                                      |
| ADR-065 | 2026-12-07 | Confirmed; resolves ADR-062/063 interaction                         | Let active workflows finish using their original permissions; resolve current user permissions for new runs.                                                                                                                       | Product owner explicitly selected retained original permissions for ongoing work. Exact snapshot and ABAC attribute semantics remain open.                                                     |
| ADR-066 | 2026-12-07 | Confirmed                                                           | Configure the business user whose permissions scheduled workflows use.                                                                                                                                                             | Explicit product owner selection; identity handling for other non-manual triggers remains open.                                                                                                |
| ADR-067 | 2026-12-07 | Confirmed                                                           | Grant up to five fresh automatic retries after each authorized manual resumption.                                                                                                                                                  | Explicit product owner retry-budget decision; completed steps must not replay.                                                                                                                 |
| ADR-068 | 2026-12-07 | Confirmed                                                           | Support teams as staff groupings within a Business without another tenant level.                                                                                                                                                   | Product owner selected teams; structure and authorization semantics remain open.                                                                                                               |
| ADR-069 | 2026-12-07 | Confirmed                                                           | Allow both individuals and companies as customers and suppliers.                                                                                                                                                                   | Explicit product owner relationship-model decision; company representation and contact design remain open.                                                                                     |
| ADR-070 | 2026-12-07 | Confirmed                                                           | Support custom record links across modules, including multiple linked records.                                                                                                                                                     | Explicit product owner confirmation; cardinality, integrity, and permission behavior require design.                                                                                           |
| ADR-071 | 2026-12-07 | Confirmed                                                           | Provide comprehensive calculated fields using no-code controls.                                                                                                                                                                    | Product owner requested broad calculation capability; exact operators, limits, and dependency semantics remain open.                                                                           |
| ADR-072 | 2026-12-07 | Confirmed                                                           | Use flat teams and allow people to belong to multiple teams within a Business.                                                                                                                                                     | Explicit product owner structure and membership decisions.                                                                                                                                     |
| ADR-073 | 2026-12-07 | Selected under delegated authority                                  | Support direct individual roles and explicit inherited team roles; reserve OWNER for protected direct ownership assignment.                                                                                                        | Product owner requested the recommended role-assignment model; apply ABAC checks and avoid accidental ownership inheritance.                                                                   |
| ADR-074 | 2026-12-07 | Confirmed                                                           | Assign tasks and records to individuals, teams, or multiple assignees.                                                                                                                                                             | Product owner explicitly selected all assignment types; assignment does not itself confer authorization.                                                                                       |
| ADR-075 | 2026-12-07 | Confirmed                                                           | Support multiple contact people with separate permissions for company customers and suppliers.                                                                                                                                     | Explicit product owner decision; contact association and representation authority remain open.                                                                                                 |
| ADR-076 | 2026-12-07 | Confirmed                                                           | Automatically onboard customers through authenticated validated flows without customer approval queues.                                                                                                                            | Product owner selected automatic customer onboarding; staff self-request approval remains separate.                                                                                            |
| ADR-077 | 2026-12-07 | Confirmed                                                           | Make all application QR codes permanent and system-provisioned, available without user issuance or generation.                                                                                                                     | Product owner rejected manual issuance and expiring/revocable QR modes; underlying operation authorization remains mandatory.                                                                  |
| ADR-078 | 2026-12-07 | Confirmed                                                           | Keep customers signed in after Google login across future scans and visits.                                                                                                                                                        | Product owner explicitly selected persistent login; secure session implementation remains open.                                                                                                |
| ADR-079 | 2026-12-07 | Confirmed                                                           | Maintain record change history across every module, including custom modules.                                                                                                                                                      | Product owner confirmed who/what/when auditing; privacy and access protections remain mandatory.                                                                                               |
| ADR-080 | 2026-12-07 | Confirmed                                                           | Use restorable archives for normal deletion while preserving history.                                                                                                                                                              | Explicit product owner lifecycle decision; restore validation and domain invariants remain mandatory.                                                                                          |
| ADR-081 | 2026-12-07 | Confirmed                                                           | Retain platform app branding and allow configurable business logos, colors, and customer appearance.                                                                                                                               | Explicit product owner branding decision within a shared app.                                                                                                                                  |
| ADR-082 | 2026-12-07 | Confirmed                                                           | Ask five to six questions per batch with concise recommendations; use recommended defaults for questions omitted from a reply.                                                                                                     | Explicit product owner discovery protocol and delegated decision authority; no time-based assumption or production-execution authorization.                                                    |
| ADR-083 | 2026-12-07 | Confirmed                                                           | Treat verified Google identity as establishing the customer's identity and ownership of their associated record without a separate claim-approval step.                                                                            | Explicit answer to REC-002; pre-sign-in record binding remains open, and arbitrary record claims are not authorized.                                                                           |
| ADR-084 | 2026-12-07 | Confirmed                                                           | Route archived-resource QR scans to the same Business's unified customer experience.                                                                                                                                               | Product owner replaced REC-003's unavailable-resource recommendation.                                                                                                                          |
| ADR-085 | 2026-12-07 | Selected under omitted-answer delegation                            | Include configuration-only template contents, preview/confirm imports without silent merges, use explicitly authorized contact management, and provide equivalent-capability guided mobile/richer representative desktop builders. | REC-001, REC-004, REC-005, and REC-006 were omitted from the reply and adopted under ADR-082.                                                                                                  |
| ADR-086 | 2026-12-07 | Confirmed                                                           | Apply completion-first across the system, including workflows whose initiating account is disabled or loses scheduled-run access.                                                                                                  | Explicit product owner replies supersede REC-008's pause recommendation; current eligibility still governs new work.                                                                           |
| ADR-087 | 2026-12-07 | Selected under omitted-answer delegation                            | Allow public business information before login, default parallel approvals to all with configurable any-one completion, and reject stale concurrent edits.                                                                         | REC-007, REC-011, and REC-012 were omitted and adopted under ADR-082. REC-010 requires conflict clarification.                                                                                 |
| ADR-088 | 2026-12-07 | Confirmed                                                           | Treat authorized, reasoned cancellation as a terminal resolution while retaining completed effects and history.                                                                                                                    | Explicit approval of REC-013 resolves REC-010; no automatic cancellation on platform changes.                                                                                                  |
| ADR-089 | 2026-12-07 | Confirmed                                                           | Keep retry-exhausted workflows ongoing until completed or explicitly resolved, blocking affected publication.                                                                                                                      | Explicit approval of REC-014.                                                                                                                                                                  |
| ADR-090 | 2026-12-07 | Confirmed                                                           | Count started scheduled runs as ongoing, not the saved recurring schedule alone.                                                                                                                                                   | Explicit approval of REC-015.                                                                                                                                                                  |
| ADR-091 | 2026-12-07 | Confirmed                                                           | Allow authorized, audited reassignment of manual steps when the original user is disabled.                                                                                                                                         | Explicit approval of REC-016.                                                                                                                                                                  |
| ADR-092 | 2026-12-07 | Confirmed                                                           | Revalidate and require explicit authorized publication after ongoing-work blockers finish.                                                                                                                                         | Explicit approval of REC-017; no automatic publication from preview.                                                                                                                           |
| ADR-093 | 2026-12-07 | Confirmed                                                           | Start the ongoing-work lifecycle at operational submission/activation; drafts and completed historical records alone do not count.                                                                                                 | Explicit approval of REC-018; active long-lived subscriptions remain covered.                                                                                                                  |
| ADR-094 | 2026-12-07 | Confirmed                                                           | Use a native NestJS backend architecture and raw PostgreSQL SQL without Prisma, other ORMs, or query builders.                                                                                                                     | Explicit product owner replacement of REC-019/020, with a strong performance goal; driver and measurable targets remain open.                                                                  |
| ADR-095 | 2026-12-07 | Confirmed                                                           | Use React/TypeScript browser clients, typed/versioned configuration rendering, and relational core plus validated metadata/JSONB custom records.                                                                                   | Product owner accepted REC-021/022/023 as recommended; REC-024 is awaiting elaboration and remains unselected.                                                                                 |
| ADR-096 | 2026-12-07 | Confirmed                                                           | Use PostgreSQL-backed durable tasks and transactional outbox with NestJS workers.                                                                                                                                                  | Product owner accepted REC-024 after elaboration; detailed worker/lease contracts remain open.                                                                                                 |
| ADR-097 | 2026-12-07 | Confirmed                                                           | Use a modular NestJS monolith with separate API and worker processes sharing code and domain services.                                                                                                                             | Explicit approval of REC-025.                                                                                                                                                                  |
| ADR-098 | 2026-12-07 | Confirmed                                                           | Use node-postgres (`pg`) as the pooled raw SQL driver.                                                                                                                                                                             | Explicit approval of REC-026; no ORM or query builder.                                                                                                                                         |
| ADR-099 | 2026-12-07 | Confirmed, subject to implementation verification                   | Evaluate/select Nest's native Node HTTP adapter with compatibility and load testing.                                                                                                                                               | Explicit approval of REC-027; no dependency/runtime version or unverified performance claim selected.                                                                                          |
| ADR-100 | 2026-12-07 | Confirmed                                                           | Use versioned SQL migrations with history, checksums, and deployment locking.                                                                                                                                                      | Explicit approval of REC-028; applied legacy migrations remain intact.                                                                                                                         |
| ADR-101 | 2026-12-07 | Confirmed                                                           | Add Business-scoped PostgreSQL RLS behind API/service authorization using verified transaction-local tenant context.                                                                                                               | Explicit approval of REC-029; runtime DB roles must not bypass isolation.                                                                                                                      |
| ADR-102 | 2026-12-07 | Confirmed                                                           | Use versioned REST/OpenAPI contracts, typed clients, and separately versioned configured-data/UI schemas.                                                                                                                          | Explicit approval of REC-030.                                                                                                                                                                  |
| ADR-103 | 2026-12-07 | Confirmed                                                           | Define modules through validated records/fields, permissions, actions, events, dependencies, and configuration versions.                                                                                                           | Explicit approval of REC-031.                                                                                                                                                                  |
| ADR-104 | 2026-12-07 | Confirmed                                                           | Reference canonical Business-scoped people, companies, and items across modules.                                                                                                                                                   | Explicit approval of REC-032; detailed master catalogs remain open.                                                                                                                            |
| ADR-105 | 2026-12-07 | Confirmed                                                           | Generate standard record views, search, history, archive/restore, and applicable import/export for custom modules.                                                                                                                 | Explicit approval of REC-033; domain and access safeguards remain mandatory.                                                                                                                   |
| ADR-106 | 2026-12-07 | Confirmed                                                           | Block module disablement while enabled modules/workflows depend on it until valid reconfiguration.                                                                                                                                 | Explicit approval of REC-034; preserve ongoing-work completion.                                                                                                                                |
| ADR-107 | 2026-12-07 | Confirmed                                                           | Enforce custom-data validation server-side on every write and mirror feedback in clients.                                                                                                                                          | Explicit approval of REC-035.                                                                                                                                                                  |
| ADR-108 | 2026-12-07 | Confirmed                                                           | Use shared raw-SQL services for authorized search, filtering, sorting, pagination, and reporting.                                                                                                                                  | Explicit approval of REC-036; no ORM/query-builder or user SQL editor.                                                                                                                         |
| ADR-109 | 2026-12-07 | Confirmed                                                           | Keep permanent internal IDs and configurable display numbers, with stable field IDs surviving label changes.                                                                                                                       | Explicit approval of REC-037/038; subsequent epoch-millisecond requirement governs ID format.                                                                                                  |
| ADR-110 | 2026-12-07 | Confirmed                                                           | Archive removed fields with historical values and dependency checks; retain linked-record history and block archival that interrupts ongoing work.                                                                                 | Explicit approval of REC-039/040.                                                                                                                                                              |
| ADR-111 | 2026-12-07 | Confirmed                                                           | Enforce Business-scoped unique fields/combinations and preserve snapshots for finalized records while operational calculations remain configurable.                                                                                | Explicit approval of REC-041/042.                                                                                                                                                              |
| ADR-112 | 2026-12-07 | Confirmed requirement; collision semantics pending                  | Use milliseconds-since-epoch primary IDs throughout the system instead of the legacy UUID/ULID direction.                                                                                                                          | Explicit product owner addition; exact timestamp values collide under concurrency, requiring explicit generator/format resolution before implementation.                                       |
| ADR-113 | 2026-12-07 | Confirmed; refines ADR-112                                          | Use an epoch-millisecond timestamp with alphabetic collision suffixes, expanding beyond one letter after exhausting 26 values.                                                                                                     | Explicit product owner selection; exact notation and first-value convention remain open.                                                                                                       |
| ADR-114 | 2026-12-07 | Confirmed                                                           | Use PostgreSQL-coordinated server allocation, globally unique record IDs, string API transport, and permanent legacy-ID mappings preserving QR/link compatibility.                                                                 | Remaining recommendations accepted explicitly; decimal-only transport is superseded by the selected alphanumeric content, while BIGINT full-ID storage is incompatible and remains unresolved. |
| ADR-115 | 2026-12-07 | Confirmed                                                           | Store the complete alphanumeric primary ID as TEXT, with a separate BIGINT epoch component where needed.                                                                                                                           | Explicit approval of REC-049 resolves incompatible full-ID BIGINT proposal.                                                                                                                    |
| ADR-116 | 2026-12-07 | Confirmed                                                           | Use an uppercase suffix starting at A and progressing through Z, AA, AB, and onward, concatenated directly to epoch-millisecond digits.                                                                                            | Explicit approval of REC-050/051/052.                                                                                                                                                          |
| ADR-117 | 2026-12-07 | Confirmed                                                           | Start A for each unused millisecond; share its counter globally and resume persisted state when a millisecond is revisited.                                                                                                        | Explicit approval of REC-053/054; atomic allocation and recovery require implementation design.                                                                                                |
| ADR-118 | 2026-12-07 | Confirmed                                                           | Support minimum-count parallel approvals and configurable deadlines, reminders, and escalation without automatic cancellation.                                                                                                     | Explicit acceptance of REC-055/056; threshold/authority validation required.                                                                                                                   |
| ADR-119 | 2026-12-07 | Confirmed                                                           | Configure a business user for integration-triggered workflows, checking current permissions at start and retaining original permissions for the active run.                                                                        | Explicit acceptance of REC-057.                                                                                                                                                                |
| ADR-120 | 2026-12-07 | Confirmed                                                           | Use guided mobile/visual desktop workflow editors and customizable localized push/email templates with field placeholders.                                                                                                         | Explicit acceptance of REC-058/059; no user code and recipient access protections remain mandatory.                                                                                            |
| ADR-121 | 2026-12-07 | Confirmed; supersedes customer-layout restriction in ADR-027        | Make every UI responsive, including appropriate PC layouts for customer web.                                                                                                                                                       | Explicit replacement of REC-060; owner/staff mobile-only channel remains unchanged.                                                                                                            |
| ADR-122 | 2026-12-07 | Confirmed clarification of ADR-021                                  | Allow modules to start from a blank no-code definition as well as an optional template; treat the six proposed capability groups as template examples, not a closed module catalog.                                                | Product owner explicitly distinguished reusable templates from modules created from scratch.                                                                                                   |
| ADR-123 | 2026-12-07 | Confirmed                                                           | Allow multiple related record types within one module.                                                                                                                                                                             | Explicit approval of REC-067.                                                                                                                                                                  |
| ADR-124 | 2026-12-07 | Confirmed                                                           | Provide the structured text/number/money/date/choice/boolean/file/link/relationship/calculation field palette.                                                                                                                     | Explicit approval of REC-068; detailed types and constraints remain open.                                                                                                                      |
| ADR-125 | 2026-12-07 | Confirmed                                                           | Support custom named actions/buttons invoking configured workflows and supported operations.                                                                                                                                       | Explicit approval of REC-069; all server safeguards remain mandatory.                                                                                                                          |
| ADR-126 | 2026-12-07 | Confirmed                                                           | Classify workflow statuses as draft, ongoing, completed, or cancelled; waiting and unresolved failures remain ongoing.                                                                                                             | Explicit approval of REC-070.                                                                                                                                                                  |
| ADR-127 | 2026-12-07 | Confirmed                                                           | Support conditional fields and sections based on values and effective permissions.                                                                                                                                                 | Explicit approval of REC-071; presentation conditions are not server authorization.                                                                                                            |
| ADR-128 | 2026-12-07 | Confirmed                                                           | Preview/test with synthetic data, simulated role/customer views, and simulated actions without real operational effects.                                                                                                           | Explicit approval of REC-072; no implicit production impersonation or data access.                                                                                                             |
| ADR-129 | 2026-12-07 | Confirmed                                                           | Base module charges on enabled capabilities, not names, and keep OWNER authorization separate from plan entitlements.                                                                                                              | Explicit approval of REC-073/074.                                                                                                                                                              |
| ADR-130 | 2026-12-07 | Confirmed                                                           | Meter disclosed runs/integrations/messages/storage with allowances; warn and restrict new starts at limits while ongoing work and reading continue.                                                                                | Explicit approval of REC-075/076; exact units/rates remain open; no silent paid overages.                                                                                                      |
| ADR-131 | 2026-12-07 | Confirmed                                                           | Preview new paid commitments and require billing authorization; provide migration grace and explicit plan acceptance without surprise retroactive charges.                                                                         | Explicit approval of REC-077/078; commercial terms remain open.                                                                                                                                |
| ADR-132 | 2026-12-07 | Confirmed                                                           | Use replaceable Cloudinary media storage and WebP image format throughout the platform.                                                                                                                                            | Explicit provider/format choice; non-image format scope and encoding details require clarification.                                                                                            |
| ADR-133 | 2026-12-07 | Confirmed                                                           | Use Vercel for application hosting.                                                                                                                                                                                                | Explicit hosting choice; database provider/regions and concrete continuous-worker execution remain open.                                                                                       |
| ADR-134 | 2026-12-07 | Confirmed                                                           | Back up the database daily.                                                                                                                                                                                                        | Explicit frequency choice; retention, storage, encryption, restore testing, and optional PITR remain open.                                                                                     |
| ADR-135 | 2026-12-07 | Confirmed                                                           | Provide authorized live foreground updates/reconnect synchronization and scoped/redacted operational monitoring.                                                                                                                   | Explicit acceptance of REC-082/083.                                                                                                                                                            |
| ADR-136 | 2026-12-07 | Confirmed                                                           | Use isolated environments, automated checks, compatible migrations, staged release, and tested recovery.                                                                                                                           | Explicit acceptance of REC-084; provider-specific worker environment behavior requires validation.                                                                                             |
| ADR-137 | 2026-12-07 | Confirmed requested constraint; deployment feasibility unresolved   | Require permanently free Vercel usage, without a paid Vercel upgrade.                                                                                                                                                              | Explicit owner direction; current Hobby commercial-use terms and continuous-worker quotas conflict with the proposed production deployment and must be resolved.                               |
| ADR-138 | 2026-12-07 | Confirmed                                                           | Use Neon PostgreSQL through raw SQL/pg.                                                                                                                                                                                            | Explicit provider selection; region/plan/integration remain open.                                                                                                                              |
| ADR-139 | 2026-12-07 | Confirmed                                                           | Preview files locally in forms and upload/attach in parallel only after Save; email daily database backups to the product owner.                                                                                                   | Explicit timing and delivery changes; required-media consistency and email packaging/encryption remain open.                                                                                   |
| ADR-140 | 2026-12-07 | Selected under omitted-answer delegation                            | Preserve non-image document formats and alert on backup failures with monthly isolated restore tests.                                                                                                                              | REC-087 and REC-090 omitted from the reply, adopted under ADR-082.                                                                                                                             |
| ADR-141 | 2026-12-07 | Confirmed clarification                                             | Retain Vercel as the owner's familiar preference while evaluating alternatives; no new host selected.                                                                                                                              | REC-091 response requests understanding alternatives rather than selecting a provider or resolving budget priority.                                                                            |
| ADR-142 | 2026-12-07 | Confirmed                                                           | Permit eligible external workers/scheduling within approved free allowances and preserve pending/failed post-Save attachments with non-duplicating retries.                                                                        | Explicit acceptance of REC-092/093/094; providers/transport remain open.                                                                                                                       |
| ADR-143 | 2026-12-07 | Confirmed                                                           | Drive backup delivery and retention from authorized configuration instead of fixed attachment/link or 30-day behavior.                                                                                                             | Explicit replacement of REC-095/096; backup scope, authority, and security controls remain open.                                                                                               |
| ADR-144 | 2026-12-07 | Confirmed; supersedes hosting-preference interpretation             | Use Vercel only for application hosting; reject Netlify and Render, including the proposed prototype path.                                                                                                                         | Explicit rejection of REC-097/098; Neon/Cloudinary remain approved, while free-tier feasibility is unresolved.                                                                                 |
| ADR-145 | 2026-12-07 | Confirmed                                                           | Separate global and Business-only backups, scope configuration authority, keep sensitive backups encrypted, and support authorized audited on-demand backups.                                                                      | Explicit acceptance of REC-099 through REC-102; detailed formats/restore contracts remain open.                                                                                                |
| ADR-146 | 2026-12-07 | Confirmed                                                           | Provide a configured combined home, unified work inbox, and unified authorized search within the active Business.                                                                                                                  | Explicit approval of REC-103/104/105.                                                                                                                                                          |
| ADR-147 | 2026-12-07 | Confirmed                                                           | Permit explicit RBAC/ABAC delegation of module/workflow/report builder rights to staff.                                                                                                                                            | Explicit approval of REC-106; protected ownership, platform limits, and publication rules remain intact.                                                                                       |
| ADR-148 | 2026-12-07 | Confirmed                                                           | Support user-selected languages with Business defaults/fallbacks and safe Business switching that preserves original context for saved operations.                                                                                 | Explicit approval of REC-107/108; translation and context coordination contracts remain open.                                                                                                  |
| ADR-149 | 2026-12-07 | Confirmed                                                           | Provide configured permission-filtered navigation and personal pin/reorder preferences without changing shared workflows.                                                                                                          | Explicit approval of REC-109/110.                                                                                                                                                              |
| ADR-150 | 2026-12-07 | Confirmed                                                           | Support shareable saved views and configured bulk actions under each viewer/actor's effective permissions and domain rules.                                                                                                        | Explicit approval of REC-111/112; bulk atomicity and recovery remain open.                                                                                                                     |
| ADR-151 | 2026-12-07 | Confirmed                                                           | Show background progress/results and save private online form drafts without uploads or workflow execution before explicit Save.                                                                                                   | Explicit approval of REC-113/114; runtime capacity and detailed draft contracts remain open.                                                                                                   |
| ADR-152 | 2026-12-07 | Confirmed                                                           | Keep customer QR web experience customer-oriented and bind pre-created individual records through verified matching Google email to stable global identity.                                                                        | Explicit approval of REC-115/116; operator/representative channels and claim safety remain intact.                                                                                             |
| ADR-153 | 2026-12-07 | Confirmed                                                           | Request action-required missing details and allow configured customer profile editing without changing protected identity/roles/financial state.                                                                                   | Explicit approval of REC-117/118.                                                                                                                                                              |
| ADR-154 | 2026-12-07 | Confirmed                                                           | Require consequential customer-action confirmation and show only authorized own/company status/history/receipts.                                                                                                                   | Explicit approval of REC-119/120; underlying domain and field restrictions remain mandatory.                                                                                                   |
| ADR-155 | 2026-12-07 | Confirmed                                                           | Support versioned reusable workflow blocks and concurrent independent steps under declared dependencies and domain transactions.                                                                                                   | Explicit approval of REC-121/122.                                                                                                                                                              |
| ADR-156 | 2026-12-07 | Confirmed                                                           | Apply the five-retry allowance per failed step execution and persist durable waiting state for later resumption.                                                                                                                   | Explicit approval of REC-123/124; completed effects are preserved and deployment wake-up feasibility remains open.                                                                             |
| ADR-157 | 2026-12-07 | Confirmed                                                           | Reconcile unknown external outcomes before consequential retry and support bounded authorized for-each processing.                                                                                                                 | Explicit approval of REC-125/126; unverifiable outcomes await authorized review.                                                                                                               |
| ADR-158 | 2026-12-07 | Confirmed                                                           | Use Business IANA timezones with Asia/Kolkata default, UTC execution timestamps, and configurable recurrence/calendar exceptions.                                                                                                  | Explicit approval of REC-127/128; historical/DST contracts remain open.                                                                                                                        |
| ADR-159 | 2026-12-07 | Confirmed                                                           | Configure missed-work skip/catch-up/review policies and deduplicate authenticated triggers/occurrences through scoped idempotency.                                                                                                 | Explicit approval of REC-129/130; consequential missed work defaults to review.                                                                                                                |
| ADR-160 | 2026-12-07 | Confirmed                                                           | Use bounded progressive retry delays with jitter for eligible transient failures; other failures require correction/review.                                                                                                        | Explicit approval of REC-131/132; five-retry step cap and reconciliation rules remain intact.                                                                                                  |
| ADR-161 | 2026-12-07 | Confirmed                                                           | Give authenticated creators direct OWNER setup access; keep representative-created businesses in DRAFT until verified owner acceptance.                                                                                            | Explicit approval of REC-133/134; no active ownerless Business.                                                                                                                                |
| ADR-162 | 2026-12-07 | Confirmed                                                           | Default representative grants to configurable 24-hour access and use permanent authenticated-context PC links with owner-visible grant controls/activity.                                                                          | Explicit approval of REC-135/136/138; QR permanence is not an access grant.                                                                                                                    |
| ADR-163 | 2026-12-07 | Confirmed                                                           | Treat owner invitations as staff approval followed by verified Google acceptance; self-requests require approval.                                                                                                                  | Explicit approval of REC-137; roles remain server-authorized.                                                                                                                                  |
| ADR-164 | 2026-12-07 | Confirmed clarification                                             | Reuse valid sessions for every QR/link entry and silently restore/refresh where possible; do not prompt Google sign-in merely because another QR was scanned.                                                                      | Explicit product owner clarification; permissions and representative grants are checked independently.                                                                                         |
| ADR-165 | 2026-12-07 | Confirmed                                                           | Keep relationship statuses independent and support a Business-wide new-access block without cross-business effects or automatic cancellation of ongoing work.                                                                      | Explicit approval of REC-139/140; protected ownership remains mandatory.                                                                                                                       |
| ADR-166 | 2026-12-07 | Confirmed                                                           | Reuse canonical Business identities for additional capacities and support configured single-use/revocable/expiring staff/ownership invitations.                                                                                    | Explicit approval of REC-141/142; QR permanence remains unchanged.                                                                                                                             |
| ADR-167 | 2026-12-07 | Confirmed                                                           | Require incoming-owner acceptance before outgoing-owner removal, retain an active owner, and notify owners of critical ownership/access changes.                                                                                   | Explicit approval of REC-143/144; audit and scoped delivery remain mandatory.                                                                                                                  |

| ADR-168 | 2026-12-07 | Confirmed | Use typed policy attributes, nested ALL/ANY groups, and safe missing-attribute evaluation while retaining OWNER and ongoing-work rules. | Explicit approval of REC-151 through REC-153. |
| ADR-169 | 2026-12-07 | Confirmed | Authorize related resources independently; provide privacy-safe denials, restricted diagnostics, and synthetic policy tests. | Explicit approval of REC-154 through REC-156. |
| ADR-170 | 2026-12-07 | Confirmed process | Consolidate the architecture, draft missing sections as proposals, and review material unresolved decisions in focused batches. | Product owner accepted the document-completion method; pending product proposals remain unapproved. |
| ADR-171 | 2026-12-07 | Confirmed | Deliver a phased first release with shared directory, configurable records/forms/tasks/approvals, QR portal, attendance, subscriptions and payments; include blank-module creation with a bounded palette. | Explicit approval of REC-163 through REC-165; long-term ERP scope remains unchanged. |
| ADR-172 | 2026-12-07 | Confirmed | Start with selected identity/media/delivery and one payment integration, essential reporting/import/export, and a controlled multi-configuration pilot. | Explicit approval of REC-166 through REC-168; specific delivery/payment providers remain unselected and no migration/deployment is authorized. |
| ADR-173 | 2026-12-07 | Confirmed | Preserve original operation/resource/field authority and authorization attributes for ongoing runs while validating live domain facts; permit only bounded original-workflow child steps as continuation. | Explicit approval of REC-169/170; unrelated new work requires current authority. |
| ADR-174 | 2026-12-07 | Confirmed | Exclude persistent directory existence from ongoing-work blockers; include activated upcoming/paused subscriptions, transitive affected dependencies and authorized blocker visibility without force-publish. | Explicit approval of REC-171 through REC-174. |
| ADR-175 | 2026-12-07 | Confirmed | Share Business receivable/payable capabilities across modules, separate fulfillment/payment state, and support explicit partial/multiple-document payment allocations. | Explicit approval of REC-157 through REC-159; allocations remain Business/counterparty/currency scoped. |
| ADR-176 | 2026-12-07 | Confirmed | Make advances/account credit opt-in, offer audited reconciliation/closing, and issue confirmed-payment receipts only after authoritative confirmation. | Explicit approval of REC-160 through REC-162; no payment provider or statutory accounting certification is selected. |
| ADR-177 | 2026-12-07 | Confirmed | Require reviewed resolution for ambiguous/conflicting identity association, retain context on invitation account mismatch, and use a separate verified/audited recovery process for rebinding. | Explicit approval of REC-175/176/180; unique verified matches remain automatic and profile edits do not transfer access. |
| ADR-178 | 2026-12-07 | Confirmed | Require authorized verified company-contact activation, explicit represented-party selection for consequential actions, and bounded delegated contact management. | Explicit approval of REC-177 through REC-179; email/domain alone grants no company authority. |
| ADR-179 | 2026-12-07 | Confirmed | Launch in English/Hindi, target three common-task taps, and permit only stale read-only nonsensitive offline summaries. | Explicit approval of REC-181/182/186; internet remains required for transactions. |
| ADR-180 | 2026-12-07 | Confirmed targets | Validate warm simple-read p95 of 500 ms, warm committed-command p95 of 1 second, normal eligible notification dispatch within 60 seconds, database RPO of 24 hours and RTO of 4 hours. | Explicit approval of REC-183 through REC-185; targets are not measured results, provider guarantees or resolution of hosting feasibility. |
| ADR-181 | 2026-12-07 | Confirmed | Support attendance ALL/ANY groups per punch and resolve person override, prioritized role policy, then Business default; snapshot the resolved policy and reject priority ambiguity. | Explicit approval of REC-187/188; biometrics remain deferred. |
| ADR-182 | 2026-12-07 | Confirmed | Extend configuration-only templates to empty teams/customer QR surfaces; require reviewed archive-conflict resolution without overwriting history. | Explicit approval of REC-189/190; never copy live identities, memberships, grants or QR identifiers. |
| ADR-183 | 2026-12-07 | Confirmed | Separate authorized owner/internal recovery approval from configuration grants and provide safeguarded category-based retention with separately reviewed sensitive erasure. | Explicit approval of REC-191/192; exact proof/retention periods remain policy/design work. |
| ADR-184 | 2026-12-07 | Confirmed with explicit override | Use Gmail SMTP for transactional email instead of the proposed Resend setup. | Product owner answered question 5 with Gmail SMTP; this explicit provider choice supersedes incompatible REC-194/197 recommendations rather than approving two email providers. |
| ADR-185 | 2026-12-07 | Confirmed | Select FCM mobile push, Razorpay initially, Business-owned merchant settlement and isolated integration test/live environments. | Explicit acceptance of remaining recommendations REC-193/195/196/198; eligibility, supported merchant connection and credentials remain to be validated. |
| ADR-186 | 2026-12-07 | Confirmed process | Put all remaining closure questions together in ARCHITECTURE.md with recommendations and editable owner-answer fields. Written answers take precedence; blank fields use recommendations. | Explicit product owner instruction; section 12 replaces further routine question batches for closure. |
| ADR-187 | 2026-12-07 | Selected under file-answer delegation | Adopt QF-001 through QF-048 recommendations as design defaults while their owner-answer fields are blank; retain explicit holds for feasibility, policy, provisioning and production validation. | Delegated defaults, not individually supplied owner answers; later written overrides require synchronized documentation. |

| ADR-188 | 2026-12-07 | Explicit owner answer | Discuss any unmet requirement, constraint or target with the owner before changing course. | QF-046 written answer; no silent substitution or weakened acceptance criteria. |
| ADR-189 | 2026-12-07 | Discovery baseline consolidated | Complete the closure review using QF-046 explicitly and the other 47 recommendations under delegation; consolidate section 13 and retain DEP-01 through DEP-08. | Owner requested review and completion; documentation closure does not authorize implementation, provisioning or migration. |
| ADR-190 | 2026-12-07 | Selected under file-answer delegation | Correlate workflow events durably, bound trigger chains, validate obligation closure and provide scoped run recovery. Defer manual skip and bulk workflow backfill. | QF-049 through QF-054. |
| ADR-191 | 2026-12-07 | Selected under file-answer delegation | Show configuration usage and diffs, require synthetic scenario checks for consequential changes, and enforce builder limits. Defer mandatory second approval, general decision tables and template upgrades. | QF-055 through QF-060. |
| ADR-192 | 2026-12-07 | Selected under file-answer delegation | Support session revocation and configurable separation of approval duties; protect pending files, sensitive fields and public/provider endpoints. Defer staff access to operational records for support. | QF-061 through QF-066. |
| ADR-193 | 2026-12-07 | Selected under file-answer delegation | Support resumable imports/exports, stable receipts, provider health and notification preferences. Prove isolated Business recovery; defer live replacement and public partner interfaces. | QF-067 through QF-072. |
| ADR-194 | 2026-12-07 | Selected under file-answer delegation | Require release compatibility, scoped rollout and safe pause, fair job execution, operational response, failure tests, and accessibility and device checks. | QF-073 through QF-078. |
| ADR-195 | 2026-12-08 | Selected under file-answer delegation | Declare allowed command entry points, hold supported command intents for approval, and limit configurable stages to custom records at launch. | QF-079 through QF-081. |
| ADR-196 | 2026-12-08 | Selected under file-answer delegation | Publish versioned builder events, retain consequential effect identities beyond response expiry, and reject updates from expired or superseded worker claims. | QF-082 through QF-084. |
| ADR-197 | 2026-12-08 | Selected under file-answer delegation | Enforce module contracts and activation readiness. Record typed links for confirmed receipts, allocations, reversals and corrections. | QF-085 through QF-087. |
| ADR-198 | 2026-12-08 | Selected under file-answer delegation | Report partial and stale composed views, provide versioned server-derived action availability, and defer a general proof engine. | QF-088 through QF-090. |

### 5.1 Recommendation Batch Outcomes

The following batch has been answered. Explicit answers supersede the original recommendations; omitted answers were adopted under ADR-082.

| ID      | Topic                              | Recommended answer                                                                                                                                 | Status                                                     |
| ------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| REC-001 | Template contents                  | Include module definitions, forms, workflows, roles/policies, dashboards, and branding configuration; exclude operational records and credentials. | Adopted under omitted-answer delegation                    |
| REC-002 | Claiming a pre-created customer    | Require the verified Google email to match the invitation/customer email; mismatches require authorized correction, not automatic record merging.  | Superseded by explicit Google-identity answer; see ADR-083 |
| REC-003 | QR for an archived resource        | Preserve the permanent QR and show unavailable; restoration reuses the same QR, subject to access checks.                                          | Superseded: open unified Business experience; see ADR-084  |
| REC-004 | Spreadsheet import interaction     | Preview field mapping and row errors, then explicitly confirm create/update behavior; avoid silent merges.                                         | Adopted under omitted-answer delegation                    |
| REC-005 | Company contact management         | Permit authorized business staff; company contacts may manage contacts only through explicit delegated permissions.                                | Adopted under omitted-answer delegation                    |
| REC-006 | Configuration builder presentation | Use guided mobile controls and a richer desktop editor for representatives, retaining the same configuration capabilities.                         | Adopted under omitted-answer delegation                    |

### 5.2 Recommendation Batch Outcomes

| ID      | Topic                                  | Recommended answer                                                                                                                         | Status                                                                                   |
| ------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| REC-007 | Content before customer login          | Show business name/logo and public information; require Google login for personal data and actions.                                        | Adopted under omitted-answer delegation                                                  |
| REC-008 | Disabled account with active workflows | Pause work requiring the disabled identity and allow authorized reassignment; distinguish disablement from ordinary permission changes.    | Superseded: let ongoing work finish; see ADR-086                                         |
| REC-009 | Scheduled user loses access            | Stop new scheduled runs and notify responsible staff; do not silently change the executing user.                                           | Explicit clarification: ongoing runs finish; future-run handling remains to be specified |
| REC-010 | Cancellation of stuck workflows        | Permit authorized cancellation with a reason and history; retain completed effects and require explicit compensating actions where needed. | Resolved through explicit REC-013 approval; see ADR-088                                  |
| REC-011 | Parallel approval completion           | Configure all-approver or any-one-approver completion, defaulting to all.                                                                  | Adopted under omitted-answer delegation                                                  |
| REC-012 | Concurrent record edits                | Reject stale edits and request refresh/review rather than silently overwriting newer changes.                                              | Adopted under omitted-answer delegation                                                  |

### 5.3 Recommendation Batch Outcomes

| ID      | Topic                                      | Recommended answer                                                                                                          | Status                                          |
| ------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| REC-013 | Explicit cancellation and completion-first | Treat authorized, reasoned cancellation as an explicit terminal resolution while preserving completed effects and history.  | Explicitly confirmed; resolves REC-010 conflict |
| REC-014 | Failed run after retry exhaustion          | Continue treating it as ongoing until resumed/completed or explicitly resolved; keep the affected publication gate blocked. | Explicitly confirmed                            |
| REC-015 | Recurring schedule versus active work      | Treat each started run as ongoing; a saved recurring schedule alone is not an ongoing run.                                  | Explicitly confirmed                            |
| REC-016 | Disabled user required for a human step    | Permit an authorized reassignment with audit history so the work can finish.                                                | Explicitly confirmed                            |
| REC-017 | Publication after blockers finish          | Require an explicit authorized Publish action after revalidation; do not automatically publish a preview.                   | Explicitly confirmed                            |
| REC-018 | Start of ongoing-work lifecycle            | Begin when the operational workflow is submitted/activated; drafts and retained completed records alone do not count.       | Explicitly confirmed                            |

### 5.4 Technical Foundation Recommendation Outcomes

The original proposals used the inspected repository as context. The product owner replaced the backend framework and persistence abstraction, accepted the client/storage recommendations, and accepted background processing after elaboration. This is architecture selection, not dependency-version selection or implementation authorization.

| ID      | Topic                              | Recommended answer                                                                                                                              | Status                                                                                  |
| ------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| REC-019 | Backend structure and stack        | Reuse Node.js/TypeScript and Express in a modular monolith with explicit module/service boundaries.                                             | Superseded by native NestJS architecture; ADR-094                                       |
| REC-020 | Primary persistence                | Retain PostgreSQL and Prisma with Business-scoped constraints and transactional commands.                                                       | Superseded by raw PostgreSQL without ORM/query builder; ADR-094                         |
| REC-021 | Browser implementation             | Reuse React/TypeScript for customer mobile-browser flows and representative PC configuration.                                                   | Explicitly accepted as recommended; ADR-095                                             |
| REC-022 | Configured UI delivery             | Let Flutter and web render typed, versioned configuration through shared component contracts; enforce rules server-side.                        | Explicitly accepted as recommended; ADR-095                                             |
| REC-023 | Standard and custom record storage | Keep core integrity-sensitive domains relational; use validated metadata and JSONB custom fields/records without per-business physical schemas. | Explicitly accepted as recommended; ADR-095                                             |
| REC-024 | Asynchronous operations            | Use durable workers and a transactional outbox for automation, scheduling, integrations, and delivery. Queue/vendor details remain open.        | Confirmed after elaboration: PostgreSQL-backed tasks/outbox and NestJS workers; ADR-096 |

### 5.5 Implementation Recommendation Outcomes

| ID      | Topic                           | Recommended answer                                                                                                                                                 | Status                                                   |
| ------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| REC-025 | Backend deployment structure    | Modular NestJS monolith with API and worker entry points sharing the codebase and domain services.                                                                 | Explicitly confirmed                                     |
| REC-026 | Raw SQL driver                  | Use node-postgres (`pg`) only as a low-level pooled driver; write parameterized SQL explicitly.                                                                    | Explicitly confirmed                                     |
| REC-027 | HTTP transport                  | Evaluate/select Nest's native Node HTTP adapter, subject to dependency compatibility and representative load tests. No unconditional speed guarantee.              | Explicitly confirmed, with stated verification condition |
| REC-028 | SQL migration mechanism         | Versioned plain SQL files with recorded application history/checksums and a deployment lock; no ORM-generated migrations.                                          | Explicitly confirmed                                     |
| REC-029 | Database tenant isolation       | Add PostgreSQL Business-scoped row-level security behind API/service checks, with transaction-local verified Business context and a non-bypassing runtime DB role. | Explicitly confirmed                                     |
| REC-030 | API and configuration contracts | Versioned REST/OpenAPI contracts and typed clients, with separate versioned schemas for configured records and UI.                                                 | Explicitly confirmed                                     |

Technical references for this pending batch: [node-postgres queries](https://node-postgres.com/features/queries), [Nest HTTP adapters](https://docs.nestjs.com/techniques/performance), [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), and [Nest OpenAPI](https://docs.nestjs.com/openapi/introduction). These support available mechanisms; the recommendations remain design choices awaiting response.

### 5.6 Shared-Module Engine Recommendation Outcomes

| ID      | Topic                                | Recommended answer                                                                                                                                                   | Status               |
| ------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-031 | Module definition contract           | Each module declares records/fields, permissions, actions, events, dependencies, and configuration version in a validated definition.                                | Explicitly confirmed |
| REC-032 | Shared business data                 | Reference canonical Business-scoped people/company/item records across modules instead of duplicating the same entity per module. Exact master catalogs remain open. | Explicitly confirmed |
| REC-033 | Standard custom-module capabilities  | Provide generated list/detail/form views, search, history, archive/restore, and applicable import/export from module definitions, subject to permissions.            | Explicitly confirmed |
| REC-034 | Disabling a module with dependencies | Prevent disablement while enabled modules/workflows require it; show dependencies and require valid reconfiguration first.                                           | Explicitly confirmed |
| REC-035 | Custom-data validation               | Apply typed field/record rules server-side to every write path and mirror validation in clients for feedback.                                                        | Explicitly confirmed |
| REC-036 | Shared query services                | Centralize permission-aware search, filtering, sorting, pagination, and report access in raw-SQL services without adding an ORM/query-builder dependency.            | Explicitly confirmed |

### 5.7 Record Identity and Change Recommendation Outcomes

| ID      | Topic                                 | Recommended answer                                                                                                             | Status                                                          |
| ------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| REC-037 | Record identity and display numbering | Use stable internal IDs and separately configurable human-readable record numbers.                                             | Explicitly confirmed; epoch-millisecond primary-ID format added |
| REC-038 | Renaming configured fields            | Give fields stable IDs so changing a label does not lose values or break references.                                           | Explicitly confirmed                                            |
| REC-039 | Removing configured fields            | Archive/hide field definitions and retain historical values; validate dependent workflows/reports before publishing removal.   | Explicitly confirmed                                            |
| REC-040 | Archiving linked records              | Preserve historical links and block archival that would interrupt ongoing work; restrict new use according to lifecycle rules. | Explicitly confirmed                                            |
| REC-041 | Custom uniqueness rules               | Support Business-scoped unique fields and field combinations with concurrency-safe enforcement.                                | Explicitly confirmed                                            |
| REC-042 | Recalculation and finalized history   | Recalculate operational views as configured, but preserve explicit snapshots for finalized historical records.                 | Explicitly confirmed                                            |

### 5.8 Primary-ID Recommendation Outcomes

| ID      | Topic                                               | Recommended answer                                                                                                            | Status                                                                                 |
| ------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| REC-043 | Exact milliseconds versus collision-safe derived ID | Use an epoch-millisecond-based ID with a collision sequence; this is not literally the timestamp alone and requires approval. | Confirmed with alphabetic suffix and expanding length; ADR-113                         |
| REC-044 | Generator authority                                 | Generate server-side with PostgreSQL-coordinated allocation across API/worker processes.                                      | Explicitly accepted as recommended                                                     |
| REC-045 | Uniqueness scope                                    | Make allocated internal IDs unique across platform record types.                                                              | Explicitly accepted as recommended                                                     |
| REC-046 | PostgreSQL storage                                  | Use BIGINT with a validated bounded generator layout.                                                                         | Superseded by explicitly approved TEXT full-ID storage; REC-049 / ADR-115              |
| REC-047 | API representation                                  | Transport IDs as decimal strings to avoid large-integer precision loss in JavaScript clients.                                 | String transport accepted; content becomes alphanumeric under explicit format decision |
| REC-048 | Legacy ID migration                                 | Allocate new IDs with permanent old-to-new mappings and retain existing QR/link compatibility.                                | Explicitly accepted as recommended                                                     |

### 5.9 ID Encoding Recommendation Outcomes

| ID      | Topic                                   | Recommended answer                                                                                         | Status                                                 |
| ------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| REC-049 | Full ID storage with letters            | Store the complete ID as TEXT; keep epoch component as BIGINT where needed.                                | Explicitly confirmed; resolves REC-046 incompatibility |
| REC-050 | Suffix on the first record              | Begin with A for the first allocation in a millisecond, then B, and so on.                                 | Explicitly confirmed                                   |
| REC-051 | Alphabetic progression                  | Use uppercase A through Z, then AA, AB through AZ, BA, and so on.                                          | Explicitly confirmed                                   |
| REC-052 | Timestamp/suffix separator              | Concatenate digits and uppercase letters without a separator.                                              | Explicitly confirmed                                   |
| REC-053 | Sequence scope per millisecond          | Start at A for a previously unused millisecond and share the counter across all record types/processes.    | Explicitly confirmed                                   |
| REC-054 | Clock rollback or revisited millisecond | Continue from its persisted allocation counter; never reset a previously used millisecond and reuse an ID. | Explicitly confirmed                                   |

### 5.10 Workflow and Customer Experience Recommendation Outcomes

| ID      | Topic                               | Recommended answer                                                                                                                                | Status                                                                      |
| ------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| REC-055 | Minimum-count parallel approvals    | Support a configured K-of-N approval threshold alongside all/any-one completion, validating the threshold.                                        | Explicitly accepted as recommended                                          |
| REC-056 | Approval deadlines                  | Support configured reminders and escalation without automatically cancelling ongoing work.                                                        | Explicitly accepted as recommended                                          |
| REC-057 | Integration-triggered run authority | Configure a business user for each integration-triggered workflow; check current permissions at start and retain original authority for that run. | Explicitly accepted as recommended                                          |
| REC-058 | No-code workflow editor             | Use guided steps on mobile and a visual connected-step editor on representative desktop, with equivalent capabilities and no user code.           | Explicitly accepted as recommended                                          |
| REC-059 | Notification template customization | Allow push/email templates with field-picker placeholders and localization, subject to recipient data authorization.                              | Explicitly accepted as recommended                                          |
| REC-060 | Customer links opened on desktop    | Render the same mobile-width customer UI centered in the browser; no separate desktop-oriented customer product.                                  | Superseded by fully responsive UI including appropriate PC layouts; ADR-121 |

### 5.11 Accepted Template and Capability Examples

The product owner accepted these groups as template examples and explicitly reaffirmed module creation from scratch. Templates are optional starting points for any Business, not mandatory industry bundles, universal enabled defaults, or an exhaustive module catalog. They do not establish an implementation order or complete domain contracts.

| ID      | Capability group        | Recommended availability                                                                                                                        | Status                                                |
| ------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| REC-061 | Products and services   | Shared configurable catalogs with units, variants, and pricing.                                                                                 | Accepted as template example; detailed contracts open |
| REC-062 | Sales and procurement   | Quotations, sales/purchase orders, fulfillment, and returns through configured workflows.                                                       | Accepted as template example; detailed contracts open |
| REC-063 | Inventory               | Stock movements, reservations, and stock locations as operational records within one Business, not another tenant layer.                        | Accepted as template example; detailed contracts open |
| REC-064 | Scheduling and bookings | Resources, availability, appointments, reservations, and recurring bookings.                                                                    | Accepted as template example; detailed contracts open |
| REC-065 | Workforce               | Attendance, shifts, leave, tasks, and payroll capabilities available through business configuration.                                            | Accepted as template example; detailed contracts open |
| REC-066 | Finance                 | Configurable invoicing, receipts, payments, expenses, ledger, and accounting capabilities; detailed accounting/statutory contracts remain open. | Accepted as template example; detailed contracts open |

### 5.12 Blank-Module Builder Recommendation Outcomes

The product owner explicitly accepted all six recommendations defining the building blocks for modules created from scratch.

| ID      | Topic                               | Recommended answer                                                                                                                                                                           | Status               |
| ------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-067 | Multiple record types in one module | Allow a module to define multiple related record types, such as equipment, service requests, and service history.                                                                            | Explicitly confirmed |
| REC-068 | Field palette                       | Provide text, numeric, money, date/time, choice, boolean, file, link, relationship, and calculated fields through structured controls; exact types and constraints require design.           | Explicitly confirmed |
| REC-069 | Custom buttons and actions          | Let builders add named actions/buttons that invoke configured workflows and supported domain commands, with server authorization and validation.                                             | Explicitly confirmed |
| REC-070 | Workflow lifecycle classification   | Classify custom workflow statuses as draft, ongoing, completed, or cancelled so platform ongoing-work gates are deterministic; waiting/retry-exhausted states remain ongoing until resolved. | Explicitly confirmed |
| REC-071 | Conditional forms                   | Support conditional fields and sections based on record values and effective permissions; presentation conditions do not replace server validation or authorization.                         | Explicitly confirmed |
| REC-072 | Builder preview/test data           | Use synthetic sample data and simulated role/customer views, workflow outcomes, and external actions without real operational side effects or implicit access to production records.         | Explicitly confirmed |

### 5.13 Plan and Entitlement Recommendation Outcomes

These confirmed policies concern platform charges to businesses, not customer-facing prices or the Business's own configurable finance workflows. No numerical price, fee, or live billing action is authorized by this architecture discussion.

| ID      | Topic                                | Recommended answer                                                                                                                                                                                          | Status               |
| ------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-073 | Module pricing with custom modules   | Base module charges on enabled platform capabilities rather than user-chosen module names, alongside the confirmed Business subscription and usage dimensions.                                              | Explicitly confirmed |
| REC-074 | OWNER versus plan entitlements       | OWNER ALL grants full Business authorization but remains subject to platform plan entitlements and restrictions on new work; preserve reading and ongoing-work continuation.                                | Explicitly confirmed |
| REC-075 | Usage meters                         | Meter clearly disclosed workflow runs, integration calls, message delivery, and storage with bundled allowances; do not bill individual clicks or ordinary screen views. Exact units and rates remain open. | Explicitly confirmed |
| REC-076 | Reached limits                       | Notify as limits approach and restrict new starts when reached; preserve already-running work and authorized reading. Do not silently incur unapproved paid overages.                                       | Explicitly confirmed |
| REC-077 | Paid configuration changes           | Preview pricing/entitlement impact and require explicit approval from an authorized billing user before new paid commitments take effect.                                                                   | Explicitly confirmed |
| REC-078 | Existing-business billing transition | Provide a migration grace period with usage/plan preview and explicit plan acceptance; no surprise retroactive charges. Duration and commercial terms remain open.                                          | Explicitly confirmed |

### 5.14 Operations Recommendation Outcomes

| ID      | Topic                   | Recommended answer                                                                                                                                                   | Status                                                                                         |
| ------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| REC-079 | File storage and access | Private object storage, scoped metadata in PostgreSQL, and short-lived authorized file links; provider open.                                                         | Explicit provider choice: replaceable Cloudinary, WebP images; privacy requirements retained   |
| REC-080 | Hosting region          | Prefer an India region for API/workers, database, and primary storage, subject to provider availability and measured latency; no provider selected.                  | Explicit hosting choice: Vercel; actual regions and database provider remain open              |
| REC-081 | Backups                 | Encrypted automated backups, database point-in-time recovery, and regular restoration tests; retention/recovery targets open.                                        | Explicit selection: daily database backup; additional details/PITR not selected by this answer |
| REC-082 | Live updates            | Update authorized foreground data as changes occur and resynchronize on reconnect; use push/email for configured background notifications; transport open.           | Explicitly accepted as recommended                                                             |
| REC-083 | Monitoring              | Track errors, latency, slow queries, work backlog/failures, and usage with scoped identifiers and sensitive-data redaction.                                          | Explicitly accepted as recommended                                                             |
| REC-084 | Releases                | Isolated development/staging/production, automated checks, compatible migrations, staged cutover, and tested recovery; no deployment authorized by design selection. | Explicitly accepted as recommended                                                             |

### 5.15 Provider and Backup Recommendation Outcomes

| ID      | Topic                             | Recommended answer                                                                                                                                                  | Status                                                                                                       |
| ------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| REC-085 | Vercel worker mechanism           | Use Vercel Daemons for the NestJS PostgreSQL-consuming worker, subject to public-beta/plan/environment compatibility verification; retain durable PostgreSQL state. | Not selected: owner requires forever-free Vercel; current terms/quotas need resolution                       |
| REC-086 | PostgreSQL provider with Vercel   | Use Neon through a Vercel integration, retaining raw SQL/pg; region, pooling, and commercial plan require validation.                                               | Neon explicitly confirmed; integration/region/plan remain open                                               |
| REC-087 | Non-image formats                 | Apply WebP to images; retain PDF/CSV/Excel and other non-image documents in their appropriate formats, optionally generating protected image previews.              | Adopted under omitted-answer delegation                                                                      |
| REC-088 | Upload route                      | Authorize scoped direct-to-Cloudinary uploads from clients using server-approved parameters; verify completed assets before binding to records.                     | Timing explicitly clarified: local preview until Save, then parallel upload/attachment; transport still open |
| REC-089 | Daily-backup retention/protection | Retain 30 daily database backups, encrypted in private backup storage separate from the live database. Storage provider and backup method remain open.              | Owner selected email delivery; retention/encryption/attachment details not yet resolved                      |
| REC-090 | Backup readiness                  | Alert the internal team on failed daily backups and test restores monthly in an isolated recovery environment.                                                      | Adopted under omitted-answer delegation                                                                      |

### 5.16 Budget, Upload, and Email-Backup Decision Outcomes

| ID      | Topic                             | Recommended answer                                                                                                                                                            | Status                                                                                      |
| ------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| REC-091 | Free Vercel/commercial conflict   | Prioritize the stated zero-Vercel-spend constraint and permit evaluation of a commercially eligible alternative host instead of assuming Hobby is eligible; no paid upgrade.  | Vercel remains familiar preference; alternatives requested, host/budget priority unresolved |
| REC-092 | Worker/scheduler placement        | Allow a separate eligible worker/scheduler within an explicitly approved free allowance if required; preserve PostgreSQL checkpoints and avoid an always-on Hobby dependency. | Explicitly accepted as recommended                                                          |
| REC-093 | Post-Save attachment presentation | Save metadata with explicit Uploading status; do not finalize evidence-required transitions until verified attachments exist.                                                 | Explicitly accepted as recommended                                                          |
| REC-094 | Upload failure                    | Retain the saved record, mark failed attachments, and offer retry without duplicating records; keep required-media transitions pending.                                       | Explicitly accepted as recommended                                                          |
| REC-095 | Email-backup packaging            | Send an encrypted backup attachment when feasible; use a secure expiring download link for larger backups, with decryption access separate.                                   | Superseded by configurable behavior; supported choices/security controls open               |
| REC-096 | Backup retention                  | Retain 30 daily encrypted backup versions in private archive storage; recipient mailbox retention remains under the owner's control.                                          | Superseded by configurable retention; fixed 30-day policy not selected                      |

### 5.17 Hosting Evaluation and Backup Control Outcomes

| ID      | Topic                          | Recommended answer                                                                                                                         | Status                             |
| ------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| REC-097 | Web hosting candidate          | Evaluate Netlify first for React web clients; no host switch or assumed NestJS/worker compatibility.                                       | Explicitly rejected: Vercel only   |
| REC-098 | Backend prototype candidate    | Permit Render Free for NestJS prototype/testing only; do not treat sleeping instances as always-on production or worker infrastructure.    | Explicitly rejected: Vercel only   |
| REC-099 | Backup scope                   | Separate full-platform backups from Business-scoped backups/exports.                                                                       | Explicitly accepted as recommended |
| REC-100 | Backup configuration authority | Global settings require platform-owner/explicit backup-admin authority; business-authorized roles configure only their Business's backups. | Explicitly accepted as recommended |
| REC-101 | Backup encryption              | Keep sensitive backups encrypted while delivery, recipients, schedule, and retention remain configurable within scope.                     | Explicitly accepted as recommended |
| REC-102 | On-demand backup               | Permit authorized manual backup/export alongside schedules, with auditing and scope checks.                                                | Explicitly accepted as recommended |

### 5.18 Daily Experience Recommendation Outcomes

| ID      | Topic                          | Recommended answer                                                                                                                                                | Status               |
| ------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-103 | Combined workspace home        | Provide a role/permission-aware home with relevant summaries, assigned work, and quick actions; business configuration controls the shared layout.                | Explicitly confirmed |
| REC-104 | Unified work inbox             | Gather assigned tasks, approvals, and actionable reminders across modules within the active Business.                                                             | Explicitly confirmed |
| REC-105 | Business-wide search           | Search permitted records across enabled modules in the active Business, enforcing record/field authorization.                                                     | Explicitly confirmed |
| REC-106 | Delegated builder rights       | Permit owners to delegate module/workflow/report configuration to staff through explicit RBAC/ABAC permissions; preserve protected ownership and platform limits. | Explicitly confirmed |
| REC-107 | Language selection             | Let each user choose a supported UI language, with the configured Business default/fallback; configurable content uses supplied translations and fallbacks.       | Explicitly confirmed |
| REC-108 | Switching Business during work | Prompt to save/discard unsaved forms; already-saved workflows/uploads continue bound to their original Business and actor context.                                | Explicitly confirmed |

### 5.19 Navigation and Productivity Recommendation Outcomes

| ID      | Topic                          | Recommended answer                                                                                                                                         | Status               |
| ------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-109 | Navigation                     | Configure navigation per Business/role with sensible defaults, filtering all destinations/actions through effective permissions.                           | Explicitly confirmed |
| REC-110 | Personal workspace preferences | Let users pin/reorder permitted shortcuts/widgets in their own workspace without modifying shared workflows or granting access.                            | Explicitly confirmed |
| REC-111 | Saved views                    | Support saved filters, columns, sorting, and grouping; allow permission-controlled sharing while enforcing each viewer's data scope.                       | Explicitly confirmed |
| REC-112 | Bulk actions                   | Support configured multi-record actions with per-record authorization/validation, consequential-change preview/confirmation, and explicit outcomes.        | Explicitly confirmed |
| REC-113 | Long-running operation UI      | Show progress/status, failures, and results for background imports/exports/bulk work and notify on completion as configured; no false early success.       | Explicitly confirmed |
| REC-114 | Form drafts                    | Periodically save private online form drafts scoped to user/Business; keep files local until explicit Save and do not execute workflows from draft saving. | Explicitly confirmed |

### 5.20 Customer QR Experience Recommendation Outcomes

| ID      | Topic                             | Recommended answer                                                                                                                                                                                                                       | Status                                                 |
| ------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| REC-115 | Owner/staff opening a customer QR | Show the configured customer experience rather than an operator web dashboard, even for the same Google identity; preserve the mobile-only operator channel.                                                                             | Explicitly confirmed                                   |
| REC-116 | Pre-sign-in identity binding      | Capture the intended Google email for an unclaimed customer record; automatically bind on backend-verified matching Google login, then retain the stable global-user association. Profile contact-email edits do not transfer ownership. | Explicitly confirmed; resolves identity-hint selection |
| REC-117 | Missing required customer details | After login, request only missing configured fields required for the selected action, before executing it.                                                                                                                               | Explicitly confirmed                                   |
| REC-118 | Customer self-profile fields      | Let businesses configure customer-readable/editable profile fields under server authorization; protect identity binding, roles, and financial state from generic self-editing.                                                           | Explicitly confirmed                                   |
| REC-119 | Customer action confirmation      | Require explicit customer confirmation for interactive purchases/payments and consequential destructive/security changes; respect configured confirmations for other actions.                                                            | Explicitly confirmed                                   |
| REC-120 | Customer history                  | Provide configurable authorized status/history/receipts for the customer's own records and company records they are explicitly permitted to access; exclude unrelated customer/internal data.                                            | Explicitly confirmed                                   |

### 5.21 Workflow Execution Recommendation Outcomes

| ID      | Topic                   | Recommended answer                                                                                                                                                                  | Status               |
| ------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-121 | Reusable subworkflows   | Save reusable workflow blocks with explicit inputs/outputs, dependencies, and versions; apply publication and ongoing-work rules to affected definitions.                           | Explicitly confirmed |
| REC-122 | Parallel steps          | Run independent workflow steps in parallel, respecting declared prerequisites and transactional domain invariants.                                                                  | Explicitly confirmed |
| REC-123 | Retry unit              | Apply the five-retry allowance to the failed step, preserving completed steps; authorized manual resumption renews that step's allowance.                                           | Explicitly confirmed |
| REC-124 | Durable waits           | Support waiting for dates/times, events, or human input through persisted state and later resumption, not a continuously running request.                                           | Explicitly confirmed |
| REC-125 | Unknown external result | Check/reconcile external status before retrying an action whose outcome is unknown; if unverifiable, wait for authorized review instead of risking duplicate consequential effects. | Explicitly confirmed |
| REC-126 | Iteration               | Provide bounded for-each processing of selected records with progress, authorized scope, validation, and controls preventing unbounded loops.                                       | Explicitly confirmed |

### 5.22 Scheduling and Trigger Recommendation Outcomes

| ID      | Topic                              | Recommended answer                                                                                                                                                                         | Status               |
| ------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| REC-127 | Schedule timezone                  | Use a configurable Business IANA timezone, defaulting to Asia/Kolkata for India, with execution timestamps stored in UTC and date-only values kept as local dates.                         | Explicitly confirmed |
| REC-128 | Recurrence and calendar exceptions | Support configurable weekdays, time windows, recurrence, and excluded dates/holidays per schedule.                                                                                         | Explicitly confirmed |
| REC-129 | Missed scheduled work              | Require a skip/catch-up/review policy per workflow; default consequential missed work to review rather than silently skipping or firing a large catch-up batch.                            | Explicitly confirmed |
| REC-130 | Duplicate triggers                 | Deduplicate authenticated external events and schedule occurrences with scoped idempotency keys; preserve intentional distinct operations.                                                 | Explicitly confirmed |
| REC-131 | Retry timing                       | Use progressively longer delays with jitter within configured bounds and the confirmed five-retry cap; no exact timing promise before runtime validation.                                  | Explicitly confirmed |
| REC-132 | Retryable failures                 | Automatically retry eligible transient failures; validation, authorization, and other permanent failures require correction/review. Unknown external outcomes follow reconciliation rules. | Explicitly confirmed |

### 5.23 Business Onboarding and Access Recommendation Outcomes

| ID      | Topic                                     | Recommended answer                                                                                                                                                            | Status                                                              |
| ------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| REC-133 | Owner-created Business                    | Assign the authenticated creator protected direct OWNER access, then offer blank setup or a template; no branch creation.                                                     | Explicitly confirmed                                                |
| REC-134 | Representative-created Business           | Keep it in setup/DRAFT until the intended owner accepts through verified Google identity; do not activate an ownerless Business.                                              | Explicitly confirmed                                                |
| REC-135 | Representative access duration            | Default approved access to 24 hours, with owner-configurable duration, renewal, and revocation; ongoing-work rules still apply.                                               | Explicitly confirmed                                                |
| REC-136 | Representative PC QR/link                 | Use a permanent context/navigation link, not embedded login credentials or automatic access; require Google authentication and current authorized representative grant.       | Explicitly confirmed; reuse valid sessions without repeated sign-in |
| REC-137 | Staff invite versus self-request          | Owner invitation is the approval, followed by verified matching Google acceptance; self-requests remain pending until authorized approval. Assign only server-approved roles. | Explicitly confirmed                                                |
| REC-138 | Owner visibility of representative access | Show active access grants, expiry, renew/revoke controls, and scoped configuration activity in the mobile app.                                                                | Explicitly confirmed                                                |

### 5.24 Relationship Lifecycle and Ownership Recommendation Outcomes

| ID      | Topic                            | Recommended answer                                                                                                                                                                                    | Status               |
| ------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-139 | Independent relationships        | Manage staff/customer/supplier statuses independently so removing one capacity does not automatically remove the others.                                                                              | Explicitly confirmed |
| REC-140 | Business-wide block              | Support an authorized Business-wide block preventing new access/automatic QR reactivation, without affecting other businesses or automatically cancelling ongoing work; preserve protected ownership. | Explicitly confirmed |
| REC-141 | Adding a new capacity            | Reuse the existing canonical Business person/company record and add a relationship rather than duplicate the identity/profile. Historical duplicate resolution remains controlled.                    | Explicitly confirmed |
| REC-142 | Invitations                      | Make staff/ownership invitations single-use, revocable, and expiring under configurable rules; permanent QR navigation remains separate from invitation/access validity.                              | Explicitly confirmed |
| REC-143 | Ownership transfer               | Require incoming-owner acceptance before removing the outgoing owner and preserve at least one active owner.                                                                                          | Explicitly confirmed |
| REC-144 | Ownership/security notifications | Notify affected owners about ownership and critical access changes through configured push/email, with audit records.                                                                                 | Explicitly confirmed |

### 5.25 Provisional Migration and Cutover Recommendations

REC-145 through REC-150 are provisionally accepted as recommended for planning. The product owner explicitly deferred final migration decisions until migration is requested. Reassess and finalize these recommendations at that time. No live migration, cutover, shutdown, overwrite, or deployment is authorized.

| ID      | Topic                       | Recommended answer                                                                                                                                                                                         | Status  |
| ------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| REC-145 | Conflicting legacy settings | Show conflicts in old roles/policies/plans/settings and require authorized owner review rather than silently choosing a branch's settings or broadening access.                                            | Pending |
| REC-146 | Legacy numbers and receipts | Preserve historical numbers/receipts and source provenance; assign new Business-level display numbers only where needed with mappings, not destructive renumbering.                                        | Pending |
| REC-147 | Migration reconciliation    | Compare scoped record counts, confirmed financial totals/balances, attendance timestamps/evidence, identities, and links before approval.                                                                  | Pending |
| REC-148 | Cutover with ongoing work   | Report affected ongoing-work blockers and wait for completion or authorized terminal resolution before cutover, consistent with completion-first; dry runs may happen earlier without changing live state. | Pending |
| REC-149 | Older app compatibility     | Provide temporary legacy-compatible routes/mappings through NestJS during controlled client rollout, without restoring an Organization/Branch target domain.                                               | Pending |
| REC-150 | Cutover recovery            | Preserve post-cutover writes and history through a tested recovery/routing plan; do not blindly restore an older database over newer live records.                                                         | Pending |

### 5.26 Structured Authorization Recommendation Outcomes

| ID      | Topic                 | Recommended answer                                                                                                                                            | Status               |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-151 | Policy attributes     | Offer typed controls for actor relationships/teams, record ownership/assignment/status/value, and Business-local time/calendar context; no user expressions.  | Explicitly confirmed |
| REC-152 | Condition composition | Support nested ALL/ANY groups, explicit comparison operators, and plain-language summaries.                                                                   | Explicitly confirmed |
| REC-153 | Missing attributes    | Deny ordinary policy-dependent operations when required attributes cannot be evaluated; preserve protected OWNER behavior and existing-work completion rules. | Explicitly confirmed |
| REC-154 | Related-record access | A link or parent record does not grant access to related records or fields; authorize each separately.                                                        | Explicitly confirmed |
| REC-155 | Denial explanation    | Show actionable privacy-safe messages; restrict detailed policy diagnostics to authorized administrators.                                                     | Explicitly confirmed |
| REC-156 | Policy testing        | Provide synthetic allowed/denied scenarios covering roles, teams, record states, missing attributes, and cross-Business rejection before publication.         | Explicitly confirmed |

### 5.27 Shared Finance Recommendation Outcomes

REC-157 through REC-162 are explicitly confirmed as shared financial capabilities. They do not require a uniform accounting interface or select a payment provider.

| ID      | Topic                          | Recommended answer                                                                                                                                             | Status               |
| ------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-157 | Shared finance                 | Use one Business-scoped finance capability for customer receivables and supplier payables across modules, with distinct accounts and source links.             | Explicitly confirmed |
| REC-158 | Operational and payment states | Track fulfillment and payment independently; configured workflows may require payment before fulfillment.                                                      | Explicitly confirmed |
| REC-159 | Payment allocation             | Allow partial payments and one payment allocated across multiple eligible documents of the same Business/counterparty/currency, without double allocation.     | Explicitly confirmed |
| REC-160 | Advances and credits           | Offer explicitly enabled advance-payment/account-credit support; reject overpayment by default until enabled. Record credits through immutable ledger history. | Explicitly confirmed |
| REC-161 | Reconciliation                 | Provide optional cash/bank/UPI reconciliation and daily closing with permissioned, audited discrepancy adjustments.                                            | Explicitly confirmed |
| REC-162 | Receipt confirmation           | Issue confirmed-payment receipts only after authoritative confirmation; keep pending evidence submissions visibly distinct.                                    | Explicitly confirmed |

### 5.28 First-Release Review Outcomes

REC-163 through REC-168 were explicitly accepted as recommended. Finance proposals REC-157 through REC-162 remain pending for their own review. Confirmed phasing does not narrow the long-term universal ERP scope.

| ID      | Topic                          | Recommended answer                                                                                                                                                                                                                            | Status               |
| ------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-163 | Release strategy               | Deliver a complete usable foundation first, then expand capability depth in phases.                                                                                                                                                           | Explicitly confirmed |
| REC-164 | First operational capabilities | Include people/teams, configurable records/forms/tasks/approvals, customer QR portal, attendance, subscriptions, and payment recording/confirmation. Stock, procurement, restaurant ordering, and other specialist capabilities follow later. | Explicitly confirmed |
| REC-165 | Blank-module scope             | Include new-module creation from the first release with a documented subset of fields, relationships, calculations, and actions; expand compatibly.                                                                                           | Explicitly confirmed |
| REC-166 | Initial integrations           | Google identity, Cloudinary media, push/email delivery, and one online-payment provider alongside manual recording. Delivery/payment providers require separate selection.                                                                    | Explicitly confirmed |
| REC-167 | First reporting scope          | Authorized lists/search, saved filters, key summaries, and applicable CSV/Excel import/export first; advanced custom chart/report composition later.                                                                                          | Explicitly confirmed |
| REC-168 | Pilot                          | Validate multiple business configurations in a controlled pilot before wider release, with security/recovery/workflow/usability acceptance checks. No existing-business migration is authorized.                                              | Explicitly confirmed |

### 5.29 Completion Authority and Publication Review Outcomes

REC-169 through REC-174 are explicitly confirmed. They refine completion-first rules without a force-publish or automatic-cancellation exception.

| ID      | Topic                                | Recommended answer                                                                                                                                                                                                                                                                         | Status               |
| ------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| REC-169 | Original authority versus live facts | Capture the starting actor's permitted operations, record/field scope, and authorization-relevant ABAC attributes for the run. Continue to validate live Business ownership, financial/stock/domain constraints and actual evidence; original authority does not freeze operational facts. | Explicitly confirmed |
| REC-170 | Child work                           | Treat bounded child steps declared by the original workflow version as continuation of its purpose and authority. Independent new workflows or scope expansion require current eligibility and permissions.                                                                                | Explicitly confirmed |
| REC-171 | Persistent directory records         | An active person, company, team or role is not ongoing work merely by existing. Related submitted/in-flight operations remain blockers; edits still enforce ownership and reference integrity.                                                                                             | Explicitly confirmed |
| REC-172 | Subscription blockers                | Activated nonterminal subscriptions, including upcoming and paused ones, remain ongoing until completion or authorized terminal resolution. Unactivated drafts and completed historical subscriptions do not block solely by existing.                                                     | Explicitly confirmed |
| REC-173 | Dependency impact                    | Calculate affected scope transitively through declared field, calculation, workflow, report and module dependencies. Require affected ongoing work to finish; unrelated work remains unblocked.                                                                                            | Explicitly confirmed |
| REC-174 | Blocker visibility                   | Show authorized users the affected areas, permitted blocker details and reasons, and links to authorized resolution actions. Show an expected end only when reliably known; never offer force-publish.                                                                                     | Explicitly confirmed |

### 5.30 Identity Conflicts and Company Representation Outcomes

REC-175 through REC-180 are explicitly confirmed. Unique verified-email matches retain automatic association; reviewed resolution applies to ambiguity/conflicts rather than a routine customer approval queue.

| ID      | Topic                       | Recommended answer                                                                                                                                                                                                                                                                            | Status               |
| ------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-175 | Ambiguous identity match    | If multiple Business profiles match or a profile is bound to another identity, stop automatic association and require authorized reviewed resolution. Preserve records/history; never silently merge identities or ledgers.                                                                   | Explicitly confirmed |
| REC-176 | Invitation account mismatch | Explain the mismatch safely and allow explicit account switching while retaining invitation context. Never rebind the invitation to the currently signed-in account or silently sign out a valid session.                                                                                     | Explicitly confirmed |
| REC-177 | Company contact activation  | Require an authorized invitation/grant and acceptance through the intended verified Google identity. Matching a company email/domain alone never grants representation.                                                                                                                       | Explicitly confirmed |
| REC-178 | Acting for multiple parties | When acting for self or multiple companies, require clear party selection before consequential actions and record the represented party on the operation.                                                                                                                                     | Explicitly confirmed |
| REC-179 | Contact delegation limits   | A contact may invite/manage other contacts only with explicit delegation permission and within their own delegable scope; no self-expansion or protected ownership grant.                                                                                                                     | Explicitly confirmed |
| REC-180 | Identity recovery/rebinding | Use a separate audited recovery/rebinding process with verified new identity and authorized review. Editing a contact email/phone never transfers account access; preserve the canonical Business record and historical actor identities. Exact proof/recovery rules require security design. | Explicitly confirmed |

### 5.31 Launch Experience and Service Target Outcomes

REC-181 through REC-186 are explicitly confirmed. Service timings are accepted validation targets, not measured results, contractual guarantees, or claims that free hosting can satisfy them. Runtime feasibility remains a production blocker. Backup targets must be checked against actual configured schedules and restore tests.

| ID      | Topic                  | Recommended answer                                                                                                                                                                                                                                                    | Status               |
| ------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-181 | Launch languages       | Start with English and Hindi, user-selectable with Business fallback; keep all UI/configured-content translation contracts extensible.                                                                                                                                | Explicitly confirmed |
| REC-182 | Interaction simplicity | Aim for common operational actions within three deliberate navigation/action taps from the relevant workspace, excluding required data entry, evidence capture and consequential confirmation. Validate representative tasks in pilot testing.                        | Explicitly confirmed |
| REC-183 | API responsiveness     | Initial p95 targets: simple reads within 500 ms and simple committed commands within 1 second under a documented representative load. Measure server-side warm requests; report cold starts, network/UI latency and heavy/provider work separately.                   | Explicitly confirmed |
| REC-184 | Notification dispatch  | Target dispatch of eligible due push/email intents to providers within 60 seconds in normal operation; track backlog and alert on delays. Provider/device delivery is separate. Validate wake-up/worker feasibility before promising timeliness.                      | Explicitly confirmed |
| REC-185 | Database recovery      | Initial objectives: at most 24 hours of database data loss (RPO) and recovery within 4 hours (RTO), subject to successful backup/restore tests. Preserve configurable policies, flag schedules that cannot meet targets, and define media-binary recovery separately. | Explicitly confirmed |
| REC-186 | Offline presentation   | Show only previously loaded, permission-filtered nonsensitive summaries as clearly stale/read-only; prohibit offline commands, queued transactions and fresh sensitive-evidence access. Revalidate on reconnect and clear context on logout/switch.                   | Explicitly confirmed |

### 5.32 Capability and Data-Lifecycle Review Outcomes

REC-187 through REC-192 are explicitly confirmed. Approval specifies behavior without authorizing an actual deletion, account transfer, migration or biometric implementation.

| ID      | Topic                        | Recommended answer                                                                                                                                                                                                                                                                                                                                                                            | Status               |
| ------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| REC-187 | Attendance combinations      | Configure required ALL-method groups and permitted ANY-method alternatives separately for clock-in/out using supported non-biometric methods. Requirements outside an alternative group remain mandatory; the server enforces the published policy.                                                                                                                                           | Explicitly confirmed |
| REC-188 | Attendance policy resolution | Resolve person override, then explicitly prioritized applicable role policy, then Business default. Reject ambiguous equal-priority policies rather than silently merging or choosing by role name. Snapshot the resolved published policy for the session.                                                                                                                                   | Explicitly confirmed |
| REC-189 | Extended template contents   | Include module/field definitions, workflows, role/policy definitions, empty team definitions, customer screens/QR-purpose configuration, reports and branding. Exclude people, memberships, operational records, credentials and live access grants. Provision new Business-scoped QR resources when applying, never copy another Business's QR identifiers.                                  | Explicitly confirmed |
| REC-190 | Archive restore conflicts    | Preview uniqueness/dependency conflicts and require authorized resolution before restoration. Never overwrite another active record or silently merge histories; historical references remain intact.                                                                                                                                                                                         | Explicitly confirmed |
| REC-191 | Recovery authority           | Existing authorized owners review Business-profile rebinding after new-identity verification. When no owner is available, use a separately privileged, evidence-reviewed internal recovery process with independent approval for ownership restoration. Ordinary representative configuration grants do not provide recovery authority. Global Google identity verification remains separate. | Explicitly confirmed |
| REC-192 | Retention controls           | Let authorized Business users configure retention by eligible data category within platform safeguards. Ordinary retention jobs do not purge posted finance/audit/evidence or disrupt ongoing work; sensitive-data erasure uses a separate reviewed process. Exact periods and applicable obligations remain a separate policy review, not assumed legal compliance.                          | Explicitly confirmed |

### 5.33 Provider and Integration Review Outcomes

Provider recommendations are planning choices only: no account creation, paid commitment, merchant onboarding, DNS change, provisioning or deployment is authorized. Replaceable adapters preserve the selected architecture. Eligibility, quotas and integration support require validation before rollout.

**Reply interpretation:** The product owner specified Gmail SMTP under question 5 and accepted the rest. Gmail SMTP is an email transport/provider choice, so it replaces the incompatible Resend recommendation as well as the proposed fixed sender-domain model. It does not configure a mailbox, credentials, authentication method, or arbitrary custom sender addresses.

| ID      | Topic                      | Recommended answer                                                                                                                                                                                                                                                      | Status                                              |
| ------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| REC-193 | Mobile push                | Use Firebase Cloud Messaging for Flutter Android/iOS push, with Apple APNs setup required on iOS; customer browser push is not implied.                                                                                                                                 | Explicitly confirmed                                |
| REC-194 | Transactional email        | Original proposal: Resend behind a replaceable adapter.                                                                                                                                                                                                                 | Superseded by explicit Gmail SMTP choice in REC-197 |
| REC-195 | Initial online gateway     | Use Razorpay as the initial India/INR gateway, subject to merchant eligibility, supported integration and commercial review; retain manual payments and a replaceable provider adapter.                                                                                 | Explicitly confirmed                                |
| REC-196 | Merchant ownership         | Each Business connects its own approved merchant account and receives its customer settlements; the platform does not pool/hold customer funds. Exact supported connection/onboarding model requires provider validation; platform subscription billing stays separate. | Explicitly confirmed                                |
| REC-197 | Email transport and sender | Use Gmail SMTP instead of the proposed Resend/fixed-platform-subdomain model. Use only authorized sender identities; exact mailbox ownership and authentication remain design/configuration choices.                                                                    | Explicit user override: Gmail SMTP                  |
| REC-198 | Integration environments   | Isolate test/live credentials, events and records. Use gateway test mode, push test devices and email allowlists/sinks outside production so normal staging tests cannot charge customers or notify real recipients.                                                    | Explicitly confirmed                                |

Provider references checked 2026-12-07: [FCM Flutter setup](https://firebase.google.com/docs/cloud-messaging/flutter/get-started), [Resend verified domains](https://resend.com/docs/dashboard/domains/introduction), [Razorpay gateway](https://razorpay.com/docs/payments/payment-gateway/), [Razorpay partners](https://razorpay.com/docs/partners/). These support provider capabilities; they do not establish this platform's merchant approval or a free/unlimited entitlement.

## 6. Discovery Question Disposition Register

Earlier questions are classified below against the final baseline. Closed architecture decisions remain subject to implementation tests; deferrals and production/policy gates are explicit.

| ID    | Question                                                                                                                                                            | Final discovery disposition                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Q-001 | What should the redesigned platform accomplish, and for whom?                                                                                                       | Closed: universal ERP vision and first-release scope in 13.1.                                                                       |
| Q-002 | Which business types and operational use cases should be supported first?                                                                                           | Closed: universal capabilities, phased first release; no industry-exclusive journey. See 13.1/13.9.                                 |
| Q-003 | Should workflow tailoring operate by industry, by individual business, or both?                                                                                     | Closed: one configurable shared engine, blank modules and optional independent templates. See 13.4.                                 |
| Q-004 | Which shared enterprise capabilities and module contracts are required, and how can businesses compose them?                                                        | Closed for first release: builder/domain boundaries in 13.4/13.6; specialist expansion is phased.                                   |
| Q-005 | What measurable usability, onboarding, and technical targets define a lightweight experience?                                                                       | Targets selected in 13.9; measured usability/load/recovery evidence remains DEP-07.                                                 |
| Q-006 | Which shared entities and workflows connect modules, and which module owns each business rule?                                                                      | Closed: canonical logical ownership and module contracts in 13.2/13.3/13.6.                                                         |
| Q-007 | Do attendance method combinations mean all methods are mandatory, alternatives are allowed, or both are configurable?                                               | Closed: configurable required ALL groups and ANY alternatives per punch. See 13.6.                                                  |
| Q-008 | Does fingerprint attendance mean dedicated biometric hardware, phone biometric authentication, or both?                                                             | Explicitly deferred: biometrics, DEP-08.                                                                                            |
| Q-009 | May business administrators modify representative-configured modules and workflows, or must they request changes through a representative?                          | Closed: owner independence and explicit staff builder delegation, subject to authorization/publication rules.                       |
| Q-010 | How are representative access, configuration review, and activation authorized and audited?                                                                         | Closed product model: scoped representative grants and explicit publication. Enforce/test through 13.5 and DEP-07.                  |
| Q-011 | How are people associated with a business, and how are their roles and permissions configured?                                                                      | Closed: independent capacities, flat teams and direct/team RBAC with ABAC. See 13.3/13.5.                                           |
| Q-012 | How will existing organization/branch data migrate into independent Business tenants?                                                                               | Explicitly deferred: migration/cutover, DEP-08; one Business per legacy organization remains direction.                             |
| Q-013 | Who may author ABAC policies, which attributes are supported, and how do RBAC grants and ABAC conditions combine?                                                   | Closed: typed policy controls, default deny, non-owner denial precedence and protected OWNER ALL. See 13.5.                         |
| Q-014 | How are module customizations validated, versioned, activated, and applied to existing records and in-progress workflows?                                           | Closed: versioned definitions, synthetic preview, atomic affected-work gate and explicit restoration publication. See 13.4.         |
| Q-015 | How are cross-module automations authorized, executed, retried, and recovered when only some actions succeed?                                                       | Closed: durable steps, original authority, bounded retry/resume and reconciliation. See 13.5/13.7.                                  |
| Q-016 | How are customer-facing screens and actions configured for purpose-specific QR flows and the unified browser entry point?                                           | Closed: typed customer surfaces/actions and protected domain commands. See 13.4/13.8.                                               |
| Q-017 | What are the customer session, QR lifecycle, and access rules, including any content visible before Google login?                                                   | Closed product model: permanent QR, valid-session reuse and protected personal actions. See 13.2/13.8; implementation tests DEP-07. |
| Q-018 | How are role-specific workspaces configured and resolved for people with multiple roles or changing access attributes?                                              | Closed: combined permission-aware workspace with configured navigation and isolated Business context. See 13.8.                     |
| Q-019 | How are custom modules and record types defined, related, authorized, validated, published, and integrated with shared modules?                                     | Closed first-release contract: typed blank modules, links, validation and commands. See 13.3/13.4.                                  |
| Q-020 | Which structured no-code controls, conditions, calculations, and actions are supported by the configuration builders?                                               | Closed initial palette/operators/actions; no user code. See 13.4.                                                                   |
| Q-021 | When configuration is published, do in-progress workflows retain their starting version or move through an explicit migration?                                      | Closed: active work retains original version/authority; affected publication waits. See 13.4/13.5.                                  |
| Q-022 | Is the no-ongoing-work publication gate business-wide or limited to affected modules/workflows, and which states count as ongoing?                                  | Closed: transitive affected scope and explicit ongoing categories, including activated subscriptions. See 13.4/13.6.                |
| Q-023 | Which channel will representatives use for no-code configuration, and how will builder controls work within the operator mobile app?                                | Closed: Flutter owner/staff operations plus authorized representative desktop configuration. See 13.2.                              |
| Q-024 | How does the representative QR/link handoff securely establish desktop identity, Business context, and configuration access?                                        | Closed security boundary: URL carries context, not credentials/access; identity and grant validated. See 13.2/13.8.                 |
| Q-025 | How are pre-created customer records securely associated with verified Google identities across email-link and QR continuation?                                     | Closed: unique verified match automatic, ambiguity reviewed without silent merging. See 10.11/13.6; proof-policy hold DEP-04.       |
| Q-026 | What are the shared finance capability contracts and how are they safely composed through business configuration?                                                   | Closed shared finance contracts, no mandatory accounting UI. See 13.6; statutory promises not assumed.                              |
| Q-027 | What configuration may templates contain, how are versions managed, and are applied business configurations independent copies or linked to later template updates? | Closed: configuration-only independent copies, empty teams and target-scoped QR provisioning. See 13.4.                             |
| Q-028 | What are the platform's pricing meters, billing periods, entitlements, and expiry/limit behaviors?                                                                  | Commercial direction selected; numeric pricing/terms and precise billing activation remain DEP-06.                                  |
| Q-029 | What common import/export contracts support standard and custom modules while preserving authorization and domain invariants?                                       | Closed architecture contract: authorized typed imports/exports, preview and idempotent domain commands. See 13.4/13.5.              |
| Q-030 | What are the execution semantics for scheduled triggers and parallel/conditional approvals?                                                                         | Closed: durable schedule/wait/approval rules and persisted execution. See 13.7; actual runtime feasibility DEP-01.                  |
| Q-031 | Which reporting operations and prebuilt integrations are available initially, and how are their limits and permissions enforced?                                    | Selected initial adapters and essential reports in 13.1/13.7; provider validation DEP-02; advanced reporting phased.                |
| Q-032 | How can ongoing work retain completion access after revocation while automation is evaluated against the initiating user's current permissions?                     | Closed: retained run-bound authority versus live domain facts, bounded descendants and current new-work checks. See 13.5.           |
| Q-033 | How are teams structured, how are people assigned, and how do team membership and team-scoped roles affect access?                                                  | Closed: flat teams, explicit responsibility and claim/any/all/threshold rules. See 13.3/13.6.                                       |
| Q-034 | How are company contacts and their authority linked to business-scoped customer and supplier records?                                                               | Closed: authorized verified company grants, acting-party selection and bounded delegation. See 10.11/13.8.                          |
| Q-035 | What integrity, permission, dependency, and evaluation contracts govern cross-module links and calculated fields?                                                   | Closed: typed same-Business links, stable fields, explicit calculation errors/cycles and preserved history. See 13.3/13.4.          |
| Q-036 | Must primary IDs equal the exact epoch millisecond, or may they encode a collision sequence, and how are they allocated and migrated?                               | Closed ID format/allocation architecture in 13.3; physical allocator recovery/SQL tests remain engineering design and DEP-07.       |

## 7. Revision History

| Date       | Revision                                                                                                                                                                                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-07 | Established document governance, the initial decision register, and areas requiring architectural decisions.                                                                                                                                                                 |
| 2026-12-07 | Recorded the confirmed ERP positioning, target business size, dedicated workflow principle, and related scope questions.                                                                                                                                                     |
| 2026-12-07 | Recorded explicit business examples, comprehensive enterprise capability ambition, the lightweight experience requirement, and an unconfirmed composition proposal.                                                                                                          |
| 2026-12-07 | Confirmed shared-module composition, cross-module connectivity, and configurable attendance methods; identified the biometric scope expansion and unresolved policy semantics.                                                                                               |
| 2026-12-07 | Deferred biometric mechanism discussion at the product owner's request.                                                                                                                                                                                                      |
| 2026-12-07 | Confirmed representative-led business workflow configuration; left customer editing rights and representative access controls open.                                                                                                                                          |
| 2026-12-07 | Confirmed business owners' ongoing self-service workflow editing rights.                                                                                                                                                                                                     |
| 2026-12-07 | Confirmed the single Business tenant model, multiple businesses per account, and context switching; documented the superseded hierarchy and migration questions.                                                                                                             |
| 2026-12-07 | Confirmed custom roles and extensive RBAC/ABAC authorization; documented unresolved policy semantics and authoring rights.                                                                                                                                                   |
| 2026-12-07 | Confirmed policy configuration by both business owners and representatives, including advanced rules.                                                                                                                                                                        |
| 2026-12-07 | Confirmed custom fields, forms, statuses, and approval steps within business modules.                                                                                                                                                                                        |
| 2026-12-07 | Confirmed automatic cross-module workflow actions and documented unresolved execution semantics.                                                                                                                                                                             |
| 2026-12-07 | Confirmed the owner/staff app, Google-authenticated customer browser flows, and purpose-specific plus unified QR entry modes.                                                                                                                                                |
| 2026-12-07 | Confirmed owner and representative customization of customer-facing screens and actions.                                                                                                                                                                                     |
| 2026-12-07 | Clarified that universal shared modules underpin the architecture; industry examples do not define required journeys or restrict module availability.                                                                                                                        |
| 2026-12-07 | Confirmed role-specific workspaces within each Business, subject to effective RBAC/ABAC authorization.                                                                                                                                                                       |
| 2026-12-07 | Confirmed one combined workspace for people holding multiple roles within the active Business.                                                                                                                                                                               |
| 2026-12-07 | Confirmed creation of custom business modules and record types by owners and representatives, alongside customization of provided modules.                                                                                                                                   |
| 2026-12-07 | Confirmed strictly no-code configuration throughout the product, excluding user scripting and code editors.                                                                                                                                                                  |
| 2026-12-07 | Confirmed draft, preview/test, and publish lifecycle for configuration changes before live activation.                                                                                                                                                                       |
| 2026-12-07 | Confirmed publication is blocked during ongoing work; documented unresolved blocking scope, record-state definitions, and activation concurrency.                                                                                                                            |
| 2026-12-07 | Limited publication blockers to ongoing work in affected modules or workflows; unrelated business activity remains permitted.                                                                                                                                                |
| 2026-12-07 | Confirmed all affected ongoing activity, including active subscriptions, blocks publication; documented the resulting activation constraint.                                                                                                                                 |
| 2026-12-07 | Confirmed mobile-only owner/staff operations and a mobile-viewport customer-only web experience.                                                                                                                                                                             |
| 2026-12-07 | Added the representative mobile-to-PC QR/link configuration channel as an explicit exception to customer-only web.                                                                                                                                                           |
| 2026-12-07 | Confirmed internet-required operations and updated discovery governance to use batches of three to four questions.                                                                                                                                                           |
| 2026-12-07 | Confirmed Google-only login, business creation by both owners and representatives, assisted customer email/QR continuation, and selected scoped temporary representative access under delegated authority.                                                                   |
| 2026-12-07 | Confirmed overlapping staff/customer/supplier relationships, business-configured finance and payment capabilities, and push/email notification channels.                                                                                                                     |
| 2026-12-07 | Confirmed multiple full-access owners, internal-only representatives, business-specific profiles, and reusable adaptable setup templates.                                                                                                                                    |
| 2026-12-07 | Confirmed independent template instances, Flutter on Android/iOS, broad Excel/CSV portability, and combination platform pricing.                                                                                                                                             |
| 2026-12-07 | Confirmed India-first launch, monthly/annual billing, read-only platform subscription expiry, and migration of existing businesses and records.                                                                                                                              |
| 2026-12-07 | Confirmed one Business per existing organization, INR-only money, multilingual localization, and ongoing-work continuation with new-work restrictions after platform subscription expiry.                                                                                    |
| 2026-12-07 | Confirmed ABAC denial precedence with OWNER exception, field-level access, at most five automation retries, and both invitation/request staff onboarding.                                                                                                                    |
| 2026-12-07 | Confirmed event/scheduled/manual triggers, sequential/parallel/conditional approvals, custom dashboards/reports, and prebuilt external integrations.                                                                                                                         |
| 2026-12-07 | Confirmed default-deny access, immediate permission updates, and validated restoration of earlier configuration through new publication under the same affected-work gate.                                                                                                   |
| 2026-12-07 | Protected ongoing work from access revocation, selected user-current-permission automation, and confirmed failed-step resumption; identified the unresolved authorization interaction.                                                                                       |
| 2026-12-07 | Resolved ongoing workflow authorization through original permissions, confirmed configured scheduled users, and granted fresh five-retry allowances on manual resumption.                                                                                                    |
| 2026-12-07 | Confirmed teams, individual/company counterparties, cross-module multi-record links, and comprehensive no-code calculated fields.                                                                                                                                            |
| 2026-12-07 | Confirmed flat multi-membership teams and all assignment types; selected direct plus inherited ordinary roles with protected direct OWNER assignment.                                                                                                                        |
| 2026-12-07 | Confirmed multi-contact company relationships, automatic customer onboarding, permanent system-provisioned QR codes, and persistent customer login.                                                                                                                          |
| 2026-12-07 | Confirmed universal record history, restorable archives, business branding, and five-to-six-question discovery batches with delegated recommended defaults for omitted answers.                                                                                              |
| 2026-12-07 | Recorded explicit Google-identity ownership clarification and unified-QR fallback for archived resources; adopted four omitted recommendations under standing delegation.                                                                                                    |
| 2026-12-07 | Applied system-wide completion-first, including account disablement and scheduled-run access changes; adopted three consistent omitted recommendations and flagged manual cancellation for clarification.                                                                    |
| 2026-12-07 | Explicitly confirmed terminal cancellation, failed-run blocking, scheduled-run boundaries, human reassignment, manual publication after revalidation, and submission/activation as the start of ongoing work.                                                                |
| 2026-12-07 | Selected native NestJS and raw PostgreSQL without ORM, accepted React/configuration rendering/custom-record storage, and retained durable background processing as a proposal awaiting clarification.                                                                        |
| 2026-12-07 | Confirmed PostgreSQL-backed durable work/outbox and NestJS workers after elaboration; added six pending implementation recommendations with primary technical references.                                                                                                    |
| 2026-12-07 | Confirmed API/worker process structure, pg, conditional native Node HTTP adapter direction, SQL migration controls, RLS, and REST/OpenAPI contracts; added a runtime responsibility diagram and updated architecture status.                                                 |
| 2026-12-07 | Confirmed shared-module definitions, canonical data references, standard generated capabilities, dependency-safe disablement, universal server validation, and raw-SQL query services.                                                                                       |
| 2026-12-07 | Confirmed record/field identity integrity, archived field history, linked-record safeguards, scoped uniqueness, and finalized calculation snapshots; recorded epoch-millisecond primary-ID requirement and its unresolved concurrency semantics.                             |
| 2026-12-07 | Selected expanding alphabetic timestamp-ID suffixes and accepted global server allocation/string transport/legacy mappings; flagged BIGINT storage incompatibility and proposed explicit encoding rules.                                                                     |
| 2026-12-07 | Confirmed TEXT primary IDs, uppercase A-to-Z/AA suffixes without separators, first suffix A, and globally coordinated persisted per-millisecond counters with clock-revisit handling.                                                                                        |
| 2026-12-07 | Confirmed approval thresholds/deadlines, integration execution authority, no-code editors, and notification templates; replaced mobile-only customer layouts with responsive phone/tablet/PC delivery.                                                                       |
| 2026-12-07 | Clarified that templates are optional reusable configurations and modules may be built from blank definitions through the same no-code engine; accepted six capability groups as examples rather than a closed catalog.                                                      |
| 2026-12-07 | Confirmed capability-based module pricing, OWNER/entitlement separation, usage allowances/limits preserving ongoing work, paid-change approval, and migration billing grace.                                                                                                 |
| 2026-12-07 | Selected replaceable Cloudinary/WebP, Vercel hosting, and daily database backups; confirmed live updates, monitoring, and staged releases; researched worker/provider constraints and recorded unresolved document/backup details.                                           |
| 2026-12-07 | Confirmed free-Vercel constraint, Neon, local-preview/post-Save parallel uploads, and emailed daily backups; adopted omitted non-image/restore-test recommendations and documented current free-hosting feasibility conflicts.                                               |
| 2026-12-07 | Clarified Vercel preference and researched alternatives; confirmed external free-allowance execution, pending/failed upload recovery, and configurable backups replacing fixed packaging/retention proposals.                                                                |
| 2026-12-07 | Reaffirmed Vercel as the exclusive application host and rejected Netlify/Render; confirmed scoped global/Business backups, configuration authority, mandatory sensitive-backup encryption, and audited on-demand execution.                                                  |
| 2026-12-07 | Confirmed combined home, unified inbox/search, delegated staff builder rights, per-user language with Business fallback, and context-safe Business switching.                                                                                                                |
| 2026-12-07 | Confirmed configured navigation, personal preferences, shared saved views, authorized bulk actions, background progress/results, and private online drafts.                                                                                                                  |
| 2026-12-07 | Confirmed customer-oriented QR surfaces for dual-role users, verified pre-created-record association, minimal required details, protected self-editing, consequential confirmations, and authorized own/company history.                                                     |
| 2026-12-07 | Confirmed reusable workflow blocks, safe parallel steps, per-step retry budgets, durable waits, external-outcome reconciliation, and bounded record iteration.                                                                                                               |
| 2026-12-07 | Confirmed Business timezone/calendar scheduling, missed-work policies, scoped trigger idempotency, progressive retry timing, and transient-only automatic retry eligibility.                                                                                                 |
| 2026-12-07 | Confirmed owner/representative setup, 24-hour configurable representative grants, permanent authorized PC entry, staff invite/request distinction, and owner access visibility; explicitly reaffirmed session reuse for QR entry.                                            |
| 2026-12-07 | Confirmed independent relationship lifecycles, Business-wide new-access blocks, canonical identity reuse, invitation validity rules, protected ownership transfer, and owner security notifications.                                                                         |
| 2026-12-07 | Provisionally accepted REC-145 through REC-150 for planning; deferred final migration decisions and execution until the owner's explicit request. Added structured authorization questions.                                                                                  |
| 2026-12-07 | Confirmed REC-151 through REC-156 structured authorization rules and added shared finance discovery proposals.                                                                                                                                                               |
| 2026-12-07 | Added a discovery-completion assessment distinguishing remaining product decisions, detailed engineering design, and explicitly deferred migration planning.                                                                                                                 |
| 2026-12-07 | Began consolidation: drafted component/data/execution boundaries and acceptance checks, corrected stale question statuses, and proposed first-release scope without approving pending finance recommendations.                                                               |
| 2026-12-07 | Confirmed phased first-release scope REC-163 through REC-168 and synchronized the consolidated baseline; proposed focused completion-authority and publication edge-case decisions.                                                                                          |
| 2026-12-07 | Confirmed REC-169 through REC-174: original authority/live facts, bounded child continuation, directory and subscription blockers, transitive impact and safe blocker visibility. Returned discovery focus to pending finance review.                                        |
| 2026-12-07 | Confirmed shared finance REC-157 through REC-162 and consolidated receivable/payable, allocation, credit, reconciliation and receipt rules; proposed identity-conflict and company-contact review.                                                                           |
| 2026-12-07 | Confirmed REC-175 through REC-180 identity-conflict and company-representation rules; proposed launch language, experience and measurable service targets for review.                                                                                                        |
| 2026-12-07 | Confirmed REC-181 through REC-186 launch languages, simplicity, latency/dispatch/recovery targets and stale offline presentation. Added a bounded readiness checklist separating settled product rules, engineering deliverables, remaining choices and production blockers. |
| 2026-12-07 | Prepared focused REC-187 through REC-192 review for remaining attendance, template, archive-restore, recovery-authority and retention choices; no proposals adopted by drafting.                                                                                             |
| 2026-12-07 | Confirmed REC-187 through REC-192 attendance, template, restore/recovery and retention rules; resolved B-01.1 and drafted provider/integration choices with official references.                                                                                             |
| 2026-12-07 | Selected Gmail SMTP explicitly, superseding Resend and the fixed sender-domain proposal; confirmed FCM, Razorpay, Business-owned settlement and integration test/live isolation.                                                                                             |
| 2026-12-07 | Added the complete 48-question closure questionnaire in eight groups of six with editable answers, explicit recommendation delegation, coverage mapping and preserved production/policy holds.                                                                               |
| 2026-12-07 | Reviewed all 48 file answers, preserved QF-046 verbatim, consolidated section 13, reconciled the 36 discovery questions and closed discovery with explicit production/policy gates.                                                                                          |
| 2026-12-07 | Applied the 30 OORG follow-up recommendations under the standing file-answer delegation after the owner completed review. Integrated the contracts, deferrals and pilot checks into section 13. |
| 2026-12-08 | Compared the revised OORG PDF against sections 13–14 and added 12 focused questions in section 15 for owner review. |
| 2026-12-08 | Applied QF-079 through QF-090 under the DAILIO file-answer convention. Updated the target contracts, acceptance matrix, and Phase 1 handoff. |

## 8. Pending Discovery Recommendations

### Batch B-01

Recommendations below are proposed, not yet selected. Apply the standing omitted-answer protocol when the product owner responds.

| Item   | Question                                                 | Recommended answer                                                                                                                                                                                                            | Status                                                                |
| ------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| B-01.1 | What may reusable setup templates contain?               | Modules, fields, workflows, roles, empty team definitions, customer screens/QR flow definitions, reports, and branding; exclude people, memberships, operational records, credentials, live grants and source QR identifiers. | Resolved by explicit approval of REC-189                              |
| B-01.2 | Which parallel approval completion rules are supported?  | Configurable all-approver, any-approver, and minimum-count completion.                                                                                                                                                        | Resolved by explicit acceptance of REC-055                            |
| B-01.3 | Can approval deadlines trigger reminders and escalation? | Yes, configurable per workflow.                                                                                                                                                                                               | Resolved by explicit acceptance of REC-056; no automatic cancellation |
| B-01.4 | Whose permissions authorize integration-triggered runs?  | An explicitly configured business user, resolved at run start, with original permissions retained for that run.                                                                                                               | Resolved by explicit acceptance of REC-057                            |
| B-01.5 | How should no-code configuration be presented?           | Guided forms for simple setup and a visual workflow builder for connected steps; both remain code-free.                                                                                                                       | Resolved by explicit acceptance of REC-058                            |
| B-01.6 | Can businesses customize notification templates?         | Yes, push/email templates with validated placeholders and localization support.                                                                                                                                               | Resolved by explicit acceptance of REC-059                            |

## 9. Discovery Completion Assessment

**Historical assessment:** This checklist described work outstanding before the closure questionnaire. The completed baseline and current dependencies are now in section 13.

**Assessment date:** 2026-12-07. This section reports remaining work; it does not approve pending proposals, authorize implementation, or change the migration deferral.

### 9.1 Remaining Product and Architecture Decisions

| Workstream                  | Required outcome                                                                                                                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First-release boundary      | Define the first usable shared-engine release, initial supported capabilities/templates, exclusions, and delivery sequence without imposing industry-exclusive modules.                                                                            |
| Shared capability contracts | Define canonical records, owning modules, supported commands/events, key lifecycle transitions, and cross-module dependencies; settle pending finance proposals.                                                                                   |
| Configuration engine        | Bound the supported field, calculation, relationship, action, report, and integration catalogs; define validation and dependency impact behavior.                                                                                                  |
| Critical lifecycle cases    | Specify ongoing-state mappings, original-permission completion boundaries, expiry/new-child-work rules, identity conflicts, team responsibility, and publication blocking behavior.                                                                |
| Experience contracts        | Specify representative setup, owner/staff mobile operations, and QR customer flows using representative screens and acceptance scenarios; establish measurable simplicity goals.                                                                   |
| Operational feasibility     | Resolve or explicitly block the commercial/free-Vercel hosting conflict and demonstrate durable task feasibility; define capacity, latency, recovery, and observability targets. Do not assume provider limits or eligibility are satisfied.       |
| Security and data lifecycle | Define session/access lifecycle, sensitive-media access, retention/archive/restore behavior, backup scope/recovery targets, and integration credential handling.                                                                                   |
| Document consolidation      | Reconcile stale open-question statuses and superseded passages with later confirmed decisions; distinguish approved requirements, proposals, engineering tasks, and deferrals; add acceptance criteria and dependency-based implementation phases. |

### 9.2 Completion Boundary

Discovery can be reviewed for completion when the first-release scope is explicit, architecture-significant decisions and critical edge cases have actionable outcomes, feasibility blockers have an accepted disposition, and acceptance criteria and delivery dependencies are recorded. Full SQL schemas, every endpoint/DTO, and all screen specifications may be produced during detailed engineering design; they need not be resolved through repeated product questions.

Migration execution and final cutover decisions remain deferred until the product owner explicitly requests migration. Deferred biometric work remains outside the present completion scope. Neither deferral may be represented as an approved implementation plan.

`ARCHITECTURE.md` remains a living document after discovery. Its next reviewable milestone is an implementation-ready architecture baseline, with outstanding detailed-design tasks and blockers clearly assigned to later phases. No numeric completeness estimate or fixed remaining question count has been established.

## 10. Consolidated Architecture Draft

**Consolidation status:** This supporting draft has been consolidated into section 13. Proposed details selected through the effective section 12 answers are baseline decisions; genuine unverified dependencies remain explicitly gated.

### 10.1 Status and Scope

This section consolidates confirmed direction and proposes the remaining engineering structure. Statements labelled **Confirmed** derive from prior decisions. Tables labelled **Proposed** describe a reviewable engineering design, not newly approved feature scope. The historical sections remain available for rationale; they do not independently override later decisions.

**Confirmed product:** A configurable ERP for small and mid-sized businesses, built on universal shared capabilities and modules created from blank or templates. Dedicated experiences derive from Business configuration, permissions, and workflow state. No user-authored code is permitted. Business is the sole tenant boundary; teams are flat organizational groupings, not tenants or branches.

**Confirmed channels:** Flutter Android/iOS for owners and staff; responsive React/TypeScript customer web entered through permanent QR/links; representative desktop configuration entered through an authorized QR/link. Google-only identity and reusable valid sessions apply. Internet is required. This does not introduce an owner/staff web operations dashboard.

**Confirmed first-release scope:** Ship a usable foundation in phases: people/teams, configurable records/forms/tasks/approvals, customer QR portal, attendance, subscriptions and payment recording/confirmation. Include blank-module creation with a documented initial field/relationship/calculation/action palette. Start with Google, Cloudinary, push/email and one online-payment provider alongside manual recording; delivery/payment provider selection remains open. Include authorized lists/search, saved filters, key summaries and applicable CSV/Excel import/export. Advanced report composition and specialist capabilities follow later. Validate multiple business configurations through a controlled pilot before wider release. See REC-163 through REC-168.

**Current review status:** Finance, completion, identity/company authority, launch/service targets, capability/data-lifecycle rules and initial providers are confirmed in sections 10.9 through 10.14. Gmail SMTP explicitly replaces the Resend proposal. Section 12 provides the complete remaining closure questionnaire with effective delegated recommendations and editable owner overrides. Section 11 tracks readiness dependencies. Biometrics and migration execution remain deferred. Production evidence and unresolved policy decisions are not implied by default selection.

### 10.2 Component Responsibilities

**Confirmed baseline:** Modular NestJS monolith, raw parameterized PostgreSQL through `pg`, no ORM/query builder, durable PostgreSQL tasks/outbox, typed versioned REST/OpenAPI, Cloudinary behind replaceable media interfaces, Neon database, and Vercel-only application hosting subject to the unresolved feasibility constraint.

**Proposed logical module decomposition:** These are responsibilities inside the monolith, not separately deployed microservices.

| Component                  | Owns                                                                                                   | Boundary                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Identity and Sessions      | Verified global User identity, session restoration, explicit logout/account switching                  | Authentication never supplies Business authorization by itself.                                     |
| Business and Relationships | Business lifecycle, Business profiles, capacities, company contacts, teams, protected ownership        | No live Organization/Branch target hierarchy; one identity may access many businesses.              |
| Authorization              | Effective RBAC/ABAC, record/field scopes, representative grants, execution-authority checks            | All command/query paths enforce scope; OWNER ALL remains Business-scoped.                           |
| Configuration Registry     | Module/type/field definitions, action catalogs, views, templates, dependencies, immutable publications | No arbitrary executable configuration or direct database access.                                    |
| Record Runtime             | Typed custom records, authorized queries, links, uniqueness, drafts and version conflicts              | Generic editing cannot bypass protected domain commands.                                            |
| Workflow Runtime           | Runs, steps, approval tasks, waits, schedules, retry/checkpoint state                                  | New starts use current authority; active work uses approved original-authority completion rules.    |
| Domain Capabilities        | Attendance, subscriptions, financial postings, and other enabled protected operations                  | Own invariants and transitions; custom workflows invoke their explicit contracts.                   |
| Experience Projections     | Permission-filtered navigation, forms, work inbox, portal and report read models                       | A projection or hidden button is never an authorization boundary.                                   |
| Media                      | Asset metadata, upload/attach status, access enforcement and provider adaptation                       | Files remain local before explicit Save; private evidence is not public media.                      |
| Delivery and Integrations  | Push/email, verified provider events, outbound provider calls, connection secrets                      | Committed side effects use durable dispatch; unknown consequential outcomes require reconciliation. |
| Audit and Operations       | Immutable audit, job visibility, backup orchestration, monitoring, import/export progress              | Privileged operational access is explicit and distinct from Business OWNER.                         |

Dependencies flow through exported domain contracts. Configuration declares supported operations; the runtime invokes domain services rather than mutating another module's storage. A domain transaction writes its state, audit, and durable outbox intent together where required. Reports may use scoped read projections but never become mutation shortcuts. Detailed NestJS file layout and dependency checks belong to engineering design.

### 10.3 Conceptual Data Ownership

**Proposed conceptual model; names are illustrative, not a SQL schema.**

| Scope                  | Records                                                                                                           | Key relationships                                                                                                       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Global identity        | User, Google identity binding, session                                                                            | Business profiles reference a global identity when claimed; unclaimed records need not invent users.                    |
| Business directory     | Business, person profile, company, contact representation, staff/customer/supplier relationships, team membership | Capacities coexist independently. Contact information changes do not transfer verified identity.                        |
| Business access        | Role, direct/team assignment, structured policy, representative grant, ownership invitation                       | Protected direct ownership; ordinary assignments require explicit scope and lifecycle.                                  |
| Business configuration | Module/type/field definitions, view definitions, workflow definitions, configuration publications                 | Stable field IDs; immutable published versions; template application copies configuration without live records/secrets. |
| Business operations    | Custom/domain records, links, assignments, domain evidence and historical snapshots                               | Business-owned references must remain within the same Business. Financial/audit history is immutable.                   |
| Business execution     | Workflow run, step, approval, wait, schedule occurrence, idempotency record, outbox/task                          | Persist execution version, authority reference, checkpoints, attempt counters, and scoped deduplication.                |
| Business support       | Asset metadata, notification intent/result, import/export job, audit event                                        | Retain source Business context even if the user switches Business.                                                      |
| Platform operations    | Entitlements, templates, backup policy, internal access grants                                                    | Separate platform privileges from Business ownership; scope exports/backups explicitly.                                 |

**Confirmed storage invariants:** Server-generated primary IDs are epoch milliseconds plus expanding uppercase alphabetic collision suffixes, represented as TEXT/string and allocated through PostgreSQL coordination. Store actual timestamps separately in UTC, Business-local date-only values as dates, and INR amounts in integer minor units. Validate Business ownership in repositories and PostgreSQL constraints/RLS. No client may supply effective permissions or confirmed financial state.

**Proposed persistence detail:** Use relational columns/tables for identities, ownership, links, execution, and protected domain invariants; use validated metadata/JSONB for configurable values where suitable. Define per-type indexes from measured query needs rather than indexing every arbitrary field. Exact constraints, allocator recovery, partitioning needs, and SQL contracts remain engineering tasks.

### 10.4 Command and Execution Contracts

**Proposed command sequence, implementing confirmed invariants:**

1. Restore/verify identity; derive and validate the requested Business context.
2. Resolve the versioned action, typed input, resource ownership, current eligibility or existing-run authority, and record/field permissions.
3. Begin a transaction with verified transaction-local Business context; enforce idempotency, concurrency/version conditions, and domain invariants.
4. Apply the explicit transition and append required audit/outbox state atomically.
5. Return committed domain state. Report pending work separately from confirmed outcomes.
6. Durable workers claim eligible tasks, perform authorized work, persist checkpoints/results, and retry only eligible failed steps. Never assume exactly-once delivery from an external provider.

Publication performs dependency validation and an atomic affected-work gate against concurrent starts. It never force-publishes over ongoing work. A completed blocker requires revalidation and explicit publication; completion does not auto-publish the saved draft.

**Confirmed authority boundary:** Capture starting operation/resource/field authority and authorization-relevant ABAC attributes for ongoing runs; validate live domain facts. Only bounded child steps declared by the original workflow version qualify as continuation. See section 10.9. Token/snapshot representation, descendant verification, authorized handoff and adversarial tests remain engineering design; this boundary is not yet implemented.

### 10.5 Experience and State Contracts

**Confirmed experience:** One combined workspace per active Business, configured navigation and permission-aware actions, shared profile presentation, private online drafts, authorized search, and consistent minimal UI. Customer flows ask for only missing required data. QR entry reuses a valid session and resolves to a customer experience even for staff; archived targets fall back to the same Business portal.

**Proposed reusable UI contract:** Each data surface renders loading, empty, failed/retry, forbidden, stale/offline, pending, and successful states as applicable. Shared components cover identity rows, lists, forms, status labels, confirmation, progress, and evidence display. Personal layout preferences never alter shared configuration or authority. Preserve localized strings and accessible labels; desktop customer layouts use available space rather than merely stretching a phone layout.

Uploads after explicit Save keep the record visible with uploading/failed/retry state. Evidence-dependent transitions remain pending until required validated assets are ready. Switching Business refreshes authority/configuration and isolates caches; uploads and committed runs retain their original Business.

### 10.6 Architecture Validation Scenarios

**Proposed acceptance matrix:** These are validation configurations and failure cases, not industry-exclusive product packages or promises of first-release specialist capabilities.

| Scenario                      | Required evidence                                                                                                                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Configured gym                | Shared people, attendance, subscription and payment capabilities cooperate without duplicate profiles; immutable subscription/payment history remains intact.                              |
| Configured tiffin service     | The same people/subscription/workflow primitives can express eligible service and confirmation; specialist serving rules require their own declared contracts.                             |
| Configured restaurant         | The same staff/attendance/approval primitives operate independently of any future ordering or stock module. Those modules need additional invariants before implementation.                |
| Blank custom module           | Define related types, a form, status/action and approval, preview safely, publish, create records, and find them under authorized list/history views.                                      |
| Tenant and field isolation    | Real identifiers from Business A cannot read/write/link/export Business B; hidden fields are absent from APIs, reports, notifications and calculations that would reveal protected values. |
| Retry and concurrency         | Duplicate requests/events do not duplicate punches, financial postings or external effects; stale edits and conflicting publication/ownership commands fail safely.                        |
| Permission and expiry changes | New work is restricted immediately; approved ongoing work finishes only within its retained authority; reassignment and cancellation preserve history.                                     |
| Crash and uncertain outcome   | Persisted runs resume after restart; retry counters survive; uncertain provider outcomes await reconciliation without blind payment duplication.                                           |
| QR and media                  | Repeat scans reuse valid sessions; QR never grants authority; required evidence and private derivatives remain protected; failed uploads remain recoverable.                               |

Tests must include forbidden, invalid, cross-Business, duplicate, concurrency, and recovery paths in addition to happy paths. Initial performance/recovery targets are confirmed in section 10.12. Benchmark workload and measured results remain outstanding; approved targets do not establish achieved performance.

### 10.7 Proposed Delivery Dependencies

| Stage                             | Deliverable                                                                                                        | Depends on / exit evidence                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| A: Architecture baseline          | First-release scope, component contracts, authority/publication rules, blockers and acceptance matrix              | Product review of material choices; explicit disposition of critical unresolved items.          |
| B: Secure foundation              | Identity, Business ownership/profiles, scoped raw-SQL access, RLS, ID allocation, audit, durable tasks             | Isolation, concurrency and restart tests; hosting/runtime feasibility before production claims. |
| C: Configuration and records      | Versioned definitions, guided builder, synthetic preview, publication gate, record/query runtime                   | End-to-end blank-module creation; typed validation and dependency checks; no user code.         |
| D: Connected operations           | Durable workflows/approvals, selected domain capabilities, operator app and customer portal                        | Domain-specific invariant tests and complete cross-module scenarios; prior stages available.    |
| E: Production hardening and pilot | Selected integrations, import/export, media recovery, monitoring, backup restore verification and rollout controls | Accepted targets, verified access/failure recovery and pilot results.                           |

UI work may proceed against typed contracts while backend work advances; production readiness still requires all applicable gates. Migration planning/cutover is a separate explicitly authorized workstream, not an automatic final stage of this sequence.

### 10.8 Remaining Decisions and Blockers

| Item                                                      | Classification                         | Next disposition                                                                                                                                                   |
| --------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REC-163 through REC-168                                   | Confirmed release boundary             | Derive initial capability contracts and pilot acceptance checks; specific provider selection and implementation remain pending.                                    |
| REC-169 through REC-174                                   | Confirmed completion/publication rules | Implement contracts and tests from section 10.9; do not reopen the settled product rules.                                                                          |
| REC-157 through REC-162                                   | Confirmed finance rules                | Derive domain commands, immutable posting/allocation constraints and tests from section 10.10.                                                                     |
| Original authority, ABAC attributes and continuation      | Security-significant design            | Produce explicit contracts and adversarial scenarios before implementing continuation.                                                                             |
| Ongoing-state and dependency mappings                     | Architecture-significant design        | Define per selected capability; include active subscriptions, failed/waiting work, and new-start races.                                                            |
| Free Vercel eligibility and durable execution             | Unresolved production feasibility      | Preserve the Vercel-only/free constraint and existing documented conflict; obtain a feasible accepted disposition before claiming commercial production readiness. |
| Capacity, latency, recovery and retention targets         | Targets confirmed; validation pending  | Apply section 10.12; define representative benchmark load, retention policy and verification procedures without inventing achieved capacity.                       |
| Identity duplicates/company representation                | Confirmed product/security rules       | Implement section 10.11 with tested proof, concurrency and recovery contracts; unique verified-email association remains automatic.                                |
| Exact SQL, endpoints, DTOs, indexes and UI specifications | Detailed engineering design            | Derive from approved component/domain contracts rather than repeated broad product questions.                                                                      |
| Migration and biometrics                                  | Explicit deferrals                     | Reopen only under the product owner's instruction.                                                                                                                 |

### 10.9 Confirmed Completion and Publication Boundaries

**Execution authority:** An ongoing run retains the starting actor's permitted operations, record/field scope and authorization-relevant ABAC attributes. These are authority snapshots, not snapshots of operational truth: Business ownership, live balances, stock constraints, actual evidence and other domain invariants remain validated. Retained authority cannot cross Business boundaries or authorize unrelated operations.

**Child operations:** Bounded child steps declared by the original workflow version may complete its existing purpose within the retained scope. Independent new workflows and scope expansion require current eligibility and permission. Implementation must distinguish descendants from new root work; merely attaching a run ID cannot establish continuation.

**Blocker classification:** Active people, companies, teams and roles do not block publication merely by existing; submitted or in-flight operations referencing them may. Activated nonterminal subscriptions, including upcoming and paused subscriptions, remain ongoing until completion or authorized terminal resolution. Unactivated drafts and completed history are not blockers solely by existing. Reference integrity and protected ownership still apply independently.

**Dependency scope and presentation:** Compute affected scope transitively through declared field, calculation, workflow, report and module dependencies. Gate on affected ongoing work, leaving unrelated activity unblocked. Show authorized blocker details, reasons and resolution actions; disclose expected completion only when reliable. No force-publish or automatic cancellation is allowed. Blocker disappearance still requires revalidation and explicit publication.

### 10.10 Confirmed Shared Finance Contracts

Use one Business-scoped finance capability across operational modules for customer receivables and supplier payables, retaining distinct accounts, direction and source references. This does not mandate a single accounting UI, net customer/supplier balances automatically, or constitute statutory accounting coverage. Platform subscription billing remains separate from Business operating finances.

Track fulfillment and payment states independently. Configured workflows may require payment before fulfillment; successful fulfillment alone does not mark payment confirmed. Support partial payments and explicit allocations across eligible documents of the same Business, counterparty and currency. Allocation totals must respect available confirmed funds and document obligations under concurrency and retry.

Advance-payment/account-credit support is explicitly enabled per configuration; until enabled, reject overpayment. Posted credits, payments, charges, adjustments and corrections retain immutable ledger history. Support optional cash/bank/UPI reconciliation and daily closing, with permissioned, reasoned and audited discrepancy adjustments; reconciliation never invents payment evidence or destructively rewrites posted entries.

Issue confirmed-payment receipts only after authoritative confirmation. Manual evidence submissions remain visibly pending until authorized verification; online confirmation follows authenticated provider processing and idempotent posting. A submission acknowledgment must not masquerade as a paid receipt. Specific provider, document/numbering rules, allocation/reversal command schemas and reconciliation interfaces remain detailed design.

### 10.11 Confirmed Identity and Company Authority Boundaries

Unique verified-email association remains automatic. Multiple matching Business profiles or a target already bound to a different identity require authorized reviewed resolution. Preserve original records and financial/audit history; never silently merge global identities or ledgers. Exact conflict-resolution commands and concurrency guarantees remain security design.

An invitation opened under the wrong account explains the mismatch without exposing unnecessary identity data and offers explicit account switching while preserving context. Do not silently rebind the invitation or sign out an otherwise valid session.

Company representation requires an authorized invitation/grant and acceptance by the intended verified Google identity. Email or company-domain matching alone grants no authority. When a user can act personally or for multiple companies, consequential actions require clear party selection and store the represented party. Selection is context, not authorization; validate the relevant grant for each action.

Contacts may invite/manage other contacts only through explicit delegation permission within their own delegable scope. They cannot expand their own scope or grant protected Business ownership through contact management. Account replacement uses a separate verified, reviewed and audited recovery/rebinding process; profile email/phone edits do not transfer access. Preserve the canonical Business record and historical actor identity. Recovery proof requirements, reviewers and session invalidation must be specified before implementing this sensitive flow.

### 10.12 Confirmed Launch Experience and Service Targets

Launch with English and Hindi, user-selectable with Business fallback. Keep configured labels/messages translatable without translating content automatically or changing language-neutral domain states. Aim for common operations within three deliberate navigation/action taps from the relevant workspace, excluding required data entry, evidence capture and consequential confirmation. Select representative tasks and verify the interaction budget during pilot testing.

| Measure                            | Accepted initial target                  | Validation boundary                                                                                                                                             |
| ---------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Simple API reads                   | p95 at or below 500 ms                   | Server-side warm requests under documented representative load; cold starts, network/UI and heavy work reported separately.                                     |
| Simple committed commands          | p95 at or below 1 second                 | Include database commit; asynchronous work remains visibly pending, never counted as completed to meet the target.                                              |
| Eligible due notification dispatch | Within 60 seconds in normal operation    | Measure due/eligibility time to provider dispatch; provider acceptance, retry and final device/inbox delivery are distinct outcomes.                            |
| Database recovery point            | At most 24 hours of lost database writes | Use latest successfully recoverable backup/recovery point, not merely the configured schedule. Alert on missed/failed backups and incompatible policy settings. |
| Database recovery time             | Restore within 4 hours                   | Verify isolated restore and application consistency under a documented incident/recovery procedure; media binaries require a separate recovery design.          |

Targets remain unverified until measured. The Vercel-only/free feasibility conflict is not resolved by accepting these targets. Do not promise dispatch precision, commercial eligibility, capacity or recovery that the selected infrastructure has not demonstrated.

Offline presentation may show only previously loaded, permission-filtered nonsensitive summaries, explicitly stale and read-only. No offline commands, queued transactions or fresh sensitive-evidence access. Revalidate identity, permissions and data on reconnect; clear context on logout or Business switch. Cache classification, bounded retention and session cleanup remain engineering contracts, not permission to persist sensitive private records offline.

### 10.13 Confirmed Attendance, Templates and Data Lifecycle

Attendance policies support required ALL-method groups and permitted ANY alternatives separately for clock-in/out. Requirements outside alternatives remain mandatory. Resolve a person override first, otherwise the explicitly highest-priority applicable role policy, otherwise the Business default. Reject ambiguous equal-priority matches. Snapshot the resolved published policy per attendance session; never accept a client-declared result. Supported non-biometric methods are in scope; biometrics remain deferred.

Templates may contain module/field/workflow definitions, roles/policies, empty team definitions, customer screens/QR-purpose configuration, reports and branding. Exclude people, memberships, operational records, credentials and live grants. Applying a template provisions the target Business's own permanent QR resources rather than copying another Business's QR identifiers.

Archive restoration previews uniqueness and dependency conflicts and requires authorized resolution. It never overwrites another active record or silently merges history. Preserve historical references, ownership and ongoing-work integrity.

Existing authorized owners review Business-profile rebinding after verification of the new Google identity. If no owner is available, separately privileged internal recovery requires evidence review and independent approval for ownership restoration. Representative configuration grants confer no recovery authority; Business recovery does not rewrite global Google identity ownership. Exact proof, reviewer independence, session handling and abuse tests remain detailed security work.

Authorized Business users configure retention for eligible data categories within platform safeguards. Ordinary retention jobs do not purge posted financial/audit/evidence records or interrupt ongoing work. Sensitive erasure follows a separate reviewed process. Exact periods and applicable obligations remain policy review; these safeguards are not a claim of legal compliance.

### 10.14 Confirmed Initial Providers and Integration Boundaries

Use FCM for mobile push with Apple APNs configuration for iOS. Customer browser-push scope remains separate. Use Razorpay as the initial India/INR gateway alongside manual payment recording, subject to merchant eligibility, supported integration and commercial review. Each Business connects its own approved merchant account and receives its customer settlements; the platform does not pool customer funds. Validate the supported provider connection/onboarding model before promising automatic merchant connection. Platform subscription billing remains separate.

**Explicit email selection:** Gmail SMTP is the transactional email transport, replacing proposed Resend. Retain a replaceable server-side delivery adapter and durable outbox dispatch. Selecting Gmail SMTP does not select a personal versus Workspace mailbox, a shared platform versus per-Business mailbox model, custom From domains, paid Google services or an authentication method. Never infer SMTP permission from ordinary Google login or request normal account passwords from business users.

**Proposed engineering connection model:** Use encrypted SMTP transport and a Google-supported authentication mechanism. Evaluate XOAUTH2 and its consent/scope/verification requirements; an app password is an alternative only for an eligible account with 2-Step Verification and applicable account policy. Keep tokens/credentials server-side and private; credentials are never stored in business configuration templates. Exact mechanism and sender account will be chosen before integration. Send only as an authenticated/authorized mailbox or supported verified alias; custom branding does not authorize address spoofing. Quota handling, rejection/revocation, reconnect and dispatch-delay reporting must be tested without promising unlimited Gmail capacity or silently switching provider.

Keep test/live credentials, provider records and incoming events isolated. Use test-mode gateway transactions, designated push devices and email allowlists/sinks outside production. Staging workflows must not charge customers or message unrestricted real recipients by default. No resources or connections are provisioned by these selections.

Google references checked 2026-12-07: [SMTP XOAUTH2](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol), [app password eligibility](https://support.google.com/accounts/answer/185833), [Gmail client authentication](https://support.google.com/mail/answer/7126229), [authorized sender aliases](https://support.google.com/mail/answer/22370). Account-dependent capabilities and changing alias policies require validation at integration time.

## 11. Discovery Closure and Implementation Readiness

### 11.1 Current Assessment

The product/architecture discovery baseline is complete in section 13. The specifications below are consolidated there and remain subject to detailed physical design, implementation and verification. Production feasibility and policy holds remain explicit in DEP-01 through DEP-08; none is represented as a passed test.

### 11.2 Contract Coverage and Detailed-Design Handoff

Section 13 now records the architecture-level contracts listed below. Exact SQL/DTOs, UI specifications and executable tests are downstream detailed-design deliverables. Do not reopen settled rules through broad product questions; discuss concrete unmet requirements under QF-046.

| Deliverable                        | Required review evidence                                                                                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial builder capability matrix  | Exact supported field/operators/calculations/actions/views, validation and compatibility limits; demonstrate blank-module composition without code.                                                      |
| Domain command catalog             | Selected attendance/subscription/finance commands with states, permissions, scope, transactions, idempotency, evidence, events and audit. Identify where legacy Branch assumptions need target redesign. |
| Conceptual-to-logical data model   | Business-scoped references/constraints, JSONB boundaries, canonical identity links and stable primary/field IDs; no live schema migration during discovery.                                              |
| API/configuration contracts        | Versioned command/query and rendering schemas, errors, pagination, version conflicts and typed client boundaries.                                                                                        |
| Durable runtime specification      | Task claiming/leases, crash recovery, persisted retry/wait state, deduplication, authority snapshots, descendant checks and provider reconciliation.                                                     |
| Publication specification          | Transitive dependency graph, per-domain ongoing states, concurrency gate, blocker UI and historical version handling.                                                                                    |
| Channel interaction specifications | Representative setup, owner/staff workspace, customer QR continuation and company-party selection; all required data/permission/pending states.                                                          |
| Operational verification plan      | Representative load fixture and timing methodology, isolation/concurrency tests, notification backlog, backup restore and media recovery checks.                                                         |
| Document consistency pass          | Reconcile remaining historical open notes with later decisions; retain decision provenance and flag unapproved proposals explicitly.                                                                     |

### 11.3 Remaining Choices and Blockers

| Item                                                                         | Disposition                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commercial/free Vercel eligibility and durable execution feasibility         | Unresolved production blocker. Requires an accepted feasible disposition and runtime verification; no silent host/plan substitution.                                                                            |
| Provider implementation, environment/region and credentials                  | Gmail SMTP, FCM and Razorpay selected in 10.14. Sender-mailbox ownership/authentication, supported merchant connection, environment/region and credentials remain pending; no provisioning or costs authorized. |
| Retention, recovery proof, sensitive-media recovery and operational capacity | Draft engineering/security proposals; obtain focused decisions where privacy, financial consequences or user-visible behavior requires them.                                                                    |
| Capability/data-lifecycle rules                                              | REC-187 through REC-192 are confirmed in 10.13. Derive detailed contracts and tests; do not reopen settled rules or deferred biometrics.                                                                        |
| Platform prices and commercial terms                                         | Direction is confirmed; numeric pricing, exact entitlements/meters and grace terms require separate commercial review before billing rollout.                                                                   |
| Migration/cutover and biometrics                                             | Explicitly deferred; do not block the present discovery solely on these deferrals or treat them as approved execution plans.                                                                                    |

The closure questions in section 12 have been reviewed and consolidated into section 13. Product discovery is closed; proceed through the phase gates in 13.9 and dependencies in 13.10 when implementation is separately requested.

## 12. Consolidated Discovery Closure Questionnaire

### 12.1 Answer and Precedence Rules

**Authority:** The product owner requested all remaining questions together in this file and instructed that a written answer takes precedence; otherwise use the recommendation. This is explicit default-selection delegation, not approval inferred from elapsed time.

1. Edit the **Product owner answer** field beneath any question. Leave it blank to use the recommendation. Do not enter credentials, mailbox addresses, tokens, personal evidence or other secrets here.
2. For QF-001 through QF-048, recommendations are selected under delegated authority while the answer is blank. An explicit answer overrides that question's recommendation; an explicit deferral keeps it deferred. This rule does not automatically resolve historical pending migration questions.
3. On the next read/work turn, incorporate written answers into the relevant architecture sections and `CONTEXT.md` with decision provenance. There is no background file watcher or automatic application deployment.
4. If an answer conflicts with a protected invariant or another confirmed requirement, identify the conflict and its impact before implementation; do not silently reinterpret the answer or weaken isolation/history protection.
5. Recommendations selecting a review, hold or deferral preserve that unresolved dependency. They do not establish legal compliance, provider eligibility, measured performance, actual security verification or production readiness.
6. This questionnaire authorizes architecture decisions and documentation only. It does not authorize migration, deletion, account recovery, paid resources, DNS changes, sending messages, deploying or replacing the running application.

**Reviewed state (2026-12-07):** QF-046 contains the explicit owner answer requiring discussion of unmet requirements; the other 47 fields use their recommendations under delegation. This is not represented as 48 individually written answers. Prior confirmed choices remain in force. See section 13 for the consolidated baseline.

### 12.2 Questions

#### Batch 1: Builder and configurable records

**QF-001. Which field variants are included in the first builder palette?**

**Recommended:** Short/long text, integer/decimal, INR money, date/time, boolean, single/multiple choice, file, URL, relationship and calculated fields. Each declares required/default/validation/display rules; unsupported types are unavailable rather than partially functional.

**Product owner answer:**

**QF-002. How are cross-record relationships represented?**

**Recommended:** Support one-to-one, one-to-many and many-to-many through explicit Business-scoped links, with optional/required cardinality and validated target type. Reverse relationships reference the same link; never duplicate target profiles.

**Product owner answer:**

**QF-003. Which calculation operations are initially supported?**

**Recommended:** Typed arithmetic, comparisons, conditional values, date differences and permitted related-record count/sum/min/max. Use visual selectors only. Money uses exact decimal/integer-minor-unit arithmetic with explicit rounding at posting boundaries.

**Product owner answer:**

**QF-004. How do calculation errors and dependency cycles behave?**

**Recommended:** Reject cycles at configuration validation. Missing/error results remain explicit, not silently zero; block a command when a required calculation is unresolved. Unauthorized source data cannot be exposed through derived results.

**Product owner answer:**

**QF-005. Which query and screen controls ship with custom records?**

**Recommended:** Typed filters, stable sorting, pagination, permitted columns, sections and conditional visibility/requiredness. Provide standard list/detail/form/history views; defer arbitrary chart composition per the approved first-release scope.

**Product owner answer:**

**QF-006. How are custom uniqueness and reference constraints enforced?**

**Recommended:** Use Business/type/field-scoped constraint definitions backed by transactional database enforcement, including imports and concurrent writes. Preserve stable field IDs and historical values; validate links and dependencies before archive/restore.

**Product owner answer:**

#### Batch 2: Domain commands and logical ownership

**QF-007. What is the first-release logical record model?**

**Recommended:** Separate global User/session identity from Business profiles, relationship capacities, contacts, teams/access grants, versioned definitions, operational records, execution state, media metadata and immutable history. Use relational constraints for protected invariants and validated JSONB for configurable values.

**Product owner answer:**

**QF-008. How is the one-open-attendance rule translated to Business tenancy?**

**Recommended:** Allow at most one open session per Business person, enforced transactionally. Keep source provenance for legacy history without a live Branch boundary. Clock-in/out remain server-timed, idempotent and evidence/policy validated; correction preserves originals.

**Product owner answer:**

**QF-009. What subscription lifecycle must be specified?**

**Recommended:** Draft, activated/upcoming, active, paused and terminal completed/cancelled states, with explicit commands and transition rules. Authorized cancellation requires reason and history. Preserve financial snapshots; activated nonterminal states remain publication blockers.

**Product owner answer:**

**QF-010. Which financial commands require dedicated domain contracts?**

**Recommended:** Charge/post payment/verify evidence/allocate payment/issue credit/refund/reverse/adjust/reconcile/close period through explicit permissioned commands. Commands enforce exact amounts, immutable postings, idempotency and audit; generic custom-record editing cannot perform these transitions.

**Product owner answer:**

**QF-011. How do team or multiple-assignee tasks complete?**

**Recommended:** Each task declares a responsible person/team and an explicit completion rule: any eligible assignee, all named assignees or configured approval threshold. Team-wide claimable work uses an atomic claim so competing users cannot independently complete the same unit. Assignment never grants access.

**Product owner answer:**

**QF-012. How are custom statuses mapped to ongoing work?**

**Recommended:** Every operational type declares draft, ongoing, completed and cancelled categories with validated transitions. Waiting/unresolved failures stay ongoing. Persistent directory existence is distinct. Domain services own protected mappings; custom labels cannot evade publication gates.

**Product owner answer:**

#### Batch 3: API, configuration and concurrency contracts

**QF-013. What belongs in each domain command specification?**

**Recommended:** Actor, Business/resource scope, permission and field rules, typed input/output, expected version, idempotency behavior, allowed states, transaction/locking boundary, audit/events and error outcomes. Publish typed versioned REST/OpenAPI contracts.

**Product owner answer:**

**QF-014. What does the API error contract contain?**

**Recommended:** Stable error code, safe localized message key, permitted field errors and request correlation ID. Distinguish unauthenticated, forbidden, not found, validation, stale version and state conflict. Conceal unauthorized resource existence and never return raw provider/SQL errors.

**Product owner answer:**

**QF-015. How are idempotency keys scoped and reused?**

**Recommended:** Persist Business, command, actor/execution context, key and request hash with the committed result. Replay the same logical request; reject key reuse with different input. Define provider-event uniqueness separately. Use logical transaction IDs for continuing step effects across retry/resume.

**Product owner answer:**

**QF-016. How do concurrent edits behave?**

**Recommended:** Use expected record/configuration versions and reject stale writes with a conflict response. Offer reload/compare and explicit resubmission; no silent last-write-wins overwrite of shared operational records or configuration.

**Product owner answer:**

**QF-017. How are lists, search and exports scoped?**

**Recommended:** One authorized query contract applies Business/record/field predicates, typed filters and stable ordering. Use opaque scope-bound cursors for changing lists and validated server identifiers for SQL. Exports apply the same permissions and record a scoped audit event.

**Product owner answer:**

**QF-018. How do configuration and client versions remain compatible?**

**Recommended:** Version definitions, published configurations, rendered schemas and APIs separately. Validate client-supported capabilities before exposing new editor controls. Maintain required read/continuation contracts for active work; unsupported clients receive an actionable update state instead of misrendered or lost work.

**Product owner answer:**

#### Batch 4: Durable work and publication implementation

**QF-019. How do workers claim tasks safely?**

**Recommended:** Use PostgreSQL transactional claims with bounded leases and heartbeat/expiry recovery. Persist state before/after effects. Recovered leases may redeliver, so domain/provider effects need idempotency and reconciliation rather than an exactly-once promise.

**Product owner answer:**

**QF-020. What is persisted for each run and step?**

**Recommended:** Original definition/publication reference, authority snapshot, typed inputs, step status, outputs/checkpoints, attempt counters, waits, dependencies, effect keys and safe diagnostic references. Store sensitive payloads privately and keep them out of logs.

**Product owner answer:**

**QF-021. How are retry categories separated?**

**Recommended:** Automatically retry transient eligible failures with progressive delay/jitter and the approved five-retry cap per step execution. Invalid input, forbidden actions and uncertain consequential outcomes await correction/review. Manual resume preserves completed effects and the logical effect identity.

**Product owner answer:**

**QF-022. How do waits, schedules and duplicate triggers survive restarts?**

**Recommended:** Persist due times, Business timezone/calendar decisions and occurrence/event keys. Resume through durable scheduling, not sleeping HTTP requests. Separate missed-run policy from deduplication and maintain the approved initiating-user/continuation rules.

**Product owner answer:**

**QF-023. How is publication made atomic against new work?**

**Recommended:** Validate draft version/dependencies, compute transitive affected scope and coordinate publication/new-start checks within database transactions. If blocked, retain preview and return authorized reasons; revalidate on explicit publish after blockers finish.

**Product owner answer:**

**QF-024. How are partial failures and unknown external outcomes handled?**

**Recommended:** Keep the run ongoing with its completed effects and source references. Reconcile before retrying consequential actions. Authorized cancellation/compensation uses explicit domain commands; never automatically reverse unrelated completed work or replay the whole run.

**Product owner answer:**

#### Batch 5: Channel and interaction contracts

**QF-025. Which first-release screen flows must be specified?**

**Recommended:** Business setup/switching, representative grant/desktop entry, blank/template module creation, draft/preview/publish, daily work inbox, attendance, subscriptions/payment evidence, and customer QR continuation/company-party selection. Cover all permission, pending and failure states.

**Product owner answer:**

**QF-026. What is the common form save contract?**

**Recommended:** Separate private online draft persistence from explicit Save and operational Submit. Required data is server validated. Save creates committed metadata and starts permitted media uploads; Submit only confirms when required validated evidence and domain conditions are satisfied.

**Product owner answer:**

**QF-027. How does a QR route survive sign-in or account switching?**

**Recommended:** Preserve a server-validated purpose/resource continuation and restore it after identity changes. Reuse valid sessions; never encode credentials or grant authority in the QR. Revalidate Business, invitation/relationship and action permission before execution.

**Product owner answer:**

**QF-028. How is represented company context shown?**

**Recommended:** Display the selected party on consequential action previews and receipts/history where authorized. Require explicit selection when ambiguous, store the acting user plus represented party, and revalidate the delegation for the operation.

**Product owner answer:**

**QF-029. What is the live-update and reconnect contract?**

**Recommended:** Refresh permission/configuration versions and scoped data after reconnect or relevant mutations; reconcile uncertain commands using their idempotency keys before resubmission. Transport choice is engineering detail subject to Vercel compatibility; polling is acceptable when necessary.

**Product owner answer:**

**QF-030. How are upload failure and Business switching presented?**

**Recommended:** Show Uploading/Failed/Retry against the saved record. Retried uploads attach idempotently to their original Business/record. Before switching, resolve unsaved forms; switching never reassigns saved uploads/runs or exposes another Business's cache.

**Product owner answer:**

#### Batch 6: Provider connections and environment configuration

**QF-031. Who owns the initial Gmail SMTP sender mailbox?**

**Recommended:** Use a dedicated platform-controlled sender mailbox initially, with Business-branded content and authorized reply-to settings. Per-Business sender mailboxes are a later optional connection capability; no mailbox is created and no address is written into public architecture files.

**Product owner answer:**

**QF-032. How is Gmail SMTP authenticated?**

**Recommended:** Prefer a separately authorized server-side XOAUTH2 connection after scope/verification review. An eligible dedicated account app password may be used only with 2-Step Verification and applicable policy. Ordinary Google login grants no mailbox permission; never use normal account passwords.

**Product owner answer:**

**QF-033. How are Razorpay merchant connections configured?**

**Recommended:** Use a provider-supported, explicitly authorized connection for each Business's approved merchant account. Validate the available partner/authorization model before promising self-service onboarding; encrypt server-side secrets and bind callbacks/events to the correct Business/account.

**Product owner answer:**

**QF-034. How are provider throttling, revocation and quotas handled?**

**Recommended:** Persist pending dispatch, observe provider limits, apply bounded backoff and surface connection/action-required states. Keep the approved retry rules and uncertain-effect reconciliation. Do not silently change provider, incur overage costs or claim a notification was delivered.

**Product owner answer:**

**QF-035. How are deployment regions selected?**

**Recommended:** Place API and Neon as close as feasible to India-based users and each other, subject to actual selected-plan availability and measured latency. Confirm exact regions before provisioning; do not imply India residency or select a paid region/plan automatically.

**Product owner answer:**

**QF-036. How are credentials, webhooks and test/live environments protected?**

**Recommended:** Use environment-separated secret storage, signature/authentication checks on raw provider events as required, scoped replay protection and explicit rotation/revocation. Keep live secrets/data out of staging; normal tests use sandbox payments and restricted email/push recipients.

**Product owner answer:**

#### Batch 7: Retention, media and recovery policy

**QF-037. Which retention periods become defaults now?**

**Recommended:** Do not invent legal or financial retention periods. Require explicit category policy before any purge job is enabled; until then ordinary deletion archives and no purge schedule is activated. This is a design hold, not a claim that indefinite retention is compliant.

**Product owner answer:**

**QF-038. How are temporary uploads and abandoned drafts cleaned up?**

**Recommended:** Make cleanup periods configurable and preview the candidates first. Delete only unreferenced, nonrequired assets/drafts after dependency and ongoing-work checks; exclude committed evidence and recovery/audit holds. Exact periods require policy configuration.

**Product owner answer:**

**QF-039. How are media images protected and normalized?**

**Recommended:** Convert uploaded images/derived previews to WebP at the approved 60/100 quality with validated limits and authorized access. Preserve PDF/spreadsheet formats. Strip unnecessary metadata and keep sensitive originals/derivatives protected; media ready-state requires server validation.

**Product owner answer:**

**QF-040. What must a usable backup/recovery package contain?**

**Recommended:** A verifiable database snapshot/recovery point plus configuration/schema history, allocator/idempotency consistency and protected metadata references. Define a separate recoverable strategy for media binaries and key availability. Email delivery follows private configurable settings; database backup alone does not recover media.

**Product owner answer:**

**QF-041. Who can perform restore or ownership recovery?**

**Recommended:** Use separately assigned internal operational/recovery privileges and independent approval for ownership restoration. Business operators cannot restore another tenant or bypass identity verification. Record evidence/reason, affected scope and audit; exact proof thresholds require a security review before enabling recovery.

**Product owner answer:**

**QF-042. How do privacy erasure and immutable history interact?**

**Recommended:** Use a separate reviewed, scoped procedure determining what may be erased/redacted and what must be retained under applicable policy/holds. Preserve ledger reproducibility and historical actor attribution through approved protected references. No generic delete or retention toggle rewrites financial/audit history.

**Product owner answer:**

#### Batch 8: Validation, feasibility and discovery closure

**QF-043. What workload should initial performance tests model?**

**Recommended:** Begin with a documented synthetic mixed workload across ten businesses and 100 concurrently active sessions platform-wide, including a large Business with 10,000 operational records. Treat this as a benchmark fixture, not a customer limit or a claim of supported capacity; revise from pilot evidence.

**Product owner answer:**

**QF-044. Which tests gate the first pilot?**

**Recommended:** Cross-Business and field isolation, direct unauthorized routes, concurrent punches/allocations/publication, duplicate commands/events, original-authority continuation, company delegation, archive/restore conflicts, failed media and worker restart/unknown-provider outcomes, plus end-to-end blank-module and QR scenarios.

**Product owner answer:**

**QF-045. How are service and recovery targets verified?**

**Recommended:** Report warm p95 reads/commits and cold/network/heavy latency separately, eligible notification backlog/dispatch, latest recoverable backup age and timed isolated restores. Include evidence of failure behavior. Approved targets stay unverified until measured.

**Product owner answer:**

**QF-046. What happens if free Vercel cannot meet eligibility or runtime requirements?**

**Recommended:** Retain Vercel-only/free as the user's constraint and explicitly mark commercial production/runtime feasibility blocked. Continue reversible design and appropriate local validation; do not silently upgrade, change hosts, assume terms compliance or promise the 60-second worker target. A real resolution requires a later explicit decision.

**Product owner answer:**
in case of anything not meeting here, whatever will happen discuss with me

**QF-047. What can remain deferred when the architecture baseline is reviewed?**

**Recommended:** Migration/cutover, biometrics, exact commercial prices/terms, production credentials/provisioning and full physical schema/endpoint implementation. Track each dependency and re-entry condition. They do not authorize execution or prevent a clearly qualified product/design baseline review.

**Product owner answer:**

**QF-048. What constitutes completion of this discovery document?**

**Recommended:** Consolidate the effective answers into component/data/command/runtime/UI contracts, acceptance matrix and phased dependencies; reconcile stale notes and keep unresolved feasibility/security-policy holds explicit. Present one baseline review. Do not equate document completion with deployed, tested or production-ready software.

**Product owner answer:**

### 12.3 Coverage and Outstanding Dependencies

| Prior readiness item                                         | Questionnaire coverage |
| ------------------------------------------------------------ | ---------------------- |
| Builder capability matrix and logical data ownership         | QF-001 through QF-012  |
| Domain command/API/configuration contracts                   | QF-007 through QF-018  |
| Durable runtime and publication rules                        | QF-019 through QF-024  |
| Operator, representative and customer interactions           | QF-025 through QF-030  |
| Gmail/merchant connections, credentials and region selection | QF-031 through QF-036  |
| Retention, media and recovery policies                       | QF-037 through QF-042  |
| Performance, acceptance, feasibility and completion          | QF-043 through QF-048  |

**Still requiring evidence or later policy decisions:** Commercial/free-Vercel feasibility, exact region availability, Gmail authorization/quotas, supported Razorpay merchant authorization, retention periods, recovery proof thresholds, media-backup location/budget, commercial pricing and achieved service/load/recovery results. Defaults above state how to handle these items; they do not falsely resolve them. Migration and biometrics remain deferred.

**Closure result:** Written answers have been reviewed and effective contracts consolidated in section 13. The discovery baseline is complete with the production/policy dependency register attached. Physical implementation and production validation remain separate work.

### 12.4 File Review Outcome

| Answer provenance                        | Questions                                | Effective outcome                                                                                                    |
| ---------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Explicit written owner answer            | QF-046                                   | Discuss anything that cannot meet the requirements before changing course; preserve the user's written answer above. |
| Selected under recommendation delegation | QF-001 through QF-045, QF-047 and QF-048 | Apply their stated recommendations, including their explicit holds and deferrals.                                    |

All 48 questions are accounted for. No further broad discovery questions remain; production evidence and later policy decisions are tracked separately in section 13.10.

## 13. Final Discovery Architecture Baseline

### 13.1 Authority, Status and Scope

**Status:** Product/architecture discovery closed on 2026-12-07. This is the baseline for detailed engineering design; it is not a declaration of implemented behavior, provider eligibility or production readiness.

**Decision provenance:** Forty-seven original closure questions and all 42 OORG follow-up questions use recommendations selected under file-answer delegation. QF-046 has the owner's explicit instruction to discuss any unmet requirement or constraint before changing course. Sections 12, 14 and 15 preserve the questionnaire answer fields. Subsequent written changes must update this baseline and the Decision Log.

**Precedence:** Latest explicit owner decision, then effective delegated questionnaire answer, then the consolidated baseline. Sections 4 through 9 retain discovery history; earlier open/proposed wording does not reopen matters resolved here. Unresolved validation/policy holds are listed in section 13.10 rather than disguised as completed work.

**Product:** A universal, configurable ERP for small/mid-sized businesses. Business is the sole tenant and operational boundary. One global Google-authenticated account can access multiple businesses with separate profiles/capacities. Flat teams do not create tenants. Shared modules and blank modules use one no-code engine; templates are optional independent configuration copies.

**First release:** People/teams, custom records/forms/tasks/approvals, customer QR portal, attendance, subscriptions and payments; typed builder palette, essential authorized queries/summaries/import/export; selected provider adapters and a controlled multi-configuration pilot. Advanced report composition and specialist capabilities follow later. Migration/cutover, biometrics and exact commercial prices are deferred.

### 13.2 Runtime and Module Boundaries

Flutter Android/iOS serves owners/staff; responsive React/TypeScript serves customers and authorized representative desktop configuration. Customer QR entry always uses the customer experience; a valid browser/app session is reused without repeating sign-in. Owner/staff operational dashboards remain mobile-only. Representative desktop links carry context, never credentials or automatic permission.

Native NestJS modules separate identity, Business/directory, authorization, configuration, record/query runtime, workflow, protected domain services, media, integrations/delivery and audit/operations. Controllers validate transport input and invoke services; scoped repositories own raw parameterized PostgreSQL through pg. No ORM, query builder, user SQL or user scripting.

Use Neon PostgreSQL, a PostgreSQL transactional outbox and durable task tables. API and worker responsibilities share domain contracts without requiring independent microservices, Redis or an external event bus. Cloudinary is the initial replaceable media provider; FCM, Gmail SMTP and Razorpay are selected adapters. Vercel-only/free remains a constraint with unresolved commercial/runtime feasibility.

A domain module owns its state transitions, invariants and posting commands. The generic record/workflow runtime calls those contracts and cannot edit protected financial or evidence fields directly. Committed changes, required audit and outbox intent share a transaction. Read models/search/export apply the same Business/resource/field authorization as ordinary reads.

Modules communicate through declared exported contracts. Check private imports and undeclared dependency cycles in CI with existing tooling where practical. An explicit orchestration service uses one PostgreSQL transaction for cross-module changes that must commit together. Recoverable handoffs use typed commands and the durable outbox. Phase 1 identifies the owning module and shared invariants for attendance, subscriptions and payments.

Module activation with prerequisites validates required modules, published configuration, entitlements and mandatory provider setup. Make setup steps safe to retry and report progress or recovery to authorized users. New work remains unavailable until readiness is verified and active state is committed. Disablement remains subject to dependency, publication and ongoing-work checks.

### 13.3 Logical Data Model and Invariants

| Logical group       | Core records and references                                                                            | Required constraints                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Global identity     | User, verified Google binding, session                                                                 | No user-per-Business duplication; verified provider subject establishes identity.                                       |
| Business directory  | Business, person/company profile, contact representation, independent capacities, team/membership      | Business-scoped links; capacity removal does not erase other capacities; protect at least one active owner.             |
| Access              | Direct/team roles, policies, representative grants, ownership and invitation records                   | OWNER direct/protected; expiring single-use invitations distinct from permanent QR; grants cannot cross Business scope. |
| Configuration       | Module/type/field/action/view definitions, workflow versions, templates, publications, dependencies    | Stable IDs; immutable published versions; explicit supported capabilities; dependency validation.                       |
| Operational data    | Typed custom records, relational links, assignments, attendance, subscriptions, payment/ledger records | Version conflicts, same-Business references, scoped uniqueness, protected domain constraints and historical snapshots.  |
| Execution           | Run/step, authority snapshot, task/approval/wait, schedule occurrence, effect/idempotency keys, outbox | Durable attempts/checkpoints; deduplication; bounded original-version descendants; recoverable task leases.             |
| Support             | Asset metadata, delivery result, import/export job, audit                                              | Original Business/resource attribution; private asset references; immutable audit and financial history.                |
| Platform operations | Entitlements, template catalog, backup/recovery settings and internal grants                           | Explicit privileges distinct from Business ownership; no runtime RLS bypass.                                            |

All platform primary IDs are server-generated strings: epoch milliseconds plus uppercase alphabetic suffix A through Z, AA and onward, globally coordinated through persisted PostgreSQL counters. Keep actual timestamps separately. APIs do not coerce IDs into numbers.

Store timestamps in UTC, date-only values as local dates and Business IANA timezone separately. Launch defaults to Asia/Kolkata. INR is the initial currency; money is integer minor units. Calculations use typed exact arithmetic and explicit validated rounding, never browser floating-point truth for postings.

Protected invariants use relational constraints and transactions; configurable values may use validated JSONB. Cross-Business relationships are invalid even when a caller owns both businesses. Enforce explicit scoped SQL plus transaction-local verified Business context and RLS with non-bypass runtime roles. Select indexes from actual scoped query patterns.

Commands that create confirmed receipts, allocations, reversals or corrections write a typed historical link in the owning transaction. Store the Business, source, target and purpose and show linked records only within current access. Ordinary relationship edits cannot rewrite these links. Generic line-level quantity lineage is deferred until a fulfillment or stock use case requires it.

### 13.4 No-Code Builder and Publication Contract

| Capability     | Baseline behavior                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fields         | Short/long text, integer/decimal, INR money, date/time, boolean, single/multiple choice, file, URL, relationship and calculated. Declare required/default/validation/display rules.                                    |
| Relationships  | One-to-one, one-to-many and many-to-many, explicit type/cardinality and same-Business reference checks; reverse views reuse the same link.                                                                             |
| Calculations   | Typed arithmetic, comparison/conditional, date difference and permitted related count/sum/min/max; visual controls only. Reject dependency cycles. Missing/error values are explicit and block commands when required. |
| Query/views    | Standard list/detail/form/history, typed filters, stable sorting/pagination, permitted columns/sections and conditional visibility/requiredness.                                                                       |
| Custom actions | Explicit supported domain command/workflow references with typed input and permissions; no executable snippets or generic protected-state writes.                                                                      |
| Integrity      | Stable field IDs across rename; archive/hide removed definitions with retained history; transaction-safe uniqueness and dependency-aware restore.                                                                      |
| Templates      | Copy configuration, including empty teams and customer screens/QR purpose definitions; exclude identities, memberships, operational data, secrets and live grants. Provision target Business QR identifiers.           |

Configuration progresses through draft, synthetic preview/test and explicit publish. Preview never performs real payment, notification, operational write or implicit production-data access. Restoring an older configuration creates a validated new publication rather than undoing business transactions.

Publish computes the transitive affected dependency scope and atomically excludes concurrent new affected starts while checking ongoing blockers. Open attendance, activated upcoming/active/paused subscriptions, waiting approvals and unresolved failed runs count. Persistent directory existence, unactivated drafts and completed history alone do not count. Unrelated work does not block publication.

Blocked publication remains draft/preview with authorized reasons and permitted resolution links. There is no force-publish or automatic cancellation; once work ends, publication requires revalidation and an explicit command.

Expose the typed command catalog with accepted inputs and required permissions, an authorized “where used” view for fields/rules/actions, and a draft-versus-published diff with broken-reference warnings. Enforce server-side bounds on expression depth, relationship traversal, inputs, workflow branches/iteration and query work; show validation feedback while authoring. Establish numerical bounds from Phase 1 probes.

Before publishing a consequential workflow change affecting access, attendance, approvals, subscriptions or payments, run saved synthetic cases with expected success, denial and important failure outcomes. Use a test clock and simulated providers where relevant. Validate reachable paths and command outcomes: each declared obligation must close via a supported command or transfer through an explicit, visible human handoff. Unresolved obligations still count as ongoing work. The launch builder uses typed conditions and existing domain snapshots. Mandatory second-person publication review, general effective-dated decision tables and selective template upgrades remain deferred. Applied templates stay independent.

Support configurable stages for custom records. Substates within protected domains and configured blocking of protected actions are deferred until a concrete workflow requires them. Any future rules can narrow supported actions while domain commands retain control of authoritative states and transitions.

### 13.5 Authorization and Command Execution Contract

RBAC grants combine with structured ABAC and default deny. Non-owner ABAC denial overrides an ordinary grant; protected OWNER has Business-scoped ALL without bypassing domain integrity, entitlements, publication gates or other tenants. Authorize records and fields independently, including linked records, calculations, reports, notifications and exports.

Current identity/membership/role/grant eligibility applies to new work. An ongoing run retains starting operations, resource/field scope and authorization-relevant attributes, limited to its original workflow purpose and bounded declared child steps. Business ownership, actual balances, stock/domain constraints and evidence remain live facts. Independent new runs or expanded scope require current authority. Disabled-user human steps may use authorized audited handoff.

Each command specifies actor, Business/resource, required scope/field access, typed input/result, expected version, allowed states, idempotency, locking/transaction boundary, audit/event intent and safe errors. Common processing is:

1. Authenticate and establish verified Business context; resolve current authority or an eligible existing-run authority.
2. Validate typed input and target ownership; begin a transaction with verified local RLS context.
3. Check idempotency/request hash, expected version, lifecycle and invariant locks/constraints.
4. Commit state, immutable postings/evidence references, audit and durable outbox intent.
5. Return committed/pending state honestly; asynchronous delivery proceeds through durable dispatch.

Persist idempotency by Business/command/actor-or-run context and request hash. Replay the committed result for the same logical request; reject conflicting reuse. Retry/resume retains effect identity. Separate provider-event deduplication prevents duplicate posting.

Protected commands exposed to the builder or background runtime declare their allowed entry points, such as operator UI, customer QR, workflow, import or verified provider event. Derive the caller type from verified server context and validate it independently of actor, Business and resource authorization. Check workflow references at publication and enforce the same domain invariants for every allowed caller.

Separate response replay retention from consequential effect deduplication. Set replay windows in Phase 1 using client, workflow and provider retry horizons. Preserve durable effect identity or uniqueness for protected effects across response expiry and recovery, and define a safe already-processed outcome for cases where the saved response is unavailable.

Reject stale record/configuration writes with a conflict and explicit reload/compare/resubmission. Typed errors expose stable codes/message keys, authorized field errors and correlation IDs; never raw SQL/provider details or unauthorized resource existence. Stable scope-bound pagination and read/export filters apply consistently.

Application sessions are revocable individually or across the global account, with secure browser/mobile storage and concurrency-safe rotation and reuse handling where refresh tokens are issued. Business membership revocation and global session revocation are independent. A user with a revoked session must reauthenticate before an interactive action. An eligible run can continue within its existing authority contract.

Classify standard and custom fields for sensitivity with conservative custom-field defaults. Apply access, authorized masking and redaction consistently to search, derived values, exports, delivery, audit and support diagnostics. Keep operational-data support access deferred; representative configuration and reviewed identity recovery retain their distinct grants. Bound payload and request rates for QR continuation, sign-in, uploads and provider callbacks using verified scope where available, and make throttled retries safe.

### 13.6 Protected Domain Command Catalog

| Domain            | Commands and lifecycle                                                                   | Essential controls                                                                                                                                                                                                                                                                                                                          |
| ----------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Attendance        | Clock in, clock out, authorized correction/void                                          | At most one open session per Business person; server time; idempotent transaction; preserve original evidence/correction history. Required ALL/ANY method groups are enforced separately per punch. Person override, prioritized role policy, then Business default; ambiguous role priorities fail validation. Snapshot policy on session. |
| Subscription      | Create draft, activate, pause, resume, complete, cancel                                  | Draft/upcoming/active/paused/terminal mappings, command-specific state checks and audit; financial snapshot preserved; activated nonterminal work remains a blocker. Cancellation is explicit, reasoned, permissioned and history-preserving.                                                                                               |
| Finance           | Charge, post/verify payment, allocate, credit, refund, reverse, adjust, reconcile, close | Distinct receivable/payable accounts; partial and multi-document allocations within Business/counterparty/currency; concurrency-safe totals; immutable postings/corrections. Advances/credit opt-in, otherwise reject overpayment. Pending evidence is not paid; confirmed receipts follow authoritative confirmation.                      |
| Tasks/approvals   | Assign, claim, approve/reject, reassign, complete, authorized cancel                     | Responsible party plus declared any/all/threshold rule; atomic claim where applicable; assignment grants no permission. Waiting/failure is ongoing; deadlines may remind/escalate but not auto-cancel.                                                                                                                                      |
| Directory/access  | Invite/accept, request/approve, add/remove capacity, block/restore, ownership transfer   | Canonical profile reuse, independent capacities, protected owner invariant, verified acceptance, audited access changes and notifications. Business block restricts new access without silently cancelling ongoing work.                                                                                                                    |
| Archives/recovery | Archive, preview restore, resolve conflicts, restore; separate identity recovery         | No active-record overwrite or silent identity/ledger merge. Reviewed privileged recovery verifies new identity and preserves historical actors; configuration access never implies recovery authority.                                                                                                                                      |

These define command boundaries and invariants, not every future specialist feature or physical endpoint implementation. Detailed DTO fields, domain validation ranges and SQL follow in engineering design; a change to a settled product rule requires recorded review.

Published approval policies may exclude the initiating actor. Enforce the rule on assignment, claim, delegation, reassignment and approval, including delegated or represented-party actions. Flag configurations that cannot route to an eligible approver; if runtime eligibility changes, retain the task for authorized resolution.

Commands that explicitly support pre-execution approval can persist a held intent with its exact input, expected version, Business scope and applicable authority snapshot. Approval binds to that intent. Input changes require a new request. On execution, use the eligible run's authority, verify current domain facts and the expected version, and apply the command once using its logical effect identity. Rejection closes the request and retains history. Conflicting state prevents execution even after approval, and approval alone has no financial effect.

Confirmed receipts get a stable Business-scoped display number distinct from the platform record ID. Preserve the issued data and presentation version for reproduction, including after template edits. Idempotent issuance produces one number per receipt; corrections link to the original. Statutory invoice numbering requires its own policy review.

### 13.7 Durable Workflow, Delivery and Provider Contract

PostgreSQL tasks use transactional claims, bounded leases and expiry recovery. Persist original version/authority, inputs, statuses, outputs/checkpoints, attempt counters, waits/dependencies and effect keys. Redelivery is possible; use domain/provider idempotency and reconciliation rather than asserting exactly-once effects.

Condition heartbeats, checkpoints and completion on the unexpired current PostgreSQL claim attempt. A superseded worker cannot advance the run. Retain one logical effect identity across claims. If the domain commit succeeded before acknowledgement, recover its saved result where available or reconcile the recorded effect. Reconcile uncertain external effects before any repeat dispatch.

Independent eligible steps may run concurrently. Persist schedules/occurrence keys and calendar/missed-run choices. Use durable waits, not sleeping requests. Only transient eligible step failures retry automatically, with progressive delays/jitter and at most five retries after the initial attempt. Manual resume starts the approved fresh retry allowance for the failed step while preserving completed effects and logical effect identity.

Uncertain consequential provider outcomes require reconciliation before retry. Unverifiable outcomes await authorized review as ongoing work. Authorized cancellation and compensation invoke explicit domain commands; no blind whole-run replay or deletion of completed postings.

For event waits, correlate by verified Business, event type/version and declared record or workflow key. Persist eligible early matches within a bounded window. Match, record deduplication and advance the run atomically so event arrival and wait creation can race safely. Configure timeout or review outcomes. Validate trigger/child dependencies at publish time, reject automatic recursion, and bound runtime fan-out and iteration using event and run causation. Limit violations become visible incidents with completed effects intact.

Only declared, versioned Business-scoped events can be used by the builder. Use minimal typed envelopes and authorized record references for sensitive details. Keep implementation events private, pin published definitions to compatible event versions, check consumers in CI and identify affected definitions before retiring a version. Event delivery grants no record access.

Use bounded job chunks, per-Business concurrency limits and fair claims, with capacity for time-sensitive work. Provide an authorized Business-scoped run/job timeline before pilot showing wait state, attempts, safe errors and eligible resume, handoff or cancellation controls with reasons and audit. Manual step skip and bulk workflow backfill require separate review before introduction.

Use a dedicated platform-controlled Gmail SMTP sender initially; Business-branded content/reply-to does not authorize sender spoofing. Prefer separately authorized XOAUTH2 after scope/verification review; eligible app-password use requires 2-Step Verification/account policy. Normal Google login does not authorize mail access. Keep mailbox addresses/credentials private; support quota/revocation/action-required states.

FCM mobile push requires APNs configuration for iOS. Customer browser-push scope is separate. Razorpay is the initial gateway, subject to supported merchant authorization/eligibility/commercial review. Each Business receives customer settlement through its own approved account; platform billing is separate. Do not pool customer funds or promise merchant onboarding before validation.

Isolate test/live secrets, provider events and records. Use sandbox payments, push test devices and email allowlists/sinks outside production. Region selection aims for proximity to India users and API/database, subject to actual plan availability and measured latency, without implying India residency or authorizing a paid plan.

Expose authorized provider health per Business where applicable, including last success, backlog, failures and reconnect/reconciliation actions. Keep shared provider details private. Respect per-user preferences for optional reminders, distinguish mandatory security and transaction notices, and recheck recipients and permitted content at dispatch. Defer quiet hours and digests until a use case requires them. Partner-facing APIs and outbound webhook subscriptions are deferred pending a named integration.

### 13.8 Experience, Media and Policy Contract

Specify representative setup/grants/desktop entry, Business creation/switching, blank/template builder, preview/publication, combined daily workspace/inbox, attendance, subscriptions/payments, customer QR continuation and acting-company selection. Every surface includes applicable loading/empty/failed/forbidden/stale/pending/success states, localization and accessible labels.

Compose cross-module detail views through named, authorized module queries. Prefer scoped PostgreSQL reads and use derived projections where measurements justify them. Report known lag or partial availability, recheck access against current authority, and use authoritative domain state for consequential decisions. Unknown balances and payment states remain unknown.

For configurable mobile and QR detail views, return server-derived action identifiers and input schemas with record and configuration versions. Include safe blocker reasons only for actions the user may see. Refresh the action list on conflict and independently reauthorize and revalidate every submitted command.

English and Hindi launch with user selection and Business fallback. Common operational actions target three navigation/action taps from the relevant workspace, excluding required entry/evidence/confirmation. Consequential actions show relevant party/amount/state and explicit confirmation.

Private online draft persistence is distinct from Save and operational Submit. Before Save files are local previews. After Save, upload and attach in parallel to the original Business/record, with Uploading/Failed/Retry state and idempotent attachment. Required validated evidence gates confirmation. Business switching resolves unsaved forms, isolates caches and never reassigns committed work/uploads.

Images/previews use WebP and the approved 60/100 quality with validation and private sensitive originals/derivatives. Preserve documents/spreadsheets. Sensitive metadata is excluded where unnecessary. Media ready-state is server validated.

Apply type/content and size limits and quarantine supported documents that require inspection. Keep them private and ineligible as evidence until required checks finish successfully; show inspection and failure status. If the launch stack cannot validate a required format, bring the constraint to the owner under QF-046.

Share private media and verification primitives for approved launch flows. A general proof engine is deferred. Any later short-lived challenge must bind to the Business, intended actor or recipient, record and action, with bounded attempts and explicit consumption rules. Preserve the published attendance policy for each punch and the existing navigation-only meaning of permanent QR entry.

Run large imports and exports as scoped, resumable jobs. Imports keep mapping preview and explicit commit; use typed commands, stable row keys and recorded row outcomes so retries skip committed effects. Declare partial-failure and atomicity behavior per operation. Reauthorize export generation and download, and expire generated artifacts.

Offline presentation is limited to previously loaded, permission-filtered nonsensitive stale read-only summaries. No offline commands/queued transactions/fresh evidence access. On reconnect refresh identity/authority/configuration and reconcile uncertain commands by idempotency key. Polling is acceptable if live-update transports are unsuitable for the selected host.

Retention is category-configurable within safeguards; no purge job is enabled without an explicit policy. Cleanup previews and reference/hold checks protect ongoing work and committed evidence. No legal retention period is invented. Privacy erasure is separately reviewed against applicable requirements/holds; ordinary deletion/retention toggles cannot rewrite ledger/audit history.

Backups require a verified recoverable database point plus schema/configuration/allocator/idempotency consistency and key availability. Define media-binary recovery separately. Delivery/recipients/schedule/retention follow private authorized settings; sensitive backups remain encrypted. Restore and ownership recovery use separately privileged reviewed operations, with independent approval for ownership restoration.

Prove Business-specific extraction in an isolated restore and compare dependencies, evidence and tenant boundaries. Live replacement is deferred. A later live restore needs explicit approval and a reconciliation plan for newer activity, global identities, references, idempotency and financial history.

### 13.9 Acceptance Matrix and Delivery Sequence

The following are design-level walkthroughs and required implementation checks. They are not claims that runtime tests have already passed.

| ID    | Scenario                                                  | Expected outcome / implementation evidence                                                                                                                        |
| ----- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 | Gym-style attendance plus subscription/payment            | One Business profile across modules; one open session; eligibility/payment state separate; immutable history and valid policy evidence.                           |
| AC-02 | Tiffin-style configured service confirmation              | Shared people/subscription/workflow primitives connect; specialist serving rules use explicit contracts; no industry-exclusive module barrier.                    |
| AC-03 | Restaurant staff and blank operational module             | Attendance/teams/approvals compose independently of future ordering/stock; custom module creates related records through supported controls.                      |
| AC-04 | Blank module draft to publication                         | Typed validation, synthetic preview and dependency analysis; affected ongoing work blocks atomic publication; explicit revalidation/publish after resolution.     |
| AC-05 | Business A identifiers sent from Business B               | API/repository/RLS reject read/write/link/export; field/derived values do not leak. Include imports, workers, notifications and representative access.            |
| AC-06 | Duplicate/concurrent command or provider event            | One logical punch/posting/allocation/effect; stale edit conflicts; no duplicated external consequence after crash/resume.                                         |
| AC-07 | Role removal, disablement or entitlement expiry mid-run   | New independent work denied; only bounded original-authority continuation proceeds, with live domain validation and audited handoff where required.               |
| AC-08 | QR scan with valid session or wrong invitation account    | No repeated sign-in for valid session; preserve continuation on explicit switch; verified unique association automatic; ambiguity reviewed without history merge. |
| AC-09 | Company delegate changes party or contact privileges      | Explicit acting-party context, independent authorization and bounded delegation; profile changes do not transfer global identity.                                 |
| AC-10 | Upload fails after Save then Business switches            | Saved record remains with failed/pending state; retry attaches only to original scoped record; required evidence does not falsely confirm.                        |
| AC-11 | Restore conflict, erasure request or missing backup/media | No silent overwrite/purge; explicit reviewed resolution; report unrecoverable/unknown evidence rather than claiming recovery.                                     |
| AC-12 | Load, delayed notifications and isolated restore          | Measure approved targets, failures and backlog; report cold starts separately; validate actual recovery point/time and media strategy.                            |
| AC-13 | Workflow event arrives early, late, twice, out of order or from another Business | Correlation is scoped; eligible early events are matched once; timeout and recovery remain visible; recursive or excessive starts are contained. |
| AC-14 | Draft changes obligations, dependencies or approval eligibility | Diff identifies impact, saved synthetic cases verify outcomes, and invalid paths, excess complexity or self-approval fail at the applicable boundary. |
| AC-15 | Session revocation, unsafe upload or sensitive output | QR respects session state, only eligible runs continue, quarantined files stay private, and protected values stay out of unauthorized output. |
| AC-16 | Partial import, receipt retry, revoked export or provider outage | Committed rows and receipt issuance deduplicate, issued receipts are reproducible, export access is rechecked, and provider recovery is scoped. |
| AC-17 | Bulk job competes with due work; worker crashes around commit | Other Businesses and time-sensitive work make progress. Fault tests cover duplicated effects, uncertain payment and revoked queued authority. |
| AC-18 | Supported client or workflow crosses a deployment and pilot pause | Compatible versions remain usable; pause stops new starts while eligible continuation and reconciliation work. |
| AC-19 | Isolated Business extraction and pilot journey | Restore comparison detects missing evidence and cross-Business dependencies. Verify keyboard/screen-reader, touch, text scaling, contrast, Hindi/English and lower-end Android QR performance. |
| AC-20 | Operator-only command invoked through import or workflow, or held intent changes after approval | Server rejects an unsupported entry point, unauthorized approval and stale intent. Supported unchanged intent executes once, and configured custom stages cannot change protected states. |
| AC-21 | Worker is reclaimed after domain commit, or retry arrives after response expiry or restore | Expired claims cannot advance the run. Durable effect identity prevents repeats and uncertain external results require reconciliation. |
| AC-22 | Builder selects an internal, incompatible or retired event version | Publish and CI checks catch invalid event references. Valid events remain scoped and cannot confer access to their referenced records. |
| AC-23 | Activation fails partway or a cross-module posting cannot finish | New starts wait for readiness, retry leaves consistent activation state, atomic changes commit together, and authorized historical links survive relationship edits. |
| AC-24 | Composed view is partial or a mobile/QR action becomes stale | Unavailable projections preserve unknown states, action data omits hidden dependencies, and server revalidation denies a stale or newly unauthorized submission. |

Initial performance fixture: ten businesses, 100 concurrently active sessions platform-wide and one Business with 10,000 operational records; this is a synthetic test fixture, not a supported-capacity promise or subscription cap.

| Target                                    | Initial objective                                                            |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| Warm simple API reads                     | p95 at or below 500 ms under documented load                                 |
| Warm simple committed commands            | p95 at or below 1 second including commit                                    |
| Eligible due push/email provider dispatch | Within 60 seconds normally; device/inbox delivery separate                   |
| Database recovery                         | RPO at most 24 hours; RTO at most 4 hours, measured through isolated restore |

| Phase                              | Deliverable                                                                                         | Gate                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 0: Discovery baseline              | Effective decisions, contracts, acceptance and dependency register in this file                     | Completed as documentation; production holds remain explicit.               |
| 1: Detailed design and feasibility | Versioned logical/physical schema, DTOs, module layout, authority proof and runtime/provider probes | Discuss any unmet requirement with owner before changing it.                |
| 2: Secure foundation               | Identity/Business/access/RLS, ID allocation, audit, durable tasks                                   | Isolation, concurrency, crash recovery and protected-owner checks.          |
| 3: Engine and channels             | Builder/records/workflow/publication and typed Flutter/React experiences                            | Blank-module and QR scenarios with required state handling.                 |
| 4: Connected operations            | Attendance/subscription/finance, selected integrations/media/import/export                          | Domain invariants, provider idempotency, authorization and recovery checks. |
| 5: Pilot and release readiness     | Multi-configuration pilot, operational metrics and restore verification                             | Satisfy applicable holds/targets before production claims or rollout.       |

The ordering expresses dependencies, not a calendar commitment. Clients may proceed against typed contracts while backend implementation advances. Migration is a separate workstream requiring explicit instruction.

In Phase 1, define supported client/contract windows, probe builder and scheduler limits and validate the inspection path for launch media formats. Phases 2–4 implement the applicable identity, workflow, integration and data controls. Use additive schema changes and resumable backfills, then remove old shapes only after supported consumers are compatible. Check APIs, events and published/in-flight configuration in CI; prove rollback or roll-forward paths that preserve business transactions.

The Phase 1 design also identifies allowed caller types, held-intent eligibility, event contracts, response versus effect retention, and worker claim semantics. Document module readiness, atomic operations versus handoffs, and the client contracts for partial views and server-derived actions. Use AC-20 through AC-24 as implementation gates across Phases 2–5.

Before the pilot, require an audited Business-scoped rollout and pause for high-impact capabilities independent of permissions and entitlements. Pause may stop new starts while eligible continuation, reconciliation and recovery proceed. Correlate API, worker and provider signals using safe identifiers; monitor errors, queue age, retry exhaustion, provider and backup failures. Assign incident response and document containment and recovery. Run synthetic smoke checks, fault scenarios and representative accessibility and device journeys. Set client experience thresholds from Phase 1 measurements and pilot goals.

### 13.10 Production and Policy Dependency Register

| ID     | Dependency                                      | Required resolution / gate                                                                                                                                                                        |
| ------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DEP-01 | Vercel-only/free commercial/runtime feasibility | Remains unresolved. Validate applicable eligibility, worker/scheduler operation and quotas. Discuss any unmet requirement with the owner; no silent host/plan substitution or assumed compliance. |
| DEP-02 | Gmail SMTP and Razorpay connectivity            | Validate authentication/consent/quotas and supported merchant model/eligibility; configure private credentials and sender only under separate authorization.                                      |
| DEP-03 | Deployment regions and capacity                 | Verify actual selected-plan availability and load targets before provisioning or capacity promises.                                                                                               |
| DEP-04 | Retention/erasure and recovery proof            | Establish explicit category periods, holds, proof thresholds and reviewers before enabling purge/identity recovery. No inferred legal compliance or destructive automation.                       |
| DEP-05 | Media backup and key recovery                   | Select a recoverable binary/key strategy and approved resources; database backups alone are insufficient.                                                                                         |
| DEP-06 | Commercial terms                                | Numeric prices, entitlements/meters and grace terms require commercial review before billing activation.                                                                                          |
| DEP-07 | Implementation validation                       | Build and run AC-01 through AC-24 and relevant negative, concurrency and recovery tests. Validate launch file inspection, contract compatibility and pilot controls before release. Approved targets require measured evidence. |
| DEP-08 | Deferred migration/biometrics                   | Reopen only on explicit owner instruction; no implicit cutover or device selection.                                                                                                               |

These dependencies do not require another broad discovery questionnaire. Resolve them at their stated engineering/policy/production gates, discussing any requirement that cannot be met before choosing an alternative.

### 13.11 Closure Record

The 48-question closure review is complete: QF-046 uses the explicit owner answer and QF-001 through QF-045 plus QF-047/048 use their recommendations under delegation. No additional product question is required to close this baseline. All original answer fields remain intact for provenance and future revision.

Document checks verify question/answer coverage, decision references and required baseline sections; whitespace/diff checks apply to the documentation change. No application, database, provider or production behavior has been changed or tested by this documentation task.

## 14. Follow-up Questions from the OORG Architecture Review

**Source:** *OORG platform architecture*, December 5, 2026. Page references identify the design that prompted each question. The recommendations apply to our architecture and delivery phases.

**Status:** Reviewed and incorporated. The owner reported completion and referred to the established DAILIO convention in ADR-186: written answers take precedence, and a completed review selects the recommendations for blank fields. All 30 fields were blank at reconciliation. The recommendations, including their deferrals, are effective under delegation and recorded in ADR-190 through ADR-194, section 13 and `CONTEXT.md`. The original answer fields are retained for provenance.

**Scope:** The comparison covers designs that can fit our NestJS modular monolith, PostgreSQL durable tasks, no-code builder, and existing delivery channels. It excludes OORG's paid hosting, infrastructure topology, enterprise deployments, and specialist module roadmap. Section 13's publication, authorization, hosting and migration gates continue to apply.

### Batch 1: Workflow correctness and recovery

Section 13 defines durable waits, retries and publication blockers. These questions address what a run waits for, which paths may end it, and what operators can do when it stops.

**QF-049. Should workflows be able to continue when a matching Business event arrives before the waiting step?**

**Recommended:** Yes, wherever event waits are enabled. Correlate by verified Business, event type/version and declared record or workflow key. Persist eligible early matches for a bounded window, deduplicate redeliveries, and use a declared timeout outcome or review when a match never arrives. Test early, late, duplicate, out-of-order and cross-Business events. *OORG pp. 27–28.*

**Product owner answer:**

**QF-050. Should configurable triggers have safeguards against recursive starts and runaway execution?**

**Recommended:** Yes, before enabling event-driven automation. Validate trigger and child-workflow dependencies at publication and reject automatic recursion. At runtime, track which event and run caused new work, deduplicate starts according to the declared trigger, and bound fan-out and iteration. If a limit is reached, record a reviewable incident and retain completed effects. *OORG pp. 29–30, 36, 112–113.*

**Product owner answer:**

**QF-051. Should publication verify that each path handles the obligations it opens?**

**Recommended:** Yes for obligations declared by supported commands, such as an open attendance session or a pending financial verification. Validate reachable paths and expected command outcomes. Each path must close the obligation through an authorized command or leave an explicit, visible handoff. Handoff keeps unresolved work open and preserves existing publication blockers. *OORG pp. 16–17, 28–29.*

**Product owner answer:**

**QF-052. Should authorized staff have a workflow and job history view for diagnosis and recovery?**

**Recommended:** Yes before the pilot. Start with a Business-scoped run list and step timeline showing state, attempts, wait reason, safe errors, and permitted linked records. Offer the existing permissioned resume, handoff or cancellation actions where eligible, with reasons and audit history. Keep sensitive inputs out of diagnostics and retain completed effect identities. *OORG pp. 28, 30–31, 128.*

**Product owner answer:**

**QF-053. Should a workflow support skipping an optional failed step?**

**Recommended:** Defer skip as a recovery action. Use declared optional branches and the existing resume, handoff and domain cancellation commands. Revisit skip only for a step explicitly marked optional that has no unresolved provider outcome, protected effect, or required downstream result. *OORG pp. 28–31.*

**Product owner answer:**

**QF-054. Should a new workflow be able to start for pre-existing records?**

**Recommended:** Defer bulk workflow backfill until a concrete use case requires it. Require a dry run, explicit scope and authorization, bounded batches, duplicate detection against existing runs and effects, and audited outcomes. Existing authority, publication and migration gates still apply. *OORG pp. 29–30, 32–33.*

**Product owner answer:**

### Batch 2: Builder rules and configuration changes

The baseline already provides typed builder controls, synthetic preview and an atomic publication gate. These choices add ways to explain, review and safely extend configuration.

**QF-055. Should the builder show where a field, rule or action is used and what a draft changes?**

**Recommended:** Yes for the initial builder. Expose supported commands, inputs and required permissions, then reuse the publication dependency graph for an authorized “where used” view. Show a readable diff against the published version and flag references that would break. *OORG pp. 12–16, 42–43.*

**Product owner answer:**

**QF-056. Should reusable test scenarios be required for consequential configuration changes?**

**Recommended:** Yes for new or changed workflows affecting access, attendance, approvals, subscriptions, or payments. Allow saved synthetic cases with expected outcomes, including permission denials and important failure paths. Run them before publication with a controllable test clock and simulated providers. Keep review scoped to affected configuration. *OORG pp. 29, 37, 43, 166–167.*

**Product owner answer:**

**QF-057. Should sensitive configuration changes require approval from a second person?**

**Recommended:** Defer mandatory second-person approval as a general rule so a single-owner Business can publish. Consider an opt-in policy for changes to access, financial rules or customer submissions when a Business has an independent authorized reviewer. Bind approval to the exact draft and rerun the publication gate at execution. *OORG pp. 38, 43–44.*

**Product owner answer:**

**QF-058. Do we need effective-dated rules or general decision tables in the first release?**

**Recommended:** Keep the initial typed conditions and existing domain snapshots. Add date-effective tables when a concrete case needs future-dated rates or thresholds. When introduced, resolve by the relevant Business-local date, reject overlapping ranges for the same rule key, and record the version used. Preserve the starting authority and policy snapshots required by existing contracts. *OORG pp. 33–38, 114, 119.*

**Product owner answer:**

**QF-059. Should a Business be able to review and selectively adopt changes from a newer template?**

**Recommended:** Defer a template-upgrade tool. Keep applied configurations independent. If demand warrants it, retain source template/version provenance and offer an explicit comparison into a new draft, with conflict review and normal publication checks. *OORG pp. 39–45.*

**Product owner answer:**

**QF-060. Should builder complexity have enforceable limits before publication?**

**Recommended:** Yes. Document and test initial bounds on relationship traversal, expression depth, input sizes, workflow branches and iteration, and query work. Warn at authoring time and enforce on the server, with clear validation errors. Set numerical limits using our runtime tests. *OORG pp. 29–30, 35–38, 45.*

**Product owner answer:**

### Batch 3: Identity, permissions and data protection

The baseline defines Google identity, Business-scoped access and private evidence. These choices address sessions and controls around sensitive actions, files and operational access.

**QF-061. Do we need separate controls to revoke one signed-in session or all sessions for a global account?**

**Recommended:** Yes. Keep valid Google sessions reusable across QR entry, with secure browser and mobile storage and revocable application sessions. Where application refresh tokens are used, rotate them and handle reuse with concurrency-safe revocation. Keep global session revocation distinct from Business access changes; preserve eligible run continuation under section 13.5. *OORG pp. 134–136.*

**Product owner answer:**

**QF-062. Should approval rules be able to exclude the initiator from approving their own request?**

**Recommended:** Yes for configurable approval workflows. Make it an explicit rule of the published workflow, enforce it on the server including claim, delegation and reassignment, and flag configurations with no eligible approver. Preserve the independently approved ownership recovery requirement and review any broader mandatory dual-control policy separately. *OORG pp. 26–27, 137.*

**Product owner answer:**

**QF-063. Should uploaded documents be quarantined before use or download?**

**Recommended:** Yes for document formats that require inspection. Enforce file type/content and size checks, keep pending uploads private, and require a supported scan or equivalent validation before exposing downloads or accepting the file as evidence. If the launch stack cannot validate a format, discuss the resulting format restriction before release. *OORG pp. 60, 134, 146–147.*

**Product owner answer:**

**QF-064. Should sensitive fields carry classifications that control masking and redaction across outputs?**

**Recommended:** Yes. Apply declared sensitivity to standard and configurable fields; default conservatively for custom data. Enforce field entitlements across reads, search, calculations, exports, notifications, workflow diagnostics, and audit display. A masked value may appear only where explicitly permitted and cannot be used to infer the original. *OORG pp. 119, 137–141.*

**Product owner answer:**

**QF-065. Do platform staff need a separate support grant to inspect a Business's operational records?**

**Recommended:** Defer operational-data access until a support need is established. Begin with permitted redacted diagnostics. If approved later, require a separate Business-approved, time-bound, revocable and audited read grant with purpose and scope. Representative configuration grants and identity recovery keep their existing authority boundaries. *OORG pp. 136, 141–142, 163.*

**Product owner answer:**

**QF-066. Should endpoints exposed to customers or providers have explicit abuse and resource limits?**

**Recommended:** Yes before pilot. Bound payloads and traffic on public QR continuations, authentication, uploads, and provider callbacks. Combine endpoint-appropriate limits with verified Business or credential scope where available, preserve safe retry behavior for throttled requests, and monitor repeated abuse. Keep approved provider authentication and deduplication requirements. *OORG pp. 132–135, 157–159.*

**Product owner answer:**

### Batch 4: Data movement and integration contracts

The baseline already includes scoped imports and exports, confirmed-payment receipts, and selected integration adapters. These questions refine how those features behave after a request is accepted.

**QF-067. Should imports and exports use resumable jobs with explicit partial-failure handling?**

**Recommended:** Yes for large batches. Keep mapping preview and explicit commit; run imports through typed, authorized commands with scoped row keys and results so retry skips committed rows. Declare atomicity per operation. Recheck authorization when generating and downloading exports and expire generated files. Use approved corrections for posted effects. *OORG pp. 113, 121, 172.*

**Product owner answer:**

**QF-068. Should confirmed receipts have stable display numbers and reproducible issued documents?**

**Recommended:** Yes for payment receipts. Define a Business-scoped numbering policy distinct from platform record IDs. Issue one stable number per receipt and keep the confirmed data and presentation version needed to reproduce it. Correct through linked records and review statutory invoice numbering separately when that capability is scoped. *OORG pp. 111, 114, 119, 128.*

**Product owner answer:**

**QF-069. Should provider connections expose health and recovery information per Business?**

**Recommended:** Yes for adapters with Business-scoped accounts or delivery. Show authorized status, last successful interaction, backlog or failures, and required reconnect/reconciliation actions. Keep shared account details private, record safe correlation references, and use the existing controlled retry and reconciliation rules. *OORG pp. 63, 129–130, 133.*

**Product owner answer:**

**QF-070. Do we need a partner-facing API or outbound webhook subscriptions in the first release?**

**Recommended:** Defer until a named integration requires them. Keep first-party typed contracts and approved provider connections. A later public interface should have revocable scopes, explicit event versions, authorization through typed commands, signed outbound delivery, safe destination validation, and controlled replay. *OORG pp. 129–133.*

**Product owner answer:**

**QF-071. Should notifications respect per-user topic and channel preferences?**

**Recommended:** Begin with user preferences for optional reminders, plus clearly defined mandatory security or transaction notices. Enforce recipient authorization and minimum necessary content at dispatch. Add configurable quiet hours or digests when there is a demonstrated need; keep timely mandatory notices on their approved path. *OORG pp. 61, 125–126.*

**Product owner answer:**

**QF-072. Should we support restoring one Business back into the live platform from a shared backup?**

**Recommended:** Defer live replacement. First prove Business-specific extraction and isolated comparison with dependency, evidence and isolation checks. An eventual live recovery path needs explicit approval and must reconcile newer activity, references, idempotency, global identities and financial history. *OORG pp. 120, 160–161.*

**Product owner answer:**

### Batch 5: Pilot and operational readiness

Section 13 already defines acceptance scenarios, service targets and production gates. These choices define additional evidence and controls for the pilot.

**QF-073. How do we keep older clients, published configurations and running jobs compatible through a release?**

**Recommended:** Define the supported client and contract window before pilot. Check API, event and configuration compatibility in CI against representative published and in-flight versions. Use additive schema changes, resumable backfills and later removal only after supported consumers move off the old shape. Validate a rollback or roll-forward path without undoing business transactions. *OORG pp. 20, 121, 154–157, 165.*

**Product owner answer:**

**QF-074. Should the pilot enable new capabilities by Business with a safe pause control?**

**Recommended:** Yes for new high-impact capabilities. Keep rollout controls independent of permissions and entitlements. A pause can block new starts while permitting eligible continuation, reconciliation and recovery, with audited scope and reason. Keep configuration changes under the existing publication gate. *OORG pp. 154–157, 159.*

**Product owner answer:**

**QF-075. Should background jobs prevent a single Business or large batch from holding up other work?**

**Recommended:** Yes. Use bounded chunks and per-Business concurrency limits with fair claiming. Leave capacity for time-sensitive work such as payments and notifications. Surface waiting/progress states and test a large import alongside normal activity from other businesses. Choose limits from measured PostgreSQL and host behavior. *OORG pp. 30, 113, 157–159.*

**Product owner answer:**

**QF-076. What minimum monitoring and incident handling should exist for the pilot?**

**Recommended:** Correlate API, worker and provider activity with safe IDs. Monitor error rates, queue age, retry exhaustion, provider failures and backup failures. Assign a responder and document containment and recovery for major failures. Use authorized, redacted views and synthetic smoke checks using the available stack. *OORG pp. 30–31, 161–163.*

**Product owner answer:**

**QF-077. Should release checks deliberately simulate failures between a commit and its follow-up effects?**

**Recommended:** Yes. Add repeatable tests for a worker crash before and after commit, duplicate or reordered events, an uncertain payment timeout, and authorization revocation during queued work. Assert that outcomes stay consistent, no cross-Business data leaks, and a failed or uncertain outcome remains visible for authorized recovery. *OORG pp. 165–167.*

**Product owner answer:**

**QF-078. Should there be measurable accessibility and device checks for core operator and customer flows?**

**Recommended:** Yes before the pilot. Check keyboard and screen-reader paths on the web, touch targets and text scaling on mobile, contrast with Business themes, and English/Hindi rendering. Measure initial QR load and common tasks on a representative lower-end Android device and constrained connection. Set thresholds from Phase 1 measurements and pilot goals. *OORG pp. 123–124, 128, 165–166.*

**Product owner answer:**

## 15. Follow-up Questions from the Revised OORG Architecture

**Source:** *OORG platform architecture (2).pdf*, 178 pages. References use the PDF's page numbers. This pass focuses on behavior the revised document makes more explicit and engineering choices that remain open for our baseline. Paid hosting, separate process infrastructure, and the specialist-module catalogue are outside this review.

**Status:** Reviewed and incorporated on 2026-12-08. The owner confirmed the review was complete. All 12 fields were blank at reconciliation, so their recommendations and deferrals apply under the DAILIO file-answer convention. See ADR-195 through ADR-198, section 13 and the `CONTEXT.md` Decision Log. The original answer fields are preserved for provenance.

### Batch 1: Commands, publication and durable execution

**QF-079. Should each protected command declare which entry points can invoke it?**

**Recommended:** Yes for commands exposed to the builder or background runtime. Declare supported entry points such as interactive operator, customer QR, workflow, bulk import or verified provider event. The server derives the actual caller context and checks it independently of actor permission and Business scope. Validate command references before publication and route every allowed caller through the same domain invariants. Include a test for a command allowed on screen but unavailable to imports or workflows. *Revised OORG pp. 12–13, 21.*

**Product owner answer:**

**QF-080. Should the platform hold a proposed action for approval and execute it after approval?**

**Recommended:** Yes for commands that explicitly support pre-execution approval, starting with selected consequential operations. Save the exact intent, input/version and scoped authority with the approval. Bind the approval to that intent and treat changed input as a new request. On execution, revalidate live state and the original scope under the ongoing-run rules, then execute idempotently. Rejection ends the request with its history intact. An approval by itself does not post a payment or override a conflict. *Revised OORG pp. 13, 21–22, 47.*

**Product owner answer:**

**QF-081. Should Businesses be able to add operational stages inside protected lifecycle states?**

**Recommended:** Start with configurable stages for custom records. Defer custom substates or action blocking inside protected domains until a concrete workflow needs them. If introduced, keep authoritative states and transitions under the domain command, let configured rules only narrow supported actions, and enforce them through every entry point. A label or configurable stage cannot mark a payment confirmed or close attendance. *Revised OORG pp. 13, 18, 31.*

**Product owner answer:**

**QF-082. Should events available to the builder be explicitly published contracts?**

**Recommended:** Yes. Declare which Business-scoped events may start or advance a configured workflow and pin those references to compatible event versions. Keep internal events unavailable to the builder. Publish typed, minimal envelopes and use authorized record references for sensitive details. Check consumers in CI and identify affected published definitions before retiring a version. An event's presence does not confer permission to read its records. *Revised OORG pp. 17, 23–24, 103.*

**Product owner answer:**

**QF-083. When can we expire a cached retry response, and what protection survives it?**

**Recommended:** Separate the response replay window from the lifetime of consequential effect deduplication. Size replay retention for client, workflow and provider retry horizons. Preserve durable uniqueness or effect identity for financial postings, receipts and other protected commands as required by their history and recovery policies. An expired response must not make the same effect executable again. Test retry after expiry and isolated restore. Select retention periods during detailed design. *Revised OORG pp. 13, 23–24, 103.*

**Product owner answer:**

**QF-084. Should a worker whose lease expired be prevented from acknowledging or advancing a run?**

**Recommended:** Yes. Tie heartbeats, checkpoint updates and completion to the current PostgreSQL claim attempt; an older attempt cannot advance the run after reclaim. Keep one stable logical effect identity across attempts. If the domain effect committed before acknowledgement, recover its saved result. Reconcile uncertain external effects before another attempt can send them. Cover delayed completion and reclaim while the original worker is still running. *Revised OORG pp. 19, 21, 23–24, 103–104.*

**Product owner answer:**

### Batch 2: Module integration and operational experience

**QF-085. Should we enforce module boundaries and distinguish atomic cross-module operations from asynchronous handoffs?**

**Recommended:** Yes in the NestJS monolith. Define exported contracts and check that modules avoid private imports and undeclared dependency cycles using the existing tooling where practical. Use an explicit orchestration service and one PostgreSQL transaction for effects that must commit together. Use a durable outbox and typed commands for recoverable handoffs. Document the owning module and invariants for representative attendance, subscription and payment flows. *Revised OORG pp. 14–17, 102–103.*

**Product owner answer:**

**QF-086. Should module activation have a readiness check before new work can start?**

**Recommended:** Yes where activation has prerequisites. Validate required modules, configuration, entitlements and any mandatory provider setup. Keep new work unavailable during incomplete activation and expose authorized progress or recovery information. Make setup steps safe to retry and expose the active state only when required setup is ready. Preserve the established dependency, publication and ongoing-work gates for disabling a module. *Revised OORG pp. 15–17.*

**Product owner answer:**

**QF-087. Do we need typed links that explain how one operational record produced or corrected another?**

**Recommended:** Yes for the launch actions that create confirmed receipts, allocations, reversals or corrections. Record the scoped source, target and link purpose inside the owning command transaction. Show authorized links in record history. Keep a record's mutable relationships independent of the historical link. Defer generic line-level quantity lineage until fulfillment or stock requires it. *Revised OORG pp. 14–15, 108, 112.*

**Product owner answer:**

**QF-088. How should a composed view behave when one module's summary is stale or unavailable?**

**Recommended:** Compose named module queries behind server-side authorization. Start with scoped PostgreSQL reads and add derived projections only where justified by measured need. Where a projection exists, report known lag or partial availability, recheck current authorization before returning results, and use authoritative state for consequential decisions. A missing balance or unknown payment state must stay unknown. *Revised OORG pp. 102–104, 111–112.*

**Product owner answer:**

**QF-089. Should the server tell mobile and QR clients what actions they can currently attempt on a record?**

**Recommended:** Yes for configurable detail views. Return permitted action identifiers, input schemas and privacy-safe reasons for visible actions currently blocked by state or pending work. Tie the result to the record and configuration versions, and refresh it on conflict. Reauthorize and revalidate each submitted command. Keep inaccessible actions and hidden dependencies out of the response. *Revised OORG pp. 13, 111–112.*

**Product owner answer:**

**QF-090. Do we need reusable proof verification for configurable actions beyond attendance?**

**Recommended:** Defer a general proof engine. Share only the private media and verification primitives needed for approved launch flows. If a later use case needs a short-lived verification challenge, bind it to the Business, actor or intended recipient, record and action; limit attempts and consume it according to its defined use. Preserve attendance's existing per-punch policy and treat permanent navigation QR codes as entry points. *Revised OORG pp. 43–44.*

**Product owner answer:**
