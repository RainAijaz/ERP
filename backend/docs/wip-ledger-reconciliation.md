# WIP availability after a route change

Stock Transfer Out, production hand-offs, department physical counts and WIP reports must use the signed
movement ledger for the same branch, SKU, department and stock state. The balance
table is derived data. Its excess must not become transferable stock.

The transfer form now shows Source stage and Available now. A saved voucher's
quantity is not its historical available balance. The current source department
is displayed even when the voucher is already received and cannot be edited.

## P100 investigation

The observed report totals are 328 dozen Printed and 324.5 dozen Upper completed
across branches. Their 3.5 dozen difference does not by itself establish branch
availability. The live Printing ledger at branch 207 showed 49.5 dozen after
Embroidery consumption, the 23 dozen Printing dispatch and 20 dozen Upper
completion. Transfer 1371 records 46 dozen against Embroidery; 1430 records 23
dozen against Printing. Investigate the former alongside its receipt and Upper
completion. Do not automatically rewrite it using the latest BOM.

The old transfer screen displayed 93.5 dozen. Its client recalculates that number
from the cached pool even in read-only mode; it is not proof that the displayed
number is just a historical snapshot. The observed difference from the ledger is
44 dozen. A live audit is required to determine its exact history.

## Read-only audit

From backend, with the intended ERP database configuration:

    node src/scripts/reconcile-wip-ledger-cache.js --sku-id=1631 --branch-id=2

Check the database's SKU and branch IDs before use. The command reports signed
ledger entries, cached balances, route versions and dispatch/receipt links.
Without --apply-cache its transaction is explicitly read-only.

## Cache-only maintenance

After reviewing the audit, an active administrator can rebuild one derived pool:

    node src/scripts/reconcile-wip-ledger-cache.js --sku-id=1631 --branch-id=2 --dept-id=57 --stock-state=ON_HAND --actor-id=ADMIN_ID --expect=PREVIEW_FINGERPRINT --apply-cache

The actor is checked against the database role's is_admin flag. The transaction
locks the pool, rejects a stale preview or missing/negative ledger history,
updates only the derived cache, and records before/after values and source
ledger IDs in activity_log. Repeating it with a fresh, unchanged preview is a
no-op. Vouchers, ledger movements, finished stock and GL are not rewritten.

This command cannot repair a wrong source department. Correct historical
dispatch/receipt/production movements together only after the audit establishes
their intended route and cost. Preserve the original voucher references and use
the application's approved correction process. In particular, do not run the
older repair-stranded-wip-stage-balance command on P100: its latest-route,
same-branch completion subtraction does not account for these transfers.

## Verification

The isolated PostgreSQL test covers the 93.5/49.5 discrepancy, branch/stage/transit
separation, cross-branch dispatch/receipt/reversal, competing dispatches,
administrator and restricted maintenance, stale previews, missing/negative
history, invalid filters, database failure and template compilation. No production
database is used by CI.
