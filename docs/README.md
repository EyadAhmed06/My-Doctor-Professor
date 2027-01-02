# Project Documentation

This folder is the canonical home for project documentation.

## Start here

**[AI handoff](AI_HANDOFF.md)** is the only current status document: branch, deployed commit, feature status, decisions, open work and release procedure.

### Canonical project documents

- [Product definition](PRODUCT_DEFINITION.md)
- [Complete backend specification](COMPLETE_BACKEND_SPEC.md)
- [Canonical implemented API specification](API_SPECIFICATION.md)
- [Legacy API specification — Part 1](API_SPECIFICATION_PART_1.md)
- [Implementation roadmap](IMPLEMENTATION_ROADMAP.md)
- [Action plan](ACTION_PLAN.md)
- [Backend validation plan](BACKEND_VALIDATION_PLAN.md)
- [Full backend audit and release gate](FULL_BACKEND_AUDIT.md)

### Setup and navigation

- [Start here — specification](START_HERE_SPECIFICATION.md)
- [Documentation index](DOCUMENTATION_INDEX.md)
- [Quick start](QUICK_START.md)
- [Setup guide](SETUP_GUIDE.md)
- [Backend setup](backend-setup.md)
- [Operations, backup, and rollback runbook](OPERATIONS_RUNBOOK.md)
- [Frontend setup](frontend-setup.md)
- [Repository overview](../README.md)

### Historical status and delivery records

These are kept for reference and do not describe the current project.

- [Backend implementation status](backend-implementation-status.md)
- [Status](STATUS.md)
- [Implementation summary](IMPLEMENTATION_SUMMARY.md)
- [Delivery summary](DELIVERY_SUMMARY.md)
- [README specification](README_SPECIFICATION.md)
- [Legacy user stories](user-stories-legacy.md)

## Documentation rules

- Keep the repository-root `README.md` as the conventional GitHub entry point.
- Put all additional Markdown specifications, decisions, workflows, API contracts, and implementation notes in this folder.
- PostgreSQL schemas and executable migrations remain under `backend/database`; they are implementation artifacts, not documentation.
- Source-code-local README files should exist only when a tool or isolated package genuinely requires one.
