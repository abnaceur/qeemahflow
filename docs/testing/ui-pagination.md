# UI and collection pagination

Updated 10 September 2026.

## Experience

Shared collection controls provide search, record counts, 5/10/25/50 items per page, first/previous/numbered/next/last navigation, disabled boundaries, and empty-search feedback. Changing the case or a collection's external filter resets pagination. Page selection is clamped when records are removed.

Dark remains the default; the same controls support light mode and Arabic/RTL. Shared styling improves panel spacing, form focus indicators, table headers, row hover feedback, and mobile scrolling. Tables scroll within their container instead of expanding the entire page.

## Coverage

- Company and CB workspaces: entities, shared cases, evidence requirements, document versions, extracted fields, validation findings, scenarios, engagements, queries and responses, certificates, and activity.
- Operational workflows: spreadsheet rows and import errors, review snapshots, calculations, workspaces, members, invitations, notifications, processing jobs, deletion requests, certificate verification, support grants, scenario results, and regulatory resources.
- Administration: organisations, audit events, processing jobs, support requests, and administrators.
- Published and reviewed certifying-body directories.

Short navigation menus, select options, and fixed formula/approval summaries remain intact rather than being treated as record collections.

Collections returned as complete arrays use client-side pagination. Cursor-backed collections additionally expose **Load more records**, and their counts explicitly describe loaded records rather than implying a total database count. Admin audit filters are retained when fetching additional batches. Case activity accepts an optional UUID cursor and returns up to 200 older events per request. Notifications use deterministic creation-time/ID ordering.

Spreadsheet inspection no longer truncates the view to 25 rows or the error list to 30 entries.

## Browser regression coverage

`tests/e2e/pagination.spec.ts` exercises a synthetic 61-field spreadsheet, page-size changes, last-page boundaries, searching beyond the first page, empty results, light-mode accessibility, mobile overflow, activity cursors, and mocked multi-batch admin audit pagination with retained filters. The directory regression checks all 25 entries through pagination and search.

Screenshots: `pagination-desktop-dark.png`, `pagination-mobile-light.png`, `pagination-mobile-ar.png`, and `pagination-admin.png` in this directory. These use synthetic test data.

Verified against the rebuilt local Docker deployment: type checks for all six packages, ESLint, 31 unit tests, and all 17 end-to-end tests passed. A separate mobile Arabic check verified translated pagination labels and no page-width overflow at 390px. The first browser run encountered a transient socket reset on a read-only activity request; the complete rerun passed without adding retries or weakening assertions.
