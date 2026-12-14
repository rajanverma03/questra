# QUESTRA — Role & Permission Matrix

QUESTRA preserves six approved product roles with strict separation between global platform roles (`UserRoleAssignment`: `SUPER_ADMIN`, `PLATFORM_ADMIN`), organization-scoped roles (`CompanyMembership`: `COMPANY_OWNER`, `COMPANY_MANAGER`), competition-scoped assignments (`CompetitionJudgeAssignment`: `JUDGE`), and default verified-user capability (`PARTICIPANT`).

| Action / Capability | Super Admin | Platform Admin | Company Owner | Company Manager | Judge | Participant |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Grant / Revoke Platform Roles | Yes | No | No | No | No | No |
| Approve / Reject Ownership Recovery | Yes | No | No | No | No | No |
| Initiate Ownership Recovery | Yes | Yes | No | No | No | No |
| Review Company Verification (COI-checked) | Yes | Yes | No | No | No | No |
| Publish / Retract Approved Results | Yes | Yes | No | No | No | No |
| Execute Approved Competition Cancellation | Yes | Yes | No | No | No | No |
| Moderate Reports & Support Tickets | Yes | Yes | No | No | No | No |
| Invite / Manage Company Members | No | No | Yes (own org) | No | No | No |
| Approve Results & Authorize/Execute Payouts | No | No | Yes (own org) | No | No | No |
| Request Competition Cancellation | No | No | Yes (own org) | No | No | No |
| Create/Edit/Publish Competitions & Criteria | No | No | Yes (own org) | Yes (own org) | No | No |
| Assign Judges (COI-checked) | No | No | Yes (own org) | Yes (own org) | No | No |
| Score Assigned Submissions & Private Notes | No | No | No | No | Yes (assigned) | No |
| Register, Submit, Appeal, View Own Payouts | Yes | Yes | Yes | Yes | Yes | Yes |
