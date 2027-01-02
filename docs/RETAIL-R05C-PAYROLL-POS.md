# R05C — 2027-01-02

- Bảng lương: remove duplicate advance action and monthly advance listing; preserve advance amounts and net pay calculations, dedicated Ứng lương route and add/delete operations.
- POS customer selector: four cards per row at desktop widths >=1024px, two at narrower widths; retains customer search, selection, debt display and pagination. Shared / and /v2 and PWA.
- Production baseline: 927a0c19cb9253c315ed528f3a9860adb1014c4b, deployment 8f440bdf-a5a5-41cd-98ae-7c563e69ad7b, tree 28a94112a17ec80e98bdbb1e09bc1a3dc2d907b0.
- Fixture build PASS; 142/142 Node tests and 86/86 Chromium scenarios PASS (including 24 new checks across 320, 390, 768, 1024, 1280, 1920 pixels, both entry paths). Real account/device NOT_RUN.
- No DB/data change. WAIT Owner deployment approval.
