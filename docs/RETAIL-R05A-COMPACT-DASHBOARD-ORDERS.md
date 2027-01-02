# Retail R05A — fixed revenue chart and Orders workbench
Base live commit: 8eb57b27c0d6e4f3d4a9ef476f9e1b581714d810, tree efc2cac1f7a1b15aeec1ca71eec8f8131a8ac3c9. Canonical deployment 429505b6-9ebf-4f5a-961d-67f2b4d8c754.

- Revenue chart has fixed 242px desktop / 200px mobile plot, stable card geometry on day/weekday and all date periods, more compact dashboard spacing, resize without new queries. Narrow plots scroll horizontally.
- Orders: toolbar code search, sales entry, desktop left filter rail (existing date presets/customer/status), paginated table right, footer first/previous/next/last, clearly labeled active-order subtotal for the current page only. Mobile keeps cards with collapsible filters. Code search runs server-side with literal wildcard escaping and same count/recovery filters. No changes to order mutations, database, existing business rules or identities.
- QA: 136/136 Node; fixture build; 22/22 Chromium scenarios across root and /v2, 320/390/1024/1280/1920; chart and card height assertions across periods/groups and viewport change, mobile filters, search hit/miss, page controls, regression of edit returns and unsuccessful save. No real records accessed.
- Candidate, not deployed until Louis approves.
