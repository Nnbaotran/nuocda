# Nước đá V2 — R03, hai cột khách trong Bán hàng
Base: main 05e524c3f3d1ffb2e67f0c42def8a4bb708a1c75.
Owner requested two columns in Bán hàng. View #/ban-hang has V2-scoped two equal columns on phone, tablet and desktop. Names wrap, phones remain legible, outstanding balance kept visible, no changes to filtering, pagination, customer selection or POS. No production DB interaction; root layout remains unchanged.
Files: src/modules/orders/pos-view.js and public/assets/retail.css. QA fixture build 128/128 Node tests; Chromium at 320/390/820/1440 confirms two columns, debt, search, click to POS, no horizontal overflow and root one column. No production deploy until owner approval.
