# Student device access

Student accounts include two trusted browser devices. A browser enrolls automatically in an available slot only after proving possession of its device key. Once both slots are occupied, a new browser creates a pending administrator request instead of receiving access.

The administrator chooses the active device to replace. Approval revokes only that device and its sessions, then trusts the requested browser. The other device stays authorized and signed in. A changed key for an existing browser identity must replace that same identity. Foreign, inactive, or missing replacement targets are rejected; the previous approve-second endpoint rejects requests and cannot add capacity.

Registration and approval lock the account row and retain the database's existing capacity triggers and two-device ceiling. Concurrent browsers recheck available slots under the lock. Existing challenge/signature verification and administrator authorization remain in place. Devices are browser identities, so different browsers or cleared browser storage can require another slot.

Migration 2440000000000 sets the default allowance to two and updates existing student accounts with allowance one. It neither revokes existing devices nor changes instructor/admin authentication. Run migrations before starting the new backend. Its down migration restores the old default without removing legitimately authorized second devices; existing allowances remain two.

Validation: backend unit/security suite, backend build, migration ledger, frontend type checking and production build, changed-file lint (backend has existing warnings), and admin replacement plus account-deletion browser contracts across all five Playwright configurations. The GitHub full-stack database contract on the PR must validate the new database migration; no production database was modified during preparation.
