const { parseCookies, setCookie } = require("../utils/cookies");

const translations = {
  en: {
    sfg_cost_pending: "Cost pending (0)",
    sfg_transfer_cost_invalid: "The SFG transfer cost is invalid. Review the dispatch valuation before receiving it.",
    sfg_transfer_cost_missing: "This SFG has no usable stock cost. For a new negative-stock transfer, add an approved BOM with material and labour rates. If stock is already on hand without a value, reconcile its production/opening stock cost first.",
    sfg_bom_cost_incomplete: "The approved SFG BOM cost is incomplete. Check material rates, labour rates, unit conversions and component SFG BOMs before transferring it.",
    stock_value_adjustment: "Stock value adjustment (quantity unchanged)",
    valuation_reconciliation: "Reconcile historical SFG transfer valuation",
    valuation_preview_changed: "Stock records changed since the preview. Generate and review a fresh valuation preview.",
    valuation_unresolved: "Some stock costs or production links are unresolved. Review the valuation preview before applying corrections.",
    valuation_reconciled: "Historical stock valuation has been reconciled. Quantities are unchanged.",

    // --- USERS MODULE ---
    add_user: "Add User",
    edit_user: "Edit User",
    manage_system_access: "Manage system access",
    back_to_users: "Back to users",
    leave_blank_keep: "(Set new password (leave blank to keep current))",
    select_role: "Select Role",
    assigned_branches: "Assigned Branches",
    branch_access_hint: "User can only access data for assigned branches.",
    is_active_user: "Is Active User",
    role: "Role",
    email: "Email",
    selected: "Selected",

    // --- ROLES MODULE ---
    add_role: "Add Role",
    manage_user_roles: "Manage user roles",
    back_to_roles: "Back to roles",
    role_name: "Role Name",
    description: "Description",

    // --- PERMISSIONS MODULE ---
    configure_access_rights: "Configure access rights",
    user_overrides: "User Overrides",
    select_user: "Select User",
    module: "Module",
    screen: "Screen",
    navigate: "Navigate",
    navigation: "Navigation",
    report_table_view: "Table view",
    dashboard_more_metrics: "More metrics",
  dashboard_business_overview: "Business Overview",
  dashboard_sections: "Sections",
    dashboard_fewer_metrics: "Fewer metrics",
    menu: "Menu",
    toggle_theme: "Switch light or dark appearance",
    voucher: "Voucher",
    report: "Report",
    view: "View",
    create: "Create",
    delete: "Delete",
    remove: "Remove",
    approve: "Approve",
    post: "Post",
    approval_settings: "Approval Settings",
    approval_rules: "Approval Rules",
    inventory_negative_stock_overrides:
      "Inventory Settings: Negative Stock Controlled Overrides",
    inventory_negative_stock_overrides_help:
      "Assign voucher-specific negative-stock bypass access to selected roles or users. This does not bypass create/edit/delete approval policies.",
    search_role_overrides: "Search roles...",
    search_user_overrides: "Search users...",
    no_roles_available: "No active roles found.",
    no_users_available: "No active users found.",
    inventory_negative_stock_no_vouchers:
      "No inventory voucher types are available for negative-stock override settings.",
    requires_approval: "Requires Approval",
    approval_submitted:
      "Approval request submitted. Changes will apply after approval.",
    approval_sent:
      "Change request sent for approval. It will be applied once reviewed.",
    approval_sent_negative_stock:
      "Insufficient stock would make inventory negative. Voucher has been submitted for Administrator approval.",
    pending_voucher_draft_saved:
      "Changes saved on the pending voucher. It still needs approval from the Approvals page before it posts.",
    notice: "Notice",
    approval_approved: "Approval request approved.",
    approval_rejected: "Approval request rejected.",
    approval_request_updated: "Approval request updated.",
    approval_request_updated_detail:
      "Your pending approval request was updated: {summary}",
    approval_no_changes: "No changes found in approval request.",
    approval_edit_failed: "Unable to update approval request.",
    approval_edit_invalid_payload: "Invalid approval edit payload.",
    approval_edit_invalid_rate_selection: "Invalid rate row selection.",
    approval_edit_empty_rate_selection: "At least one rate row must remain.",
    approval_rate_selection_cancelled:
      "Approval request cancelled because all rate rows were removed.",
    approval_edit_no_fields: "No editable fields found in this request.",
    approval_edit_delete_not_allowed: "Delete requests cannot be edited.",
    approval_request_not_found:
      "Approval request not found or already decided.",
    approval_apply_failed:
      "Approval applied, but change could not be executed.",
    approval_preview_unavailable:
      "Preview could not be loaded. Please refresh the page and try again.",
    approval_generic_preview_note:
      "Detailed form preview is not available for this request. The submitted values are shown below.",
    approval_preview_empty: "This request carries no stored values.",
    approval_preview_rows_truncated: "Showing first {shown} of {total} rows.",
    approval_updates:
      "Since your last login: {approved} approved, {rejected} rejected.",
    approval_approved_detail: "Your approval request was approved: {summary}",
    approval_rejected_detail: "Your approval request was rejected: {summary}",
    permission_denied: "Permission denied.",
    error_invalid_id: "Invalid ID.",
    error_not_found: "Record not found.",
    override_mode_active: "Override mode active",
    user_overrides_hint:
      "User-only changes apply to this user only (role permissions still apply unless overridden).",
    role_changes_global_hint:
      "Role permissions apply to all users assigned to this role.",
    save_permissions: "Save Permissions",
    search_permissions: "Search permissions...",
    expand_all: "Expand all",
    collapse_all: "Collapse all",
    scope_missing: "Scope missing in registry",
    select_target_to_configure: "Select a target to configure.",
    select_user_to_configure: "Select a user to configure permissions.",
    select_role_to_configure: "Select a role to configure permissions.",
    choose_role_above: "Choose a role above to view and update permissions.",
    choose_role_or_user_above:
      "Choose a role or user above to configure permissions.",
    back_to_branches: "Back to branches",
    edit_branch: "Edit Branch",
    branch_code: "Branch Code",
    unique_identifier_hint: "Short unique code for this branch (e.g. LHR01)",
    branch_name: "Branch Name",
    city: "City",
    is_active: "Is Active",
    active_branch_hint:
      "Inactive branches are hidden from selection and cannot be used for new transactions.",
    save_changes: "Save Changes",
    manage_company_locations: "Manage branch locations and availability",
    add_new_branch: "Add Branch",
    code: "Code",
    no_records_found: "No records found.",
    no_navigate_access_message:
      "Records are hidden because you don't have navigation access.",
    // --- BRAND & AUTH ---
    brand: "INOVEX CORE",
    erp_system_copyright: "ERP System \u00a9 2026",
    dashboard: "Dashboard",
    welcome: "Welcome back. Select a module from the navigation to begin.",
    branch: "Branch",
    branch_changed_reload_confirm:
      "Branch changed in another tab. Reload this page with the new branch context? Unsaved changes will be lost.",
    signed_in_as: "Signed in as",
    logout: "Logout",
    sign_in: "Sign in",
    use_credentials: "Use your ERP credentials to continue.",
    username: "Username",
    password: "Password",
    login: "Login",
    incorrect_credentials: "Incorrect username or password. Try again.",
    user_inactive: "User is inactive. Contact admin.",
    login_failed: "Login failed. Please try again.",

    // --- MODULES ---
    administration: "Administration",
    setup: "Setup",
    security: "Security",
    branches: "Branches",
    users: "Users",
    roles: "Roles",
    permissions: "Permissions",
    approvals: "Approvals", // Renamed from "Pending Approvals" to be generic
    pending_approvals: "Pending Approvals",
    audit_logs: "Activity Log",
    master_data: "Master Data",
    accounts_parties: "Accounts & Parties",
    accounts: "Accounts",
    parties: "Parties",
    products: "Products",
    basic_information: "Basic Information",
    hr_payroll: "HR & Payroll",
    financial: "Financial",
    purchase: "Purchase",
    production: "Production",
    inventory: "Inventory",
    outward_returnable: "Outward & Returnables",
    assets: "Assets",
    asset: "Asset",
    consumable: "Consumable / Indirect Material",
    asset_master: "Asset Master",
    asset_types: "Asset Types",
    returnable_assets: "Returnable Assets",
    sales: "Sales",
    master_data_import: "Import Data",
    master_data_import_description:
      "Upload Excel sheets, run a dry-run validation, then apply changes safely in one transaction.",
    import_admin_mode: "Admin apply mode",
    import_non_admin_mode: "Approval submit mode",
    import_upload_file: "Upload Excel Workbook",
    import_excel_file: "Excel File",
    import_last_file: "Last selected file",
    import_targets: "Import Targets",
    import_target_basic_master_data: "Basic Master Data",
    import_target_basic_master_data_desc:
      "Units, Sizes, Colors, Grades, Groups, Cities, Departments, and UOM conversions.",
    import_target_account_groups_desc:
      "Account groups import with account type, optional code, and active status.",
    import_target_accounts_desc:
      "Chart of accounts import with branch mapping and posting class resolution.",
    import_target_parties_desc:
      "Customer/supplier party import with city, group, and branch mapping.",
    import_target_products_desc:
      "Item import for RM/SFG/FG with product-group, subgroup, and base-unit mapping.",
    import_target_skus_desc:
      "SKU import for FG/SFG variants with dimension matching and sale-rate updates.",
    import_dry_run: "Run Dry-Run",
    import_apply_changes: "Apply Import",
    import_submit_for_approval: "Submit For Approval",
    import_non_admin_submit_notice:
      "Non-admin users cannot apply directly. This will be submitted for approval.",
    import_preview_summary: "Dry-Run Summary",
    import_rows_read: "Rows Read",
    import_rows_planned: "Rows Planned",
    import_create_update: "Create + Update",
    import_errors: "Errors",
    import_target: "Target",
    import_create: "Create",
    import_update: "Update",
    import_skip: "Skip",
    import_skip_reasons: "Skip Reasons",
    import_required_columns: "Required columns",
    import_optional_columns: "Optional columns",
    import_validation_errors: "Validation Errors",
    import_entity_units: "Units",
    import_entity_sizes: "Sizes",
    import_entity_colors: "Colors",
    import_entity_grades: "Grades",
    import_entity_packing_types: "Packing Types",
    import_entity_cities: "Cities",
    import_entity_product_groups: "Product Groups",
    import_entity_product_subgroups: "Product Subgroups",
    import_entity_product_types: "Product Categories",
    import_entity_sales_discount_policies: "Sales Discount Policies",
    import_entity_party_groups: "Party Groups",
    import_entity_departments: "Departments",
    import_entity_uom_conversions: "UOM Conversions",
    import_entity_account_groups: "Account Groups",
    import_entity_accounts: "Accounts",
    import_entity_parties: "Parties",
    import_entity_products: "Products",
    import_entity_skus: "SKUs",
    import_file_too_large:
      "The selected file is too large. Maximum size is 20MB.",
    import_file_required: "Please select an Excel file.",
    import_fix_errors_first:
      "Please resolve all dry-run validation errors before applying import.",
    import_apply_success: "Master data import completed successfully.",
    sheet: "Sheet",
    error: "Error",

    // --- COMMON LABELS ---
    add: "Add",
    list: "List",
    show: "Show",
    rows: "Rows",
    status: "Status",
    type: "Type",
    search: "Search",
    search_results_limited:
      "Showing first {shown} of {total} results. Type more to narrow down.",
    all: "All",
    dozens: "Dozens",
    unit_pair: "Pair",
    unit_dozen: "Dozen",
    others: "Others",
    none: "NONE",
    not_applicable: "N/A",
    active: "Active",
    inactive: "Inactive",
    sr_no: "Sr.No",
    actions: "Actions",
    no_entries: "No entries yet.",
    yes: "Yes",
    no: "No",
    edit: "Edit",
    activate: "Activate",
    deactivate: "Deactivate",
    permanent_delete: "Permanent Delete",
    confirm: "Confirm",
    are_you_sure: "Are you sure?",
    continue: "Continue",
    cancel: "Cancel",
    save: "Save",
    audit: "Audit",
    created: "Created",
    updated: "Updated",
    bill_number: "Bill Number",
    enter_details_save: "Enter details and save.",
    showing: "Showing",
    to: "to",
    of: "of",
    entries: "entries",
    list_truncated_notice:
      "Showing latest {limit} rows for speed. Apply filters to narrow results.",
    download: "Download",
    print: "Print",
    enter: "Enter",
    filters: "Filters",
    apply: "Apply",
    clear: "Clear",
    include: "Include",
    exclude: "Exclude",
    replace_with: "Replace With",
    select: "Select",
    load: "Load",
    voucher_no: "Voucher No",
    transfer_out: "Transfer Out",
    transfer_in: "Transfer In",
    in_transit: "In Transit",
    max: "Max",
    qty_in_transit: "Qty In Transit",
    days_in_transit: "Days In Transit",
    stock_transfer: "Stock Transfer",
    stock_transfer_out: "Stock Transfer Out",
    stock_transfer_in: "Stock Transfer In",
    stock_transfer_out_voucher: "Stock Transfer Out Voucher",
    stock_transfer_out_received_locked: "This stock transfer has already been received. The outgoing voucher cannot be edited or deleted while its receipt is active.",
    stock_transfer_in_voucher: "Stock Transfer In Voucher",
    transfer_ref_no: "Transfer Ref No",
    source_branch: "Source Branch",
    destination_branch: "Destination Branch",
    destination_branch_required: "Destination branch is required.",
    bill_book_no_required: "Bill Book No is required.",
    transfer_reference_required: "Transfer reference is required.",
    select_transfer_reference: "Select Transfer Reference",
    transfer_reason: "Transfer Reason",
    transfer_reason_rebalancing: "Rebalancing",
    transfer_reason_demand: "Demand",
    transfer_reason_return: "Return",
    transfer_reason_other: "Other",
    transporter_name: "Transporter Name",
    available_qty: "Available Qty",
    rgp_negative_stock_needs_approval:
      "Exceeds stock — needs approval, stock will go negative",
    qty: "Qty",
    delivery_qty: "Delivery Qty",
    transfer_qty: "Transfer Qty",
    expected_qty: "Expected Qty",
    received_qty: "Received Qty",
    received_qty_required: "Received quantity is required.",
    rejected_qty: "Rejected Qty",
    variance_qty: "Variance Qty",
    variance_reason: "Variance Reason",
    variance_reason_required: "Variance reason is required.",
    received_by_user_name: "Received By",
    received_date_time: "Received Date",
    bill_book_no: "Bill Book No",
    reference_no: "Reference No",
    labour: "Labour",
    as_on: "As On",
    order_by: "Order By",
    report_type: "Report Type",
    purchase_type: "Purchase Type",
    cash_account: "Cash Account",
    bank_account: "Bank Account",
    journal_type: "Journal Type",
    select_account_name: "Select Account Name",
    enter_code: "Enter Code",
    note: "Note",
    enter_note: "Enter A Note",
    voucher_deleted_read_only: "This voucher is deleted and is now read-only.",
    prev: "Prev",
    next: "Next",
    new: "New",
    back_to_list: "Back to list",
    date: "Date",
    time: "Time",
    date_range: "Date Range",
    select_date_range: "Select Date Range",
    invalid_date_range: "Invalid date range.",
    open_date_range_picker: "Open date range picker",
    weekday_sun_short: "Su",
    weekday_mon_short: "Mo",
    weekday_tue_short: "Tu",
    weekday_wed_short: "We",
    weekday_thu_short: "Th",
    weekday_fri_short: "Fr",
    weekday_sat_short: "Sa",
    date_filters_auto_corrected:
      "Some date filters were invalid and have been reset.",
    previous_balance: "Previous Balance",
    opening_balance: "Opening Balance",
    closing_balance: "Closing Balance",
    total: "Total",
    grand_total: "Grand Total",
    summary: "Summary",
    details: "Details",
    book_number: "Book Number",
    remarks: "Remarks",
    vouchers_label: "Vouchers",
    items_label: "Items",
    parties_label: "Parties",
    group_header: "Group Header",
    line_item: "Line Item",
    subtotal: "Subtotal",
    summary_row: "Summary Row",
    action: "Action",
    submitted_for_approval: "Submitted For Approval",
    deletion_requested: "Deletion Requested",
    // Activity Log: read-only report access and edits to a queued request.
    viewed: "Opened",
    loaded: "Loaded",
    pending_approval_updated: "Pending Approval Updated",
    report_filters: "Report Filters",
    entity: "Entity",
    entity_type: "Entity Type",
    voucher_summary: "Voucher Summary",
    transaction_details: "Transaction Details",
    line_items: "Line Items",
    buyer_type: "Buyer Type",
    technical_details: "Technical Details (Advanced)",
    change_summary: "Change Summary",
    view_voucher: "Open Voucher",
    line_count: "Line Count",
    total_amount: "Total Amount",
    raw_request_data: "Raw Request Data",
    show_raw_data: "Show raw data",
    all_branches: "All branches",
    audit_context_details: "Audit Context Details",
    saving: "Saving...",
    load_failed: "Failed to load content.",
    error_saving: "Error saving.",
    error_generic: "Error.",
    review_and_fix: "Please review and resolve the issues below.",
    error_record_in_use:
      "This record is being used in other ERP areas and cannot be deleted.",
    error_duplicate_record: "A record with the same details already exists.",
    error_invalid_value: "One or more values are invalid.",
    error_due_date_must_be_after_voucher:
      "Payment due date must be after voucher date.",
    error_advance_amount_exceeds_final:
      "Advanced received amount cannot exceed final amount.",
    error_sales_order_requires_credit_sale:
      "Sales order reference requires credit sale.",
    error_single_sales_order_only:
      "Please select lines from only one sales order.",
    error_sales_order_not_found: "Selected sales order was not found.",
    error_no_open_sales_order_lines:
      "No open sales order lines found for the selected customer.",
    error_line_sale_and_return_conflict:
      "A line cannot have both sale and return quantity together.",
    error_line_sale_or_return_required:
      "Each line requires either sale quantity or return quantity.",
    error_line_pair_rate_required: "Pair rate must be greater than zero.",
    error_line_discount_must_be_less_than_rate:
      "Pair discount must be less than pair rate.",
    error_line_sales_order_line_required:
      "Sales order line is required for this row.",
    error_line_return_not_allowed_from_so:
      "Return quantity is not allowed in sales order linked rows.",
    error_line_sales_order_source_invalid:
      "Selected sales order line is invalid.",
    error_line_sales_order_qty_exceeds_open:
      "Delivered quantity exceeds open quantity in selected sales order line.",
    error_cash_received_must_equal_final:
      "Amount received must equal final amount for cash sale.",
    ok: "OK",
    unexpected_response: "Unexpected response",
    network_error: "Network error. Please try again.",

    // --- SKU & MATRIX SPECIFIC ---
    skus: "SKUs",
    skus_description: "Maintain SKU variants and pricing.",
    check_availability: "Check Availability",
    no_new_combinations: "All selected combinations already exist.",
    new_combinations_found: "new combinations found.",
    sale_rate: "Sale Rate",
    sku_code: "SKU Code",
    barcode: "Barcode",
    size: "Size",
    color: "Color",
    grade: "Grade",
    grade_rank: "Grade Rank",
    packing_type: "Packing Type",
    article: "Article",
    rates: "Rates",

    // --- APPROVALS & STATUSES ---
    pending: "Pending",
    closed: "Closed",
    complete: "Complete",
    approved: "Approved",
    rejected: "Rejected",
    unknown: "Unknown",
    requester: "Requester",
    old_rate: "Old Rate",
    new_rate: "New Rate",
    approve: "Approve",
    reject: "Reject",
    rate_change_submitted: "Rate change submitted for approval.",
    request_approved: "Request approved.",
    request_rejected: "Request rejected.",

    // --- ERRORS & MESSAGES ---
    saved_successfully: "Saved successfully.",
    error_required_fields: "Please fill all required fields.",
    error_cash_voucher_single_direction:
      "Cash voucher must be single-direction: use either receipt or payment.",
    error_unable_save:
      "Unable to save. Check for duplicate values or invalid data.",
    error_immutable_field:
      "Cannot edit physical variant properties. Create a new SKU instead.",
    error_update_status: "Unable to update status. This item may be in use.",
    error_delete: "Unable to delete. This item may be in use.",
    error_duplicate_code: "Code already exists.",
    error_duplicate_name:
      "Request could not be approved because the name already exists.",
    error_pair_uom_missing:
      "PAIR UOM is missing. Run the latest database migration.",
    error_production_base_unit_pair:
      "Finished and Semi-Finished articles must use PAIR as base unit.",

    // --- EXISTING KEYS (Preserved) ---
    units: "Units",
    groups: "Groups",
    party_groups: "Party Groups",
    account_groups: "Account Groups",
    account_type: "Account Type",
    account_group: "Account Group",
    posting_class: "Posting Class",
    help_posting_class:
      "Optional classification used for posting behavior (for example, Bank). Leave blank for normal accounts.",
    account_code: "Account Code",
    account_name: "Account Name",
    contra_account: "Contra Account",
    lock_posting: "Lock Posting",
    party_type: "Party Type",
    party_group: "Party Group",
    party_code: "Party Code",
    party_name: "Party Name",
    address: "Address",
    phone_primary: "Phone (Primary)",
    phone_secondary: "Phone (Secondary)",
    phone_1: "Phone 1",
    phone_2: "Phone 2",
    city: "City",
    customer: "Customer",
    supplier: "Supplier",
    other_party: "Other",
    // Returnable gate passes go to repair vendors and to parties we do not trade
    // with at all, so this label is deliberately not "Vendor".
    vendor_party: "Sent To",
    select_vendor: "Select Party",
    supplier_type: "Supplier Type",
    supplier_type_help: "Supplier groups maintained in Party master data.",
    invalid_supplier_type_selection: "Supplier Type is invalid or unavailable. Select an available supplier group or All, then load the report again.",
    material_vendor: "Material Vendor",
    repair_vendor: "Repair Vendor",
    service_vendor: "Service Vendor",
    vendor_capabilities: "Vendor Capabilities",
    vendor_capabilities_help:
      "Choose what this supplier can handle (Material, Repair, Service).",
    material_capability: "Material",
    repair_capability: "Repair",
    service_capability: "Service",
    asset_code: "Asset Code",
    asset_name: "Asset Name",
    asset_type: "Asset Type",
    select_asset_type: "Select Asset Type",
    home_branch: "Home Branch",
    assets_description:
      "Manage non-stock assets used in outward and returnable vouchers.",
    asset_master_description:
      "Maintain the asset master for tools, moulds, fixtures, and accessories.",
    asset_types_description:
      "Define asset categories used by assets and returnable vouchers.",
    returnable_assets_description:
      "Maintain returnable tools, moulds, fixtures, and accessories for outward/receipt vouchers.",
    credit_allowed: "Credit Allowed",
    credit_limit: "Credit Limit",
    error_select_vendor_capabilities:
      "Please select at least one vendor capability for supplier.",
    departments: "Departments",
    production_stages: "Production Stages",
    product_groups: "Product Groups",
    product_group: "Product Group",
    product_subgroups: "Product Sub-Groups",
    product_types: "Product Categories",
    sales_discount_policies: "Sales Discount Policies",
    sizes: "Sizes",
    colors: "Colors",
    grades: "Grades",
    packing_types: "Packing Types",
    cities: "Cities",
    uom_conversions: "UOM Conversions",
    finished: "Finished",
    semi_finished: "Semi-Finished",
    global_sfg: "Global (shared by all articles)",
    global_sfg_help:
      "Available to every article, so it needs no usage links. Its SKUs are not generated from articles — create them on the SKUs screen. Size and colour are optional.",
    global_sfg_usage_disabled:
      "Not applicable: a global item is already available to every article.",
    raw_materials: "Raw Materials",
    semi_finished_goods: "Semi-Finished Goods",
    finished_goods: "Finished Goods",
    article_name: "Article Name",
    article_sku: "Article SKU",
    group: "Group",
    sub_group: "Sub Group",
    base_unit: "Base Unit",
    pair_uom_required: "PAIR UOM required",
    category: "Category",
    uses_sfg: "Uses SFG",
    sfg_part: "SFG Part",
    sfg_part_type: "SFG Part Type",
    upper: "Upper",
    step: "Step",
    color_rates: "Color Rates",
    avg_purchase_rate: "Avg Purchase Rate",
    current_purchase_rate: "CURRENT RATE",
    fixed_purchase_rate: "Standard Rate",
    weighted_average_rate: "Weighted Avg Rate",
    rate_difference: "Rate Difference",
    variance_amount: "Variance (Amt)",
    variance_percent: "Variance (%)",
    high_variance: "High Variance",
    high_variance_threshold: "High Variance Threshold",
    rate_alert_legend: "Legend",
    // Prefix for the SKU PDF legend; the cutoff date is appended by
    // routes/master_data/products/skus.js.
    rate_changed_since: "Shaded rows: rate changed since",
    purchase_report_header_group_tooltip:
      "Group label based on current Order By selection.",
    purchase_report_header_voucher_no_tooltip:
      "System voucher number for the purchase transaction.",
    purchase_report_header_date_tooltip:
      "Voucher posting date used in the selected filter range.",
    purchase_report_header_bill_number_tooltip:
      "Supplier bill/reference number entered on voucher.",
    purchase_report_header_party_name_tooltip:
      "Supplier linked with this purchase entry.",
    purchase_report_header_raw_material_tooltip:
      "Raw material item on the purchase line.",
    purchase_report_header_quantity_tooltip:
      "Purchased quantity for this line/group.",
    purchase_report_header_standard_rate_tooltip:
      "Standard (fixed) rate maintained in RM rate master.",
    purchase_report_header_weighted_avg_rate_tooltip:
      "Weighted average historical rate from RM rate master.",
    purchase_report_header_current_rate_tooltip:
      "Rate used in this voucher line.",
    purchase_report_header_variance_amount_tooltip:
      "Difference amount: CURRENT RATE - Standard Rate.",
    purchase_report_header_variance_percent_tooltip:
      "Difference percent against Standard Rate.",
    purchase_report_header_amount_tooltip:
      "Line/group amount after quantity x CURRENT RATE.",
    purchase_report_header_branch_tooltip: "Branch where voucher is posted.",
    min_stock: "Min Stock",
    sizes_label: "Sizes",
    usage: "Usage In",
    expanded: "Expanded",
    one_color: "One Color",
    one_size: "One Size",
    only: "Only",
    variant_id: "Variant ID",
    purchase_rate: "Purchase Rate",
    sizes_help: "Select one or more sizes used by this semi-finished item.",
    finished_description:
      "Maintain finished articles, categories, and SFG usage flags.",
    finished_setup_note: "Set up sizes and variants for finished items.",
    semi_finished_description:
      "Maintain semi-finished items and their applicable sizes.",
    raw_materials_description:
      "Maintain raw materials with per-color purchase rates.",
    bom: "BOM",
    bom_list: "BOM Register",
    bom_versions: "Versions",
  bom_summary_title: "Changes in this version",
    bom_summary_intro: "Compared with the previous approved BOM:",
    bom_summary_labour_rates_note: "Labour rate changes entered on this BOM are included in its approval.",
    bom_summary_open_bom: "Open BOM",
    bom_summary_no_changes: "No BOM content changed from the previous approved version.",
    bom_summary_none: "None",
    bom_summary_per_pair: "per pair",
    bom_summary_per_dozen: "per dozen",
    bom_summary_changed: "Changed",
    bom_summary_added: "Added",
    bom_summary_removed: "Removed",
    bom_summary_section_rm_lines: "raw material",
    bom_summary_section_sfg_lines: "semi-finished product",
    bom_summary_section_labour_lines: "labour line",
    bom_summary_section_stage_routes: "production stage",
    bom_summary_section_sku_overrides: "SKU rule",
    bom_summary_field_item_id: "article",
    bom_summary_field_level: "BOM level",
    bom_summary_field_output_qty: "planned output quantity",
    bom_summary_field_output_uom_id: "output unit",
    bom_summary_field_qty: "quantity",
    bom_summary_field_uom_id: "unit",
    bom_summary_field_normal_loss_pct: "normal loss %",
    bom_summary_field_required_qty: "required quantity",
    bom_summary_field_consumed_in_stage_id: "consumption stage",
    bom_summary_field_ref_approved_bom_id: "referenced BOM",
    bom_summary_field_rate_value: "rate",
    bom_summary_field_sequence_no: "stage order",
    bom_summary_field_is_required: "required",
    bom_summary_field_enforce_sequence: "sequence enforced",
    bom_summary_field_is_excluded: "excluded",
    bom_summary_field_override_qty: "override quantity",
    bom_summary_field_override_uom_id: "override unit",
    bom_summary_field_replacement_rm_item_id: "replacement material",
    bom_summary_field_rm_color_id: "material color",
    bom_summary_field_rm_size_id: "material size",
    bom_summary_field_notes: "notes",
      bom_summary_title: "Changes in this version",
    bom_summary_intro: "Compared with the previous approved BOM:",
    bom_summary_labour_rates_note: "Labour rate changes entered on this BOM are included in its approval.",
    bom_summary_open_bom: "Open BOM",
    bom_summary_no_changes: "No BOM content changed from the previous approved version.",
    bom_summary_none: "None",
    bom_summary_per_pair: "per pair",
    bom_summary_per_dozen: "per dozen",
    bom_summary_changed: "Changed",
    bom_summary_added: "Added",
    bom_summary_removed: "Removed",
    bom_summary_section_rm_lines: "raw material",
    bom_summary_section_sfg_lines: "semi-finished product",
    bom_summary_section_labour_lines: "labour line",
    bom_summary_section_stage_routes: "production stage",
    bom_summary_section_sku_overrides: "SKU rule",
    bom_summary_field_item_id: "article",
    bom_summary_field_level: "BOM level",
    bom_summary_field_output_qty: "planned output quantity",
    bom_summary_field_output_uom_id: "output unit",
    bom_summary_field_qty: "quantity",
    bom_summary_field_uom_id: "unit",
    bom_summary_field_normal_loss_pct: "normal loss %",
    bom_summary_field_required_qty: "required quantity",
    bom_summary_field_consumed_in_stage_id: "consumption stage",
    bom_summary_field_ref_approved_bom_id: "referenced BOM",
    bom_summary_field_rate_value: "rate",
    bom_summary_field_sequence_no: "stage order",
    bom_summary_field_is_required: "required",
    bom_summary_field_enforce_sequence: "sequence enforced",
    bom_summary_field_is_excluded: "excluded",
    bom_summary_field_override_qty: "override quantity",
    bom_summary_field_override_uom_id: "override unit",
    bom_summary_field_replacement_rm_item_id: "replacement material",
    bom_summary_field_rm_color_id: "material color",
    bom_summary_field_rm_size_id: "material size",
    bom_summary_field_notes: "notes",
    bom_version_history_report: "BOM Version History",
    bom_cost_breakdown_report: "BOM Cost Breakdown",
    bom_lifecycle_status_report: "BOM Lifecycle Status",
    bom_change_log_report: "BOM Change Log",
    bom_approval_queue_aging_report: "BOM Approval Queue Aging",
    bom_approval: "Approval",
    delete_draft: "Delete",
    bom_description: "Manage global BOM drafts, approvals, and versions.",
    submit_bom_request: "Submit BOM Request",
    bom_new_title: "Add BOM",
    bom_edit_title: "Edit BOM",
    bom_header: "BOM Setup",
    bom_output_qty: "Output Quantity",
    bom_output_batch_size: "Planned Output Qty",
    bom_output_uom: "Output Unit (UOM)",
    bom_tab_rm: "List Raw Material Used for This Article",
    bom_tab_sfg: "List Semi-Finished Products Used (If Any)",
    bom_tab_sfg_per_sku: "List Semi-Finished Products Used for Each SKU (If Any)",
    bom_sfg_optional_eligible_hint: "Optional for each article SKU. Choose a linked or global semi-finished SKU with an approved BOM; leave blank when none is used.",
    bom_sfg_none_option: "None (no semi-finished input)",
    bom_sfg_existing_unavailable: "Previously selected; no longer eligible",
    bom_sfg_no_eligible_for_fg: "No eligible input yet. Link an SFG with an approved BOM to this article, or mark it as global.",
    bom_sfg_no_eligible_for_sfg: "No eligible input yet. Approve the BOM for the input SFG and mark it as global.",
    bom_tab_labour: "List Labour Rates For This Article",
    bom_labour_optional_hint: "Optional. Rate changes stay in this BOM and are approved with it.",
    bom_error_department_rate_invalid: "Enter a valid labour rate, rate type, department and SKU.",
    bom_error_department_rate_duplicate: "This department and SKU already has a proposed labour rate.",
    bom_error_department_rate_target_invalid: "The department must be active and the SKU must belong to this article.",
    bom_error_stage_department_scope: "Every department used in Raw Materials, SKU Rules or Labour Rates must be selected in Production Stages before sending for approval.",
    bom_error_stage_department_scope_approve: "Every department used in Raw Materials, SKU Rules or Labour Rates must be selected in Production Stages before approval.",
    bom_error_missing_stage_selection: "Select these departments in Production Stages before approval: {departments}. Your entered data has been kept.",
    bom_stage_not_selected: "not selected in Production Stages",
    bom_preview_labour_cost_lines: "BOM Labour Cost Lines",
    bom_preview_proposed_labour_rates: "Proposed Labour Rate Changes",
    bom_labour_no_stages: "Select production stages to enter department labour rates.",
    bom_labour_apply_all_skus: "Apply to all SKUs",
    bom_labour_all_skus_rate: "One rate for all SKUs",
    bom_labour_mixed_rates: "Labourers have different rates. Enter a rate only if you want to replace them all.",
    bom_labour_rate_save_failed: "Labour rates could not be saved. Review the rates and try again.",
    bom_copy_section_labour_rates: "Labour rates",
    bom_copy_skip_mixed_labour_rates: "labourers have different rates; set this rate manually",
    bom_copy_skip_no_matching_output_sku: "no unique output SKU with the same size, color, grade, and packaging was found",
    bom_copy_subtitle: "Pick another article's approved BOM to pre-fill this draft, including available labour rates.",
    bom_tab_variant_rules: "Variant Rules",
    bom_rm_rules_size_wise: "Size-Wise Raw Material Rules",
    bom_rm_section_hint:
      "Select material and consumption department here. Color, size, unit, and required quantity are read-only references; maintain SKU-wise quantity and variants in SKU Rules.",
    bom_rm_view_material_lines: "Material Lines",
    bom_rm_view_variant_rules: "Size Rules",
    bom_sku_rules: "SKU Rules",
    bom_advanced_rules: "Advanced Rules",
    bom_color_rules: "Color Rules",
    bom_color_scope_hint:
      "Choose a SKU variant scope to edit material color mapping.",
    bom_sku_rules_hint:
      "Enter SKU-wise required quantity and optional color/size overrides for BOM Header Planned Output Qty. Material Lines required quantity is derived from these rules.",
    bom_select_sku: "Select SKU",
    bom_no_sku_available: "No SKU available for selected article.",
    bom_no_material_lines_for_sku_rules:
      "Add material lines first to edit SKU rules.",
    bom_labour_selection_title: "Labours List",
    bom_labour_selection_hint:
      "Rows are auto-loaded from active Labour Rates for the selected article. Review and adjust only if needed.",
    bom_labour_size_rules_title: "SKU Rules",
    bom_labour_size_rules_hint:
      "Select a SKU to review labour rates by size scope. Rates are auto-fetched from Labour Rates.",
    bom_labour_col_rate: "Rate",
    bom_labour_locked_from_rates: "Locked (from Labour Rates)",
    bom_labour_locked_message:
      "This rate is managed from Labour Rates and is read-only in Add BOM.",
    bom_labour_sku_rules_hint:
      "Select a SKU to set labour rates. These rates apply by SKU size scope.",
    bom_no_labour_selected: "Add labour lines first to set size-wise rates.",
    bom_packing_rules: "Packing Rules",
    bom_sku_overrides: "SKU Overrides",
    bom_rm_col_material: "Material",
    bom_rm_col_color: "Color Variant",
    bom_rm_col_size: "Size Variant",
    bom_rm_col_department: "Consumption Department",
    bom_rm_col_actions: "Actions",
    bom_sku_variant_scope: "SKU Variant Scope",
    bom_hint_level:
      "Specify if this BOM produces a final Finished Good or a Semi-Finished component.",
    bom_hint_output_batch_size:
      "The standard yield quantity. All raw material calculations below will be proportionally based on this batch size.",
    bom_hint_material: "Select the raw material used in this BOM.",
    bom_hint_base_unit:
      "Base unit is picked from the selected material and is read-only.",
    bom_hint_consumption_department:
      "The specific production stage where this material is physically consumed from inventory.",
    bom_hint_stage_mandatory_in_flow:
      "If checked, production tracking cannot bypass this department. If unchecked, the stage becomes optional — production can bypass it entirely, and it never gates any other stage.",
    bom_hint_stage_strict_sequence:
      "If checked, this stage cannot begin until the preceding stage is fully completed. If unchecked, the stage can be done at any time / in parallel, but it still has to be done.",
    bom_hint_normal_loss_pct:
      "The expected percentage of material wasted during production. The system will automatically consume the required material quantity by this percentage to compensate.",
    bom_hint_sku_rules_toggle:
      "Define the material used based on the product's variants",
    bom_hint_actions: "Use plus/minus to add or remove rows.",
    bom_hint_size_rule_material: "Material to which this size rule applies.",
    bom_hint_size_rule_uom: "Unit for the size-specific quantity.",
    bom_hint_size_rule_qty: "Required quantity for the selected size.",
    bom_hint_color_rule_material:
      "Material whose color mapping you want to control.",
    bom_hint_rm_color:
      "Raw material color to consume for the selected SKU scope.",
    bom_hint_packing_rule_material: "Base material that will be replaced.",
    bom_hint_packing: "Packing type condition for this replacement.",
    bom_hint_size_optional:
      "Optional size filter; leave blank to apply for all sizes.",
    bom_hint_replace_with: "Material to consume instead of base material.",
    bom_hint_sku: "Specific SKU for this exception rule.",
    bom_hint_target_rm: "Target raw material to override for this SKU.",
    bom_hint_override_qty:
      "Optional quantity override for this SKU and material.",
    bom_hint_exclude: "Exclude this material for the selected SKU.",
    bom_hint_size: "Size scope for this line.",
    bom_hint_article_sku: "Finished article SKU this row applies to.",
    bom_hint_semi_finished: "Semi-finished SKU used in this BOM.",
    bom_hint_step_upper_sku:
      "Links this SFG to a specific variant of the parent item to ensure the correct components are pulled.",
    bom_hint_step_sku: "Select step SKU used for this finished SKU.",
    bom_hint_upper_sku: "Select upper SKU used for this finished SKU.",
    bom_hint_required_qty: "Required quantity for this line.",
    bom_hint_step_quantity:
      "Quantity of the selected semi-finished SKU required for the planned output.",
    bom_hint_labour: "Labour master to apply cost from.",
    bom_hint_department: "Production department for this labour.",
    bom_hint_rate_type: "Cost basis (per pair or per dozen).",
    bom_hint_rate_value: "Rate amount for selected basis.",
    bom_source_base: "Base",
    bom_source_size_rule: "Size Rule",
    bom_source_color_rule: "Color Rule",
    bom_source_packing_rule: "Packing Rule",
    bom_source_sku_override: "SKU Override",
    bom_source_excluded: "Excluded",
    bom_rules_size_picker_hint:
      "Choose a size tab to edit material quantities for that size.",
    bom_rules_active_size_label: "Editing Rules For Size",
    bom_rules_count_label: "Rules",
    bom_rules_col_qty: "Required Qty",
    bom_rules_col_uom: "Unit",
    bom_sfg_col_step_upper_sku: "Step/Upper SKU",
    bom_sfg_col_step_qty: "Quantity",
    bom_sfg_col_consumed_stage: "Consumed In Stage",
    bom_all_skus: "All SKUs",
    bom_all_skus_no_color: "All SKUs (no color variants)",
    bom_header_change_modal_title: "BOM setup changed",
    bom_header_change_modal_message:
      "You changed BOM Setup fields. This affects material, SFG, and labour sections.",
    bom_header_change_modal_hint:
      "Save Draft & Switch: saves current draft and opens selected BOM context. Apply: keeps new header values and clears impacted sections.",
    bom_header_change_modal_apply: "Apply",
    bom_header_change_modal_save_switch: "Save Draft & Switch",
    bom_header_change_qty_title: "Apply Planned Output Qty Change?",
    bom_header_change_qty_message:
      "Material/SFG quantities will be cleared. Item, level, material selections, departments, and labour selections stay.",
    bom_header_change_qty_hint:
      "Apply will keep new planned output quantity and clear quantity fields for re-entry.",
    bom_header_change_uom_title: "Apply Output Unit Change?",
    bom_header_change_uom_message:
      "Unit-sensitive quantity fields will be cleared and need re-entry.",
    bom_header_change_uom_hint:
      "Apply will keep new output unit and clear quantity fields for re-entry.",
    bom_header_change_identity_title: "Switch BOM Context?",
    bom_header_change_identity_message: "This starts a different BOM context.",
    bom_header_change_identity_hint:
      "'Save Draft & Switch' saves current draft and opens selected BOM context. 'Delete Draft & Switch' clears current sections and switches without saving.",
    bom_header_change_apply_start_fresh: "Delete Draft & Switch",
    bom_header_change_save_switch: "Save Draft & Switch",
    bom_header_required_message:
      "Complete the BOM setup first. Material, SFG, and labour sections unlock after that.",
    all_sizes: "All Sizes",
    quantity: "Quantity",
    bom_normal_loss_pct: "Normal Loss %",
    bom_create_new_version: "Create New Version",
    bom_revise: "Revise",
    bom_no_available_articles:
      "No new articles are available. Use BOM Register to revise an existing BOM.",
    bom_version_created: "New version created.",
    bom_versions_description:
      "Track version history and status by item and level.",
    bom_specific: "Specific",
    scope: "Scope",
    level: "Level",
    bom_stage: "Stage",
    bom_workflow_stage: "Stage",
    bom_stage_mandatory_in_flow: "Mandatory Stage",
    bom_stage_strict_sequence: "Follow Sequence",
    bom_type: "Type",
    bom_type_finished_goods: "Finished Goods BOM",
    bom_type_semi_finished: "Semi-Finished BOM",
    version: "Version",
    item_status: "Item Status",
    bom_lifecycle: "BOM Status",
    save_draft: "Save Draft",
    send_for_approval: "Send for Approval",
    department: "Department",
    bom_rule_add_rm: "Add RM",
    bom_rule_remove_rm: "Remove RM",
    bom_rule_replace_rm: "Replace RM",
    bom_rule_adjust_qty: "Adjust Qty",
    bom_rule_change_loss: "Change Loss",
    bom_error_item_required: "Please select an item.",
    bom_error_level_required: "Please select a valid BOM level.",
    bom_error_output_qty_required: "Output quantity must be greater than zero.",
    bom_error_output_uom_required: "Output UOM is required.",
    bom_error_item_base_uom_missing:
      "Selected article has no base unit. Please set Base Unit in product master first.",
    bom_error_output_uom_conversion_missing:
      "Output Unit must have an active conversion to the article Base Unit in UOM Conversions.",
    bom_error_item_not_found: "Selected item does not exist.",
    bom_error_level_item_mismatch: "Selected level does not match item type.",
    bom_error_rm_line_invalid:
      "Complete this raw material row: select material and department.",
    bom_error_rm_department_duplicate:
      "This material is already added for the selected consumption department. Use a different material or department.",
    bom_error_rm_item_invalid: "Raw material line must reference an RM item.",
    bom_error_rm_uom_required: "Raw material UOM is required.",
    bom_error_rm_color_required:
      "Select color for this raw material because color-wise rates are configured.",
    bom_error_rm_size_required:
      "Select size for this raw material because size-wise rates are configured.",
    bom_error_rm_color_invalid:
      "Selected color is not configured in active rates for this raw material.",
    bom_error_rm_size_invalid:
      "Selected size is not configured in active rates for this raw material.",
    bom_error_loss_pct_invalid: "Normal loss % must be between 0 and 100.",
    bom_error_sfg_not_allowed_for_sfg_level:
      "Semi-finished BOM cannot include SFG section lines.",
    bom_error_sfg_dependency_cycle:
      "A semi-finished item cannot consume itself, directly or through another semi-finished item.",
    bom_sfg_component_sku: "Semi-finished input SKU",
    bom_error_sfg_output_sku_invalid:
      "Article SKU must belong to this BOM and match the selected size.",
    bom_error_sfg_line_invalid: "Invalid semi-finished line.",
    bom_error_sfg_section_incomplete:
      "Complete all mandatory fields in Semi-Finished section (Article SKU, Step/Upper SKU, and Step Quantity).",
    bom_error_sfg_item_invalid:
      "Selected SKU must belong to a semi-finished item.",
    bom_error_sfg_uom_required: "SFG UOM is required.",
    bom_error_sfg_requires_approved_bom:
      "Selected SFG item has no approved BOM.",
    bom_error_labour_line_invalid: "Invalid labour line.",
    bom_error_labour_department_duplicate:
      "This labour is already added for the selected department. Choose a different labour or department.",
    bom_error_labour_rate_type_invalid: "Invalid labour rate type.",
    bom_error_size_required_for_specific_scope:
      "Size is required for specific scope.",
    bom_error_packing_required_for_specific_scope:
      "Packing type is required for specific scope.",
    bom_error_color_required_for_specific_scope:
      "Color is required for specific scope.",
    bom_error_color_scope_not_allowed_no_sku_colors:
      "This article has no SKU color variants. Use 'All SKUs' for color scope.",
    bom_error_material_required_for_specific_scope:
      "Target material is required for specific scope.",
    bom_error_variant_action_invalid: "Invalid variant action type.",
    bom_error_variant_invalid_size:
      "Selected size is invalid for this BOM article.",
    bom_error_variant_invalid_color:
      "Selected color is invalid for this BOM article.",
    bom_error_variant_invalid_qty:
      "Adjusted quantity must be greater than zero.",
    bom_error_variant_invalid_uom: "Select a unit for adjusted quantity.",
    bom_error_variant_replace_requires_target:
      "Provide replacement material or raw material color.",
    bom_error_color_rules_required_no_sku_colors:
      "This article has no SKU color variants. Add Color Rules for each raw material that has multiple color rates.",
    bom_error_color_rule_missing_for_material_prefix:
      "Color rule missing for material",
    bom_error_missing_material_rates: "Missing required material rates.",
    bom_error_missing_material_rates_detail:
      "Missing active purchase rates for",
    bom_error_draft_exists: "A draft already exists for this item and level.",
    bom_error_existing_bom:
      "A BOM already exists for this article. Use BOM Register/Revise instead of Add BOM.",
    bom_error_only_draft_editable: "Only draft BOM can be edited.",
    bom_error_item_inactive_cannot_activate:
      "Cannot activate BOM while the article is inactive.",
    bom_error_lifecycle_not_available:
      "BOM lifecycle is not available. Run latest database migration.",
    bom_error_approve_requires_draft: "Only draft BOM can be approved.",
    bom_error_new_version_requires_approved:
      "New version can only be created from an approved BOM.",
    bom_error_already_pending:
      "A pending approval already exists for this BOM.",
    bom_error_fix_fields:
      "Please fix the following validation issues before saving BOM.",
    bom_error_stage_missing_mapping:
      "Selected production department has no active stage mapping.",
    bom_error_stage_inactive_or_missing:
      "Selected production stage is missing or inactive.",
    bom_error_stage_duplicate_in_flow:
      "This production department/stage is already added in flow.",
    bom_error_stage_sequence_duplicate:
      "Duplicate sequence is not allowed in production flow.",
    bom_error_stage_mapping_sync_conflict:
      "Production stage mapping sync failed due duplicate stage master data. Please retry save.",
    bom_error_sfg_duplicate_line:
      "Duplicate Semi-Finished line is not allowed.",
    bom_error_sku_override_table_missing:
      "SKU override storage is not available. Please run latest migration.",
    bom_error_row_prefix: "Row",
    bom_error_rule_prefix: "Rule",
    bom_error_sku_override_required:
      "Select SKU, target raw material, and consumption department.",
    bom_error_sku_override_target_missing:
      "Target raw material + department must match a BOM material line.",
    bom_error_sku_override_duplicate:
      "Duplicate SKU override for the same material and department.",
    bom_error_sku_override_item_mismatch:
      "Selected SKU does not belong to this BOM article.",
    bom_error_sku_override_no_change:
      "Add at least one change: exclude, quantity, replacement material, or color.",
    bom_error_approval_requirements:
      "Please complete all mandatory BOM rows before sending for approval.",
    bom_error_approval_blocked:
      "BOM cannot be sent for approval yet. Resolve the following BOM readiness issues.",
    bom_error_approval_missing_sfg_rows:
      "Complete all Semi-Finished rows for every Article SKU before sending for approval.",
    bom_error_approval_missing_sku_rules:
      "Complete all SKU Rules rows (quantity and required color variant) before sending for approval.",
    employees: "Employees",
    sales_commission: "Sales Commission",
    allowances: "Allowances",
    labours: "Labours",
    labour_rates: "Labour Rates",
    employees_description: "Manage employee master records for HR and payroll.",
    labours_description:
      "Manage labour master records for production and wage processing.",
    sales_commission_description:
      "Sales commission rules will be configured here per employee and product scope.",
    allowances_description: "Employee allowance rules will be configured here.",
    labour_allowances: "Labour Allowances",
    labour_allowances_description:
      "Configure allowances per labour, with an adjustable effective-date window.",
    hr_screen_description:
      "Manage HR and payroll setup using the same universal workflow and approvals.",
    hr_screen_planned_note:
      "This screen path is active and connected to permissions. Detailed workflow implementation is scheduled in the next phase.",
    requirement_ref: "Requirement Ref",
    screen: "Screen",
    id: "ID",
    name: "Name",
    cnic: "CNIC",
    phone_number: "Phone Number",
    designation_role: "Designation / Role",
    payroll_type: "Payroll Type",
    payroll_monthly: "Monthly",
    payroll_daily: "Daily",
    payroll_piece_rate: "Piece Rate",
    payroll_multiple: "Multiple",
    basic_salary: "Basic Salary",
    production_category: "Production Category",
    production_category_finished: "Finished",
    production_category_semi_finished: "Semi-Finished",
    placeholder_employee_code: "EMP-001",
    placeholder_employee_name: "Ali Raza",
    placeholder_labour_code: "LAB-001",
    placeholder_labour_name: "Rafiq",
    placeholder_employee_cnic: "35202-1234567-1",
    placeholder_phone_number: "0300-0000000",
    placeholder_designation_role: "Sales Officer",
    error_invalid_payroll_type: "Invalid payroll type selected.",
    error_invalid_salary: "Basic salary must be a non-negative number.",
    error_invalid_status: "Invalid status selected.",
    error_branch_out_of_scope:
      "One or more selected branches are outside your branch access.",
    error_invalid_production_category: "Invalid production category selected.",
    error_invalid_salary_precision:
      "Basic salary supports up to 2 decimal places and valid range only.",
    error_select_department: "Please select a department.",
    error_labour_department_in_use:
      "Department cannot be removed from labour because existing vouchers/rates/BOM already reference it.",
    error_invalid_cnic: "Invalid CNIC format.",
    error_invalid_phone_number: "Invalid phone number format.",
    error_duplicate_cnic: "CNIC already exists.",
    error_duplicate_phone_number: "Phone number already exists.",
    apply_on: "Apply On",
    apply_on_sku: "Article (SKU)",
    apply_on_subgroup: "Product Sub-Group",
    apply_on_group: "Product Group",
    apply_on_all: "All Products (Flat)",
    apply_on_flat: "Flat",
    target_type: "Target Type",
    target: "Target",
    impact: "Impact",
    affected_skus: "Affected SKUs",
    commission_replace_sku_rates: "Replace existing SKU rates",
    physical_counts: "Physical Counts",
    physical_counts_unavailable: "Physical count details could not be loaded. Please reload the report.",
    physical_count_branches_selected: "{count} branches selected",
    physical_count_as_of: "Latest approved counts as of {date}",
    physical_count_view_latest: "View latest counts",
    physical_count_last_counted: "Last counted",
    physical_count_not_recorded: "No count recorded",
    physical_count_articles: "Articles counted",
    physical_count_partial: "Partial group",
    physical_count_ungrouped: "Ungrouped",
    physical_count_latest_hint: "Only the latest approved on-hand physical count for each branch, product group and stock type is shown. A count may cover only part of a group.",
    commission_replace_sku_rates_hint: "Use the new rate instead of individual SKU rates in this selection. You can still adjust rows below.",
    select_target_to_preview_impact: "Select a target to preview impact.",
    resolved_from: "Resolved From",
    overridden: "Overridden",
    applied: "Applied",
    product_scope: "Product Scope",
    coverage_scope_fg: "Finished",
    coverage_scope_sfg: "Semi-Finished",
    coverage_scope_both: "Both",
    item_selector: "Item Selector",
    commission_basis: "Commission Basis",
    commission_basis_net_sales_percent: "% of Net Sales",
    commission_basis_gross_margin_percent: "% of Gross Margin",
    commission_basis_fixed_per_unit: "Fixed per Basic Unit",
    commission_basis_fixed_per_invoice: "Fixed per Invoice",
    rate: "Rate",
    value_type: "Value Type",
    value_type_percent: "Percent",
    value_type_fixed: "Fixed",
    value: "Value",
    reverse_on_returns: "Reverse on Returns",
    allowance_type: "Allowance Type",
    amount_type: "Amount Type",
    amount_type_fixed: "Fixed",
    amount_type_percent_basic: "% of Basic",
    amount: "Amount",
    frequency: "Frequency",
    frequency_monthly: "Monthly",
    frequency_daily: "Daily",
    taxable: "Taxable",
    applies_to_all_labours: "Apply to All Labours",
    commission_type: "Commission Type",
    commission_type_salesman_sale: "Salesman's Sale",
    commission_type_branch_sale: "Branch Sale",
    commission_type_transfer: "FG Transfer Commission",
    commission_type_party: "Party Commission",
    commission_type_production_fg: "Production Commission (FG)",
    commission_type_production_sfg: "Production Commission (SFG)",
    commission_rule: "Commission Rule",
    commission_unclassified: "Unclassified Commission",
    recalculate_commission: "Recalculate Commission",
    recalculate_commission_description: "Recompute stored commission for a past date range using the rates effective on each voucher date.",
    commission_recalc_today_rates_warning: "Commission rules use effective dates. This recalculates each voucher with the rate active on that voucher date. Check the Old and New columns before applying manual changes.",
    commission_recalc_clear_orphans_warning: "Unmatched commission will be set to zero. This removes commission that was already recorded and may already have been paid.",
    commission_recalc_unmatched: "Unmatched",
    commission_recalc_unmatched_hint: "These rows have stored commission that no active rule produces. They will not be changed unless you tick the box below.",
    commission_recalc_rules_applied: "Rules that will be applied",
    commission_recalc_no_rules: "No active commission rules match this selection.",
    commission_recalc_scanned: "Vouchers scanned",
    clear_unmatched_commission: "Also clear unmatched commission",
    changed_only: "Changed only",
    total_change: "Total change",
    previous_rate: "Old",
    new_rate: "New",
    change: "Change",
    rows: "Rows",
    run_preview: "Preview",
    apply_changes: "Apply",
    success_commission_recalculated: "Commission recalculated.",
    error_recalc_date_range_required: "Select both a start and an end date.",
    error_recalc_nothing_to_write: "Nothing to update for this selection.",
    error_recalc_over_limit: "Too many rows to apply at once. Narrow the date range or select a single employee.",
    rate_type: "Rate Type",
    view_rate_in: "VIEW RATE AS",
    rate_type_per_dozen: "Per Dozen",
    rate_type_per_pair: "Per Pair",
    rate_value: "Rate Value",
    batch_dozen_rates: "Batch Dozen Rates",
    article_type: "Article Type",
    article_type_fg: "Finished Goods (FG)",
    article_type_sfg: "Semi-Finished Goods (SFG)",
    load_skus: "Load SKUs",
    current_dozen_rate: "Current Dozen Rate",
    new_dozen_rate: "New Dozen Rate",
    row_notes: "Row Notes",
    effective_from: "Effective From",
    effective_to: "Effective To",
    apply_rate_to_selected: "Apply To Selected",
    filter_primary: "Primary Filter",
    filter_secondary: "Secondary Filter",
    commission_type: "Commission Type",
    commission_type_salesman_sale: "Salesman's Sale",
    commission_type_branch_sale: "Branch Sale",
    commission_type_transfer: "FG Transfer Commission",
    commission_type_party: "Party Commission",
    commission_type_production_fg: "Production Commission (FG)",
    commission_type_production_sfg: "Production Commission (SFG)",
    commission_rule: "Commission Rule",
    commission_unclassified: "Unclassified Commission",
    recalculate_commission: "Recalculate Commission",
    recalculate_commission_description: "Recompute stored commission for a past date range using the rates effective on each voucher date.",
    commission_recalc_today_rates_warning: "Commission rules use effective dates. This recalculates each voucher with the rate active on that voucher date. Check the Old and New columns before applying manual changes.",
    commission_recalc_clear_orphans_warning: "Unmatched commission will be set to zero. This removes commission that was already recorded and may already have been paid.",
    commission_recalc_unmatched: "Unmatched",
    commission_recalc_unmatched_hint: "These rows have stored commission that no active rule produces. They will not be changed unless you tick the box below.",
    commission_recalc_rules_applied: "Rules that will be applied",
    commission_recalc_no_rules: "No active commission rules match this selection.",
    commission_recalc_scanned: "Vouchers scanned",
    clear_unmatched_commission: "Also clear unmatched commission",
    changed_only: "Changed only",
    total_change: "Total change",
    previous_rate: "Old",
    new_rate: "New",
    change: "Change",
    rows: "Rows",
    run_preview: "Preview",
    apply_changes: "Apply",
    success_commission_recalculated: "Commission recalculated.",
    error_recalc_date_range_required: "Select both a start and an end date.",
    error_recalc_nothing_to_write: "Nothing to update for this selection.",
    error_recalc_over_limit: "Too many rows to apply at once. Narrow the date range or select a single employee.",
    error_invalid_commission_type: "Invalid commission type selected.",
    error_invalid_apply_on: "Invalid apply-on selection.",
    error_invalid_commission_basis: "Invalid commission basis selected.",
    error_invalid_value_type: "Invalid value type selected.",
    error_invalid_rate_type: "Invalid rate type selected.",
    error_invalid_commission_type: "Invalid commission type selected.",
    error_invalid_rate_value:
      "Invalid value. Enter a non-negative number with up to 2 decimals.",
    error_action_not_allowed: "This action is not allowed.",
    error_select_sku: "Please select an article (SKU).",
    error_select_subgroup: "Please select a product sub-group.",
    error_select_group: "Please select a product group.",
    error_select_labour: "Please select a labour.",
    error_duplicate_commission_rule:
      "A similar commission rule already exists.",
    error_invalid_amount_type: "Invalid amount type selected.",
    error_invalid_frequency: "Invalid frequency selected.",
    error_duplicate_allowance_rule:
      "Allowance type already exists for this employee.",
    error_duplicate_labour_allowance_rule:
      "Allowance type already exists for this labour.",
    error_invalid_date: "Please enter a valid date.",
    error_invalid_date_range:
      "The effective-to date cannot be earlier than the effective-from date.",
    error_duplicate_labour_rate_rule:
      "A similar labour rate rule already exists.",
    placeholder_allowance_type: "House, Conveyance, Mobile",
    placeholder_raw_material_name: "e.g. Synthetic Leather Sheet",
    placeholder_raw_material_name_ur: "e.g. مصنوعی چمڑا",
    vouchers: "Vouchers",
    cash_voucher: "Cash Voucher",
    cash_voucher_description:
      "Create and submit cash payment/receipt vouchers with approval-ready workflow.",
    bank_voucher: "Bank Voucher",
    bank_voucher_description:
      "Create and submit bank vouchers with pending/cleared/failed references.",
    journal_voucher: "Journal Voucher",
    journal_voucher_description:
      "Create balanced journal vouchers for accruals, adjustments, and closing entries.",
    reports: "Reports",
    financial_reports: "Financial Reports",
    recent_vouchers: "Recent Vouchers",
    cash_receipt: "Cash Receipt",
    cash_payment: "Cash Payment",
    bank_receipt: "Bank Receipt",
    bank_payment: "Bank Payment",
    debit: "Debit",
    total_debit: "Total Debit",
    total_credit: "Total Credit",

    credit: "Credit",
    from_date: "From Date",
    to_date: "To Date",
    voucher_type: "Voucher Type",
    stock_type: "Stock Type",
    voucher_register: "Voucher Register",
    voucher_register_purpose_tooltip:
      "Lists voucher entries for audit, reconciliation, and posting traceability.",
    cash_book: "Cash Book",
    cash_book_purpose_tooltip:
      "Shows cash movement with opening, in-period, and closing balances.",
    cash_voucher_register: "Cash Voucher Register",
    cash_voucher_register_purpose_tooltip:
      "Shows cash voucher activity only, filtered for cash-side controls.",
    bank_transactions: "Bank Transactions Report",
    bank_transactions_purpose_tooltip:
      "Tracks bank voucher transactions and clearance status for reconciliation.",
    expense_analysis: "Expense Analysis Report",
    expense_analysis_purpose_tooltip:
      "Analyzes period expense by department/group/account with variance drivers.",
    expense_trends: "Expense Trends Report",
    expense_trends_purpose_tooltip:
      "Shows expense trends over time to identify spikes and direction changes.",
    department_breakdown: "Department Breakdown",
    expense_breakdown: "Expense Breakdown",
    time_granularity: "Time Granularity",
    period: "Period",
    daily: "Daily",
    weekly: "Weekly",
    monthly: "Monthly",
    yearly: "Yearly",
    current_period_total: "Current Period Total",
    net_expense_this_period: "Net Expense (This Period)",
    net_expense_previous_period: "Net Expense (Previous Period)",
    previous_period_total: "Previous Period Total",
    change_vs_previous: "Change vs Previous",
    change_vs_previous_help:
      "Positive means expense increased versus previous period. Negative means expense decreased.",
    average_per_bucket: "Average per Bucket",
    average_per_bucket_help:
      "Average net expense across non-zero buckets only; buckets with zero net expense are excluded.",
    highest_bucket: "Peak Expense Period",
    trend_chart: "Trend Chart",
    trend_chart_click_hint: "Click any chart point to open that period.",
    load_report_to_view: "Select filters and click Load to view the report.",
    monthly_short_range_daily_hint:
      "Time Granularity: Monthly. Date Range is short, so Daily buckets are used.",
    weekly_short_range_daily_hint:
      "Time Granularity: Weekly. Date Range under 7 days, so Daily buckets are used.",
    no_data_for_selected_period:
      "No expense entries found for the selected period.",
    popup_blocked_new_tab:
      "Popup blocked. Allow popups to open Expense Analysis in a new tab.",
    current_period: "Current Period",
    previous_period: "Previous Period",
    change_percentage: "Change %",
    delta: "Delta",
    delta_tooltip: "Current period total minus previous period total.",
    contribution_to_delta: "% of Delta",
    contribution_to_delta_tooltip:
      "Each row's share of absolute change within displayed drivers.",
    contribution_to_driver_movement: "% of Driver Movement",
    new_expense: "New Expense",
    dropped_to_zero: "Dropped to zero",
    variance_drivers: "Variance Drivers",
    variance_drivers_help:
      "Shows the biggest account groups behind period-over-period movement.",
    expense_credit_dominant_warning:
      "Some periods are net reversals (credits are higher than debits). Open that period to review adjustment/refund entries.",
    start_at: "Start At",
    drilldown_starts_at: "Drill-down Starts At",
    start_department: "Department",
    start_group: "Group",
    start_account: "Account",
    level_department: "Department Level",
    level_group: "Group Level",
    level_account: "Account Level",
    production_overhead: "Production Overhead Cost Analysis",
    production_overhead_purpose_tooltip:
      "Breaks down overhead costs linked to production operations.",
    non_production_expense: "Non-Production Expense Analysis",
    non_production_expense_purpose_tooltip:
      "Shows expenses outside production functions for control visibility.",
    accrued_expenses: "Accrued Expenses Report",
    accrued_expenses_purpose_tooltip:
      "Lists accrued expense postings pending settlement/reversal review.",
    profitability_analysis: "Profitability Analysis Report",
    profitability_analysis_purpose_tooltip:
      "Analyzes profitability indicators using financial movement data.",
    profit_and_loss: "Profit and Loss Statement",
    profit_and_loss_purpose_tooltip:
      "Summarizes income and expense to show net profit/loss for the period.",
    profit_derivation: "Profit Derivation",
    profit_derivation_note:
      "Formula and substituted values for selected filters.",
    pl_gross_sales: "Gross Sales",
    pl_sales_returns: "Sales Returns",
    pl_discounts: "Discounts",
    pl_net_sales: "Net Sales",
    pl_opening_inventory: "Opening Inventory",
    pl_purchases: "Purchases",
    pl_closing_inventory: "Closing Inventory",
    pl_cogs: "Cost of Goods Sold (COGS)",
    pl_gross_profit: "Gross Profit",
    pl_operating_expenses: "Operating Expenses",
    pl_operating_profit_ebit: "Operating Profit (EBIT)",
    pl_other_income: "Other Income",
    pl_inventory_adjustments: "Inventory Adjustments (Loss/Gain)",
    pl_other_expenses: "Other Expenses",
    pl_finance_cost: "Finance Cost",
    pl_net_profit_before_tax: "Net Profit Before Tax",
    pl_cogs_basis:
      "Cost of stock issued against approved sales, valued at the cost actually charged. Opening inventory, purchases and closing inventory are shown for context; they are not the inputs.",
    journal_voucher_register: "Journal Voucher Register",
    journal_voucher_register_purpose_tooltip:
      "Lists journal vouchers for adjustment and accrual audit review.",
    account_activity_ledger: "Account Activity Ledger",
    account_activity_ledger_purpose_tooltip:
      "Provides transaction-wise movement and running balance for a selected account.",
    trial_balance: "Trial Balance Summary",
    trial_balance_purpose_tooltip:
      "Summarizes debit/credit balances across accounts for period validation.",
    payroll_wage_balance: "Payroll & Wage Balance Report",
    payroll_wage_balance_purpose_tooltip:
      "Shows payroll and wage account balances for control and reconciliation.",
    all_voucher_types: "All Voucher Types",
    cashier: "Cashier",
    cashiers: "Cashiers",
    all_cashiers: "All Cashiers",
    any_cashier: "Any Cashier",
    include_na: "Include N/A",
    include_non_department_postings: "Include Non-department postings (N/A)",
    include_non_department_postings_hint:
      "Includes lines where department is not applicable (cash/bank/advances/transfers).",
    percent_of_department: "% of Department",
    percent_of_total: "% of Total",
    trend_vs_previous_period: "Trend vs Previous Period",
    transactions_count: "Transactions",
    voucher_lines: "Voucher Lines",
    gross_expense: "Gross Expense",
    credits_adjustments: "Credits / Adjustments",
    net_expense: "Net Expense",
    top_departments: "Top Departments",
    top_account_groups: "Top Account Groups",
    top_accounts: "Top Accounts",
    biggest_increase_vs_previous: "Biggest Increase vs Previous Period",
    top_groups: "Top Groups",
    payee: "Payee",
    back: "Back",
    quick_ranges: "Quick Ranges",
    this_month: "This Month",
    last_month: "Last Month",
    last_3_months: "Last 3 Months",
    year_to_date: "Year to Date",
    goods_receipt_note: "Goods Receipt Note",
    goods_receipt_note_voucher: "Goods Receipt Note Voucher",
    goods_receipt_note_description:
      "Record received raw material quantities when rates are not finalized yet.",
    general_purchase: "General Purchase",
    general_purchase_voucher: "General Purchase Voucher",
    general_purchase_description:
      "Record supplier invoice for cash or credit and auto-reference open GRNs.",
    purchase_invoice: "General Purchase",
    purchase_order: "Purchase Order",
    purchase_return: "Purchase Return",
    purchase_return_voucher: "Purchase Return Voucher",
    returnables: "Returnables",
    returnable_dispatch_voucher: "Dispatch (Outward)",
    returnable_receipt_voucher: "Receipt (Return Inward)",
    gate_pass: "Gate Pass",
    expected_return_date: "Expected Return Date",
    rgp_outward_reference: "RGP-Outward Reference",
    select_outward_reference: "Select Outward Reference",
    item_name: "Item Name",
    item_type: "Item Type",
    select_item: "Select Item",
    select_item_type: "Select Item Type",
    select_condition: "Select Condition",
    condition_at_dispatch: "Condition At Dispatch",
    condition_on_return: "Condition On Return",
    sent_qty: "Qty Sent",
    balance_pending: "Balance Pending",
    received_quantity: "Received Quantity",
    returnable_status: "Returnable Status",
    ref_line: "Ref Line",
    recent_vouchers: "Recent Vouchers",
    vr_no: "VR No",
    no_data: "No data found.",
    generic_error: "Something went wrong. Please try again.",
    purchase_return_description:
      "Record returned raw materials against supplier and reason.",
    raw_material: "Raw Material",
    select_raw_material: "Select Raw Material",
    select_supplier: "Select Supplier",
    payment_type: "Payment Type",
    cash_purchase: "Cash Purchase",
    credit_purchase: "Credit Purchase",
    cash_paid_account: "Cash Paid Account",
    grn_reference: "GRN Reference",
    auto_select_open_grn: "Auto select from open GRN quantities",
    open_qty: "Open Qty",
    deliver_qty: "Deliver Qty",
    select_grn_lines: "Select at least one GRN line.",
    single_grn_voucher_only: "Select GRN lines from a single voucher.",
    single_outward_voucher_only:
      "Select outward reference lines from a single voucher.",
    reason: "Reason",
    return_reason: "Return Reason",
    select_reason: "Select Reason",
    select_department: "Select Department",
    select_labour: "Select Labour",
    select_sku: "Select SKU",
    dcv_departments_completed: "Departments Completed",
    dcv_add_department: "Add department",
    dcv_labour_required_for_department:
      "Select a labour for {department}, or remove that department.",
    dcv_no_rated_articles_for_department:
      "No articles are rated for every selected department. Check the labour rates for {department}.",
    cash_account_required: "Cash account is required for cash purchase.",
    return_reason_damaged: "Damaged",
    return_reason_wrong_item: "Wrong Item",
    return_reason_quality_issue: "Quality Issue",
    return_reason_excess_qty: "Excess Quantity",
    return_reason_rate_dispute: "Rate Dispute",
    return_reason_late_delivery: "Late Delivery",
    return_reason_other: "Other",
    supplier_reports: "Supplier Reports",
    supplier_balance_information: "Supplier Balance Information",
    supplier_balances_report_purpose_tooltip:
      "Shows payable balance by supplier as of a selected date.",
    supplier_listings: "Supplier Listings",
    supplier_listings_purpose_tooltip:
      "Directory view of suppliers and their classification details.",
    supplier_ledger_report: "Supplier Ledger Report",
    supplier_ledger_report_purpose_tooltip:
      "Shows supplier-wise transaction ledger with running payable movement.",
    supplier_balances_report: "Supplier Balances Report",
    supplier_analysis: "Supplier Analysis",
    supplier_analysis_purpose_tooltip:
      "Compares purchase rates for the same article across suppliers — highlights the cheapest source, the money spent above it (potential savings), supplier spend, and rates running above weighted-average cost.",
    by_article: "By Article",
    by_supplier: "By Supplier",
    only_multi_supplier_articles: "Only multi-supplier articles",
    min_price_spread_pct: "Min price spread %",
    articles_purchased: "Articles Purchased",
    multi_supplier_articles: "Multi-Supplier Articles",
    potential_savings: "Potential Savings",
    num_suppliers: "Suppliers",
    total_quantity: "Total Qty",
    total_spend: "Total Spend",
    min_rate: "Min Rate",
    max_rate: "Max Rate",
    avg_rate: "Avg Rate",
    last_rate: "Last Rate",
    price_spread: "Spread %",
    article: "Article",
    articles_supplied: "Articles",
    cheapest_supplier: "Cheapest Supplier",
    dearest_supplier: "Highest Supplier",
    above_wac: "Above Avg Cost",
    above_wac_tooltip:
      "This supplier's average rate is above the item's weighted-average cost.",
    vs_cheapest: "vs Cheapest",
    rate_premium_vs_cheapest: "Avg Premium vs Cheapest",
    weighted_avg_cost: "Weighted Avg Cost",
    labour_ledger_report: "Labour Ledger Report",
    labour_ledger_report_purpose_tooltip:
      "Shows labour-wise transaction ledger with running balances.",
    labour_balances_report: "Labour Balances Report",
    labour_balances_report_purpose_tooltip:
      "Shows current payable/receivable balance by labour.",
    employee_ledger_report: "Employee Ledger Report",
    employee_ledger_report_purpose_tooltip:
      "Shows employee-wise transaction ledger with running balances.",
    breakdown_by_category: "Breakdown by Category",
    employee_balances_report: "Employee Balances Report",
    employee_balances_report_purpose_tooltip:
      "Shows current payable/receivable balance by employee.",
    employee_balance_payments_label: "Payments & Ledger Adjustments",
    employee_balance_credit_purchases_label: "Staff Credit Purchases",
    commission_ledger_report: "Commission Ledger",
    report_not_configured_yet: "This report is not configured yet.",
    purchase_reports: "Purchase Report",
    purchase_reports_purpose_tooltip:
      "Analyzes purchases by party, material, quantity, and amount.",
    pending_grn_report: "Pending GRN (Unbilled)",
    pending_grn_report_purpose_tooltip:
      "Lists GRN lines across all suppliers/branches whose received quantity has not yet been fully billed via a General Purchase Voucher.",
    pending_grn_report_quantity_only_note:
      "This report shows quantities only. GRN lines are not priced yet, so no valuation total is shown.",
    days_pending: "Days Pending",
    billed_qty: "Billed Qty",
    pending_qty: "Pending Qty",
    grn_qty: "GRN Qty",
    abnormal_loss: "Abnormal Loss",
    abnormal_loss_voucher: "Abnormal Loss Voucher",
    finished_production_voucher: "Finished Production Voucher",
    semi_finished_production_voucher: "Semi-Finished Production Voucher",
    department_completion_voucher: "Department Completion Voucher",
    consumption_voucher: "Consumption Voucher",
    labour_production_voucher: "Labour Production Voucher",
    production_planning_voucher: "Production Planning Voucher",
    finished_production_voucher_description:
      "Record finished production and automatically generate related consumption and labour vouchers.",
    semi_finished_production_voucher_description:
      "Record semi-finished production and automatically generate related consumption and labour vouchers.",
    department_completion_voucher_description:
      "Record department-wise completed quantity and push it into WIP pool.",
    consumption_voucher_description:
      "Auto-generated consumption voucher linked to approved production vouchers.",
    labour_production_voucher_description:
      "Auto-generated labour voucher linked to approved production vouchers.",
    production_planning_voucher_description:
      "Plan future production quantities without posting consumption or labour.",
    production_reports: "Production Reports",
    production_reports_purpose_tooltip:
      "Entry point for production, planning, and pending flow reports.",
    production_control_report: "Production Report",
    production_control_report_purpose_tooltip:
      "Tracks approved production output by voucher, SKU, and department.",
    consumption_report: "Consumption Report",
    consumption_report_purpose_tooltip:
      "Shows approved consumption voucher movement by department and stock item.",
    planned_consumption: "Planned Consumption",
    planned_consumption_purpose_tooltip:
      "Compares planned production against BOM-based expected material consumption.",
    department_wip_report: "Department-wise Pending Production Report",
    department_wip_report_purpose_tooltip:
      "Shows stage-wise pending production using previous-stage net WIP balance.",
    report_usage_help: "How to Use This Report",
    department_wip_report_usage_point_1:
      "Use As Of Date as the snapshot cutoff for pending calculation.",
    department_wip_report_usage_point_2:
      "Pending for a department is taken from previous-stage net balance (IN minus OUT).",
    department_wip_report_usage_point_3:
      "Loss, consumption, and conversion OUT movements are already deducted from pending.",
    department_wip_balances_report: "Department WIP Balances Report",
    department_wip_balances_report_purpose_tooltip:
      "Shows current department WIP balances by SKU and branch as of selected date.",
    department_wip_ledger_report: "Department WIP Ledger Report",
    department_wip_ledger_report_purpose_tooltip:
      "Shows movement ledger and closing balance for selected department and SKU.",
    as_of_date: "As Of Date",
    aging_bucket: "Aging Bucket",
    pending_articles: "Pending Articles",
    avg_aging_days: "Avg Aging (Days)",
    max_aging_days: "Max Aging (Days)",
    pending_pairs: "Pending Pairs",
    pending_dozen: "Pending Dozen",
    opening_pairs: "Opening Pairs",
    in_pairs: "In Pairs",
    out_pairs: "Out Pairs",
    closing_pairs: "Closing Pairs",
    closing_dozen: "Closing Dozen",
    sku_count: "SKU Count",
    open_ledger: "Open Ledger",
    movement: "Movement",
    in_movement: "IN",
    out_movement: "OUT",
    production_type: "Production Type",
    loss_type: "Loss Type",
    plan_kind: "Plan Kind",
    voucher_lines_required: "Voucher lines are required.",
    is_required: "is required",
    must_be_positive: "must be greater than zero",
    inventory_voucher: "Inventory Voucher",
    opening_stock_voucher: "Opening Stock Voucher",
    stock_count: "Stock Count",
    stock_count_adjustment_voucher: "Stock Count Voucher",
    stock_transfer: "Stock Transfer",
    reason_notes: "Reason Notes",
    system_stock_qty: "System Stock Qty",
    physical_stock_qty: "Physical Stock Qty",
    difference_qty: "Difference Qty",
    amount_difference: "Amount Difference",
    inventory_reports: "Inventory Reports",
    inventory_reports_purpose_tooltip:
      "Entry point for stock valuation and stock balance reporting.",
    stock_amount_report: "Stock Amount Report",
    stock_amount_report_purpose_tooltip:
      "Shows stock quantity, rate, and amount by filters and view type.",
    stock_balances_report: "Stock Balances Report",
    stock_balances_report_purpose_tooltip:
      "Shows stock quantities only (without values) by selected filters.",
    stock_ledger_report: "Stock Ledger Report",
    stock_movement_report: "Stock Movement Report",
    stock_transfer_report: "Stock Transfer Report",
    stock_transfer_report_purpose_tooltip:
      "Shows approved stock transfer in/out movement with branch, voucher, and SKU level filters.",
    dead_stock_report: "Slow-Moving / Dead Stock Report",
    dead_stock_report_purpose_tooltip:
      "Shows closing stock quantity and value against quantity sold over a selected period, to identify slow-moving and dead stock articles.",
    stock_count_accuracy_report: "Stock Count Accuracy Report",
    stock_count_accuracy_report_purpose_tooltip:
      "Trends how closely blind physical counts matched the system over time (week/month/year), split by category. Shows the trade-off between total unit (dozen) difference and total value difference. Value is the selling price (sale rate) of finished/semi-finished goods; raw materials use their latest purchase rate, since they are never sold.",
    period_grain: "Period Grain",
    accuracy_trend: "Accuracy Trend",
    quantity_accuracy: "Quantity Accuracy",
    value_accuracy: "Value Accuracy",
    unit_difference: "Unit Difference",
    value_difference: "Value Difference",
    total_value_difference: "Total Value Difference",
    total_dozen_difference: "Total Dozen Difference",
    difference_basis: "Difference Basis",
    difference_basis_absolute: "Absolute (total mismatch)",
    difference_basis_net: "Net (offsetting)",
    difference_basis_tooltip:
      "How over-counts and under-counts are added up. Absolute counts every miscount as an error so nothing cancels — this is true counting accuracy. Net lets over-counts and under-counts offset each other, matching the net adjustment on the count voucher's total row. Absolute is always greater than or equal to Net.",
    lines_counted: "Lines Counted",
    min_closing_qty: "Minimum Closing Qty",
    dead_stock_only: "Dead Stock Only",
    qty_sold_period: "Qty Sold (Period)",
    turnover_ratio: "Turnover Ratio",
    turnover_ratio_tooltip:
      "Qty Sold in the period divided by Closing Qty. Higher means faster-moving; near 0 means the article is barely selling relative to what's in stock.",
    days_of_stock_cover: "Days of Stock Cover",
    days_of_stock_cover_tooltip:
      "At the current average daily sales pace, how many days the closing stock would last. Higher means slower-moving; N/A means there were no sales in the period.",
    closing_qty: "Closing Qty",
    closing_value: "Closing Value",
    total_skus: "Total SKUs",
    dead_stock_sku_count: "Dead Stock SKUs",
    dead_stock_value: "Dead Stock Value",
    sort_by: "Sort By",
    sort_closing_qty_desc: "Most Overstocked First (Highest Qty)",
    sort_turnover_ratio_asc: "Slowest Moving First (Lowest Turnover)",
    sort_stock_value_desc: "Highest Value Tied Up First",
    stock_status_dead: "Dead",
    stock_status_slow: "Slow Moving",
    stock_status_healthy: "Healthy",
    no_sales_in_period: "No sales in period",
    not_applicable_short: "N/A",
    packaging: "Packaging",
    pair_quantity: "Pair Quantity",
    qty_in: "Qty In",
    qty_out: "Qty Out",
    system_qty: "System Qty",
    counted_stock: "Counted Stock",
    amount_diff: "Amount Diff",
    select_product_group_first: "Please select a product group before saving.",
    fill_all_quantities:
      "Please enter a counted quantity for every article. Enter 0 if none were found.",
    articles_missing_added:
      "Some articles with stock were not in the list and have been added below. Please enter their counted quantity before confirming.",
    reconcile_articles_failed:
      "Unable to verify the article list before saving. Please check your connection and try again.",
    transfer_status: "Transfer Status",
    partially_approved: "Partially Approved",
    ref_bill_no: "Ref/Bill No",
    voucher_count: "Voucher Count",
    mixed: "Mixed",
    dispatch_date: "Dispatch Date",
    received_date: "Received Date",
    stock_ledger_report_purpose_tooltip:
      "Shows stock movement ledger with opening, inward, outward, and closing balances for selected stock type and item.",
    stock_movement_report_purpose_tooltip:
      "Shows opening, production, purchase, sale, adjustment, and closing stock movement for selected filters.",
    stock_ledger_error_select_date_range:
      "Please select a valid date range to load Stock Ledger report.",
    stock_ledger_error_select_stock_item:
      "Please select a SKU, Article, or Raw Material to load Stock Ledger report.",
    stock_item_level: "Select By",
    sale_rate_basis: "Sale Basis",
    cost_rate_basis: "Cost Basis",
    returnables: "Returnables",
    returnable_reports: "Returnable Reports",
    pending_returnables: "Pending Returnables",
    pending_returnables_purpose_tooltip:
      "Shows open returnable cases pending return from counterparties.",
    overdue_returnables: "Overdue Returnables",
    overdue_returnables_purpose_tooltip:
      "Shows overdue returnable cases and vendor performance indicators.",
    returnables_vendor_dispatched_qty: "Dispatched Qty",
    returnables_vendor_returned_qty: "Returned Qty",
    returnables_vendor_open_qty: "Open Qty",
    returnables_vendor_overdue_open_qty: "Overdue Open Qty",
    returnables_vendor_avg_cycle_days: "Avg Cycle Days",
    returnables_vendor_on_time_rate: "On-Time Return Rate",
    returnables_vendor_open_cases: "Open Cases",
    returnables_vendor_condition_mismatch_cases: "Condition Mismatch Cases",
    returnables_vendor_risk_level: "Risk Level",
    sales_voucher: "Sales Voucher",
    sales_return: "Sales Return",
    sales_order: "Sales Order",
    sales_voucher_description:
      "Record direct sales or deliveries against sales orders with cash/credit handling.",
    sales_order_description:
      "Record customer sales orders with pending delivery quantities.",
    sales_reports: "Sales Reports",
    customer_reports: "Customer Reports",
    customer_balance_information: "Customer Balance Information",
    customer_balances_report_purpose_tooltip:
      "Shows receivable/payable balance by customer as of selected date.",
    customer_balances_report: "Customer Balances Report",
    customer_ledger_report: "Customer Ledger Report",
    customer_ledger_report_purpose_tooltip:
      "Shows customer-wise transaction ledger with running balances.",
    customer_listings: "Customer Listings",
    customer_listings_purpose_tooltip:
      "Directory view of customers and their grouping details.",
    sales_order_report: "Sales Order Report",
    sales_order_report_purpose_tooltip:
      "Tracks sales orders, delivered quantity, and remaining pending quantity.",
    sales_report: "Sales Report",
    // --- MISSING DESCRIPTIONS & UI STRINGS ---
    labour_rates_description: "Manage size and department-wise labour rates for production items.",
    editing_rates_title: "Editing Rates:",
    editing_rates_description: "Update the Pair Sale Rate for existing variants below.",
    sales_report_purpose_tooltip:
      "Analyzes sales performance by voucher, party/account, and article.",
    sale_return_report: "Sale Return Report",
    sale_return_report_purpose_tooltip:
      "Analyzes returned sales quantities and values by filters.",
    customer_contact_analysis: "Customer Contact Analysis",
    customer_analysis: "Customer Analysis",
    analyze_by: "Analyze By",
    by_phone: "By Phone Number",
    by_name: "By Name",
    total_dozens: "Total Dozens",
    days_since_last_order: "Days Since Last Order",
    not_ordered_in_last_days: "Not Ordered In Last (Days)",
    total_bill_amount_range: "Total Bill Amount Range",
    min_amount: "Min",
    max_amount: "Max",
    sort_ascending: "Sort ascending",
    sort_descending: "Sort descending",
    customer_contact_analysis_purpose_tooltip:
      "Summarizes customer contact and billing behavior over selected dates.",
    sales_order_report: "Sales Order Report",
    sales_report: "Sales Report",
    sale_return_report: "Sale Return Report",
    sales_discount_report: "Sales Discount Report",
    sales_discount_report_purpose_tooltip:
      "Shows discount impact by voucher/customer to monitor margin leakage.",
    primary_customer_name: "Primary Customer Name",
    total_bill_amount: "Total Bill Amount",
    highest_bill: "Highest Bill",
    bill_count: "Bill Count",
    last_purchase_date: "Last Purchase Date",
    product_groups_bought: "Product Groups Bought",
    pending_delivery_qty: "Pending Delivery Qty",
    remaining_qty: "Remaining Qty",
    select_customer: "Select Customer",
    select_salesman: "Select Salesman",
    salesman: "Salesman",
    select_sales_order: "Select Sales Order",
    select_article: "Select Article",
    sale_mode: "Sale Mode",
    sale_mode_direct: "Direct Sale",
    sale_mode_from_so: "From Sales Order",
    cash_sale: "Cash Sale",
    credit_sale: "Credit Sale",
    customer_name: "Customer Name",
    sales_order_link: "Sales Order Link",
    sales_order_line: "Sales Order Line",
    payment_due_date: "Payment Due Date",
    advance_receive: "Advance Payment Received",
    receive_into_account: "Payment Received Account",
    receive_into_account_if_any: "Payment Received Account (if any)",
    advance_received_amount: "Advanced Received Amount",
    payment_received_amount: "Payment Received Amount",
    payment_received_amount_if_any: "Payment Received Amount (if any)",
    current_payment_received: "Current Payment Received",
    sales_order_advance_received: "Sales Order Advance Received",
    sales_order_previous_payments_received:
      "Previous Payments Received for this Order",
    sales_order_total_amount: "Total Order Amount",
    sales_order_total_received_with_current:
      "Total Received (Sales Order + Current)",
    sales_order_total_received_for_order: "Total Received for this Order",
    current_voucher_amount: "Current Voucher Amount",
    remaining_receivable: "Remaining Receivable",
    error_advance_receive_enabled_no_amount:
      "Advance receive is enabled but no advanced payment amount was entered.",
    error_cash_sale_no_advanced_amount:
      "Cash sale requires Advanced Received Amount.",
    error_current_payment_exceeds_receivable:
      "Current payment exceeds remaining receivable for this sales order.",
    delivery_method: "Delivery Method",
    customer_pickup: "Customer Pickup",
    our_delivery: "Our Delivery",
    extra_discount: "Extra Discount",
    total_sales_amount: "Total Sales Amount",
    total_returns_amount: "Total Returns Amount",
    current_delivery_amount: "Current Delivery Amount",
    outstanding_for_current_delivery: "Outstanding for Current Delivery",
    final_amount: "Final Amount",
    remaining_amount: "Remaining Amount",
    sale_qty: "Sale Qty",
    return_qty: "Return Qty",
    pair_discount: "Pair Discount",
    total_discount: "Total Discount",
    pairs: "Pairs",
    loose: "Loose",
    packed: "Packed",
    print_gate_pass: "Print Gate Pass",
    thank_you_for_your_visit: "THANK YOU FOR YOUR VISIT",
    prepared_by: "Prepared By",
    checked_by: "Checked By",
    approved_by: "Approved By",
    auto_translate: "Auto Translate",
    translate_to_urdu: "Translate to Urdu",
    translation_fetching: "Fetching translation...",
    translation_idle: "Click Auto Translate to fill Urdu name",
    translation_ready: "Translated",
    translation_failed: "Translation unavailable",
    tooltip_account_type:
      "Main accounting classification (Asset, Liability, Equity, Revenue, Expense).",
    tooltip_code: "Short code used in reports and filtering.",
    tooltip_contra: "Offsets the balance of its parent group.",
    help_unit_code: "Short unique key used by the system (e.g., PCS, KG).",
    help_unit_name: "Descriptive name shown on reports and documents.",
    modules: "Modules",
    overview: "Overview",
    context: "Context",
    changed_fields: "Changed Fields",
    approved_values: "Approved Values",
    decision: "Decision",
    requested_entity: "Requested Entity",
    applied_entity: "Applied Entity",
    request_type: "Request Type",
    entity_id: "Entity ID",
    requested_by: "Requested By",
    old_value: "Old Value",
    new_value: "New Value",
    before: "Before",
    after: "After",
    user: "User",
    page: "Page",
    source: "Source",
    today: "Today",
    last_7_days: "Last 7 Days",
    last_30_days: "Last 30 Days",
    loading: "Loading",
    expand: "Expand",
    collapse: "Collapse",
    created_by: "Created By",
    created_at: "Created At",
    basic_info: "Basic Info",
    config: "Config",
    add_row: "Add Row",
    usage_help: "Usage Help",
    generated_combinations: "Generated Combinations",
    select_options_to_generate: "Select options to generate",
    no_variant_dimensions: "No size / colour",
    edit_rates: "Edit Rates",
    packing: "Packing",
    sku: "SKU",
    previous_rate: "Previous Rate",
    previous_dozen_rate: "Previous Dozen Rate",
    shown_rows_totals: "Totals for shown rows",
    balance: "Balance",
    no_labours_found_for_department:
      "No active labours found for selected department.",
    bom_error_snapshot_mismatch:
      "Draft snapshot mismatch. Please refresh and retry.",
    bom_error_department_must_be_production:
      "Selected department must be an active Production department.",
    bom_error_labour_department_invalid:
      "Selected labour is not valid for this department.",
    bom_error_variant_value_invalid_json: "Invalid variant value payload.",
    add_branch: "Add Branch",
    manage_permissions: "Manage Permissions",
    account_access: "Account Access",
    account_access_subtitle:
      "Control which accounts this user can't view in account activity.",
    account_access_subtitle_role:
      "Baseline account-activity restrictions for every user with this role. Individual users can override these.",
    account_access_financial_reports_context:
      "Account Activity, Employee & Labour Ledger restrictions",
    restriction_level: "Restriction Level",
    account_access_restriction_allow: "Allow (override role)",
    account_access_restriction_summary: "Block Details Only",
    account_access_restriction_details: "Block Summary + Details",
    account: "Account",
    employee: "Employee",
    ledger_entity: "Account / Employee / Labour",
    select_ledger_entity: "Select account, employee or labour",
    entity_access_restriction_allow: "Allow (override role)",
    entity_access_restriction_blocked: "Blocked (no ledger access)",
    block_summary: "Block Summary",
    block_view_details: "Block View Details",
    account_details_access_limited:
      "Details are not allowed for the selected account. Summary is available.",
    account_access_saved: "Account access saved.",
    account_access_save_failed: "Failed to save account access.",
    user_not_found: "User not found.",
    edit_role: "Edit Role",
    field_required: "This field is required.",
    error_branch_code_exists: "Branch code already exists.",
    branch_not_found: "Branch not found.",
    error_select_branch: "Please select a branch.",
    error_invalid_account_group: "Invalid account group selected.",
    error_invalid_posting_class: "Invalid posting class selected.",
    unit_code_exists: "Unit code already exists.",
    error_unit_code_locked: "Unit code cannot be changed.",
    error_rm_uom_change_approved_bom: "Cannot change unit: this raw material is used in an approved BOM and no UOM conversion rule exists",
    error_select_party_group: "Please select party group.",
    error_party_group_type: "Party type does not match selected group.",
    error_select_city: "Please select city.",
    error_select_phone: "Please enter at least one phone number.",
    opening_balance: "Opening Balance",
    opening_balance_amount: "Amount",
    opening_balance_date: "As of Date",
    opening_balance_direction: "Balance Type",
    opening_balance_they_owe: "They owe us",
    opening_balance_we_owe: "We owe them",
    help_opening_balance:
      "Optional. Records what this party already owes (or is owed) as a Journal Voucher dated below. Leave blank if there is no prior balance.",
    error_opening_balance_amount: "Opening balance must be a positive amount.",
    error_opening_balance_date: "Please select a valid opening balance date.",
    error_opening_balance_future_date:
      "Opening balance date cannot be in the future.",
    error_opening_balance_party_type:
      "An opening balance can only be set for a customer or a supplier.",
    error_opening_balance_post_failed:
      "The party was saved, but its opening balance could not be posted:",
    deleted_successfully: "Deleted successfully.",
    error_no_target_skus_found: "No target SKUs found for selected filters.",
    error_select_article_type: "Please select article type.",
    error_invalid_article_type: "Invalid article type selected.",
    error_select_rate_type: "Please select rate type.",
    error_dcv_missing_labour_rate_for_sku:
      "Line {line}: Labour rate is missing for {sku}. Please add this Labour + Department + SKU in Labour Rates.",
    dcv_no_rated_skus_for_labour:
      "No rated articles for this labour + department",
    approval_pending_subject: "Pending Approval",
    approval_pending_details: "Your request is submitted and pending approval.",
    approval_request_id: "Approval Request ID",
    approval_request: "Approval Request",
    audit_logs_description: "Track system activity and changes.",
    branch_name_ur: "Branch Name (Urdu)",
    name_ur: "Name (Urdu)",
    role_name_ur: "Role Name (Urdu)",
    choose_option_top_right: "Choose option from top-right.",
    dismiss: "Dismiss",
    notifications: "Notifications",
    mark_all_read: "Mark all read",
    no_notifications: "No notifications",
    new_approval_request: "New approval request",
    proceed_change: "Proceed with change",
    permanent_delete_message: "This action permanently deletes the record.",
    conversion_same_units: "From and To units cannot be same.",
    conversion_factor: "Conversion factor must be greater than zero.",
    conversion_exists: "Conversion already exists.",
    view_pending_approval: "View pending approval",
    error_select_commission_basis: "Please select commission basis.",
    success_bulk_commission_saved_counts:
      "Created: {created}, Updated: {updated}.",
    success_bulk_labour_rate_saved_counts:
      "Created: {created}, Updated: {updated}.",
    error_group_subgroup_only_for_bulk_commission:
      "For this screen, group/sub-group commission changes are allowed only via bulk save.",
    generic_error: "Error.",
    error_invalid_bulk_commission_payload: "Invalid bulk commission payload.",
    success_bulk_commission_saved: "Bulk commission saved successfully.",
    saved: "Saved",
    error_invalid_bulk_labour_rate_payload: "Invalid labour rate payload.",
    success_bulk_labour_rate_saved: "Bulk labour rates saved successfully.",
    labour_rate_copy_button: "Copy rates from another labour",
    labour_rate_copy_title: "Copy rates from another labour",
    labour_rate_copy_subtitle:
      "Copies one labour's article rates onto others. Existing rates are never touched unless you choose Overwrite.",
    labour_rate_copy_source: "Copy FROM labour",
    labour_rate_copy_targets: "Copy TO labour(s)",
    labour_rate_copy_targets_col: "Targets",
    labour_rate_copy_select_source_first: "Select a source labour first",
    labour_rate_copy_no_departments: "This labour has no rates to copy.",
    labour_rate_copy_no_rates: "This labour has no rates in that department.",
    labour_rate_copy_nothing:
      "Nothing to copy — every article already has this rate.",
    labour_rate_copy_narrow: "Narrow what to copy (optional)",
    labour_rate_copy_clear_filters: "Clear filters",
    labour_rate_copy_pick_prompt:
      "Pick a source labour, a department and at least one target.",
    labour_rate_copy_will_copy:
      "{articles} articles → {targets} labour(s) = {writes} rates",
    labour_rate_copy_showing:
      "Showing {shown} of {total} articles. All of them are copied.",
    labour_rate_copy_conflict_hint:
      "Articles the target already has a different rate for:",
    labour_rate_copy_skip: "Skip them",
    labour_rate_copy_overwrite: "Overwrite with the source rate",
    labour_rate_copy_state_new: "new",
    labour_rate_copy_state_conflict: "already has a rate",
    labour_rate_copy_state_identical: "same rate",
    labour_rate_copy_blocked: "Cannot receive this copy:",
    labour_rate_copy_not_assigned: "not assigned to this department",
    labour_rate_copy_inactive: "inactive",
    labour_rate_copy_out_of_scope: "outside your branches",
    labour_rate_copy_scope_wide:
      "group/subgroup fallback rate(s) cannot be copied — add them manually.",
    labour_rate_copy_two_requests:
      "Mixed rate types — this creates one approval request per rate type.",
    labour_rate_copy_apply: "Copy rates",
    labour_rate_copy_applied: "Rates copied",
    error_labour_rate_copy_nothing:
      "Nothing to copy with the current selection.",
    error_labour_rate_copy_too_large:
      "Too many rates to copy at once (limit {limit}). Narrow the selection.",
    error_select_target_labour: "Please select at least one target labour.",
    no_records_found: "No records found",
    uom_conversion_help:
      "Define how one unit converts into another (e.g., 1 BOX = 10 PCS).",
    add_conversion: "Add Conversion",
    from_unit: "From Unit",
    to_unit: "To Unit",
    select_unit: "Select unit",
    select_option: "Select option",
    select_all: "Select all",
    applies_to_labours: "Applies To Labours",
    factor: "Factor",
    error_add_valid_purchase_rate:
      "Please add at least one valid purchase rate.",
    select_module: "Select a Module",
    select_module_approval_rules:
      "Select a module from the sidebar to view approval rules.",
    permissions_subtitle: "Manage user and role access levels",
    all_modules: "All Modules",
    select_module_permissions:
      "Select a module from the sidebar to view and edit its permissions.",
    read_only: "Read-only",
    permissions_read_only_hint:
      "You have access to view permissions, but you cannot edit them.",
    permissions_tip_view:
      "Grants permission to open this module. Required for any other action.",
    permissions_tip_navigate: "Allows navigating through existing records..",
    permissions_tip_load:
      "Allows loading report data using the selected filters.",
    permissions_tip_view_details:
      "Allows opening voucher/invoice drill-down links from report rows.",
    permissions_tip_create: "Enables the Add New form to save new entries.",
    permissions_tip_edit:
      "Unlocks the ability to change data in existing records.",
    permissions_tip_deactivate: "Enables the option to deactivate records.",
    permissions_tip_delete: "Permanently removes records.",
    permissions_tip_approve: "Grants authority to finalize a record status.",
    permissions_tip_print: "Enables report print output.",
    permissions_tip_download: "Enables the Download and Export buttons.",
    permissions_tip_export_excel_csv:
      "Allows exporting report output to Excel/CSV files.",
    permissions_tip_filter_all_branches:
      "Allows filtering reports across all branches instead of own branch only.",
    permissions_tip_view_cost_fields:
      "Allows viewing cost/rate sensitive columns in reports.",
    view_details: "View Details",
    export_excel_csv: "Export Excel/CSV",
    filter_all_branches: "All Branch Filters",
    view_cost_fields: "View Cost Fields",
    groups_description:
      "Manage groups used across products, parties, accounts, and departments.",
    product_groups_description: "Define RM/SFG/FG visibility groups.",
    party_groups_description: "Segment customers and suppliers.",
    account_groups_description: "Subgroups under standard COA headings.",
    departments_description: "Production vs non-production cost centers.",
    open: "Open",
    language: "Language",
    english: "English",
    urdu: "Urdu",
    pair_rate: "Pair Rate",
    dozen_rate: "Dozen Rate",
    variants: "Variants",
    advanced_filters: "Advanced Filters",
    average_dozen_discount: "Average Dozen Discount",
    average_pair_discount: "Average Pair Discount",
    bom_error_labour_rate_global_missing:
      "Global labour rate is missing for one or more selected lines.",
    close_date: "Close Date",
    complete_date: "Complete Date",
    daily_discount_trend: "Daily Discount Trend",
    dcv_stage_auto_from_department:
      "Stage is auto-selected from the chosen department.",
    delivered_qty: "Delivered Qty",
    discount_pct: "Discount %",
    discount_pct_of_gross_sales: "Discount % of Gross Sales",
    discounted_vouchers: "Discounted Vouchers",
    dozen: "Dozen",
    draft: "Draft",
    draft_saved: "Draft saved successfully.",
    error_cash_settlement_must_equal_total:
      "Cash settlement must equal total amount.",
    gross_amount: "Gross Amount",
    gross_sales_before_discount: "Gross Sales Before Discount",
    high_discount_alerts: "High Discount Alerts",
    highest_discount_voucher: "Highest Discount Voucher",
    invoice: "Invoice",
    line: "Line",
    line_discount_total: "Line Discount Total",
    method: "Method",
    net_amount: "Net Amount",
    net_sales_after_discount: "Net Sales After Discount",
    normal_loss_pct: "Normal Loss %",
    open_approval: "Open Approval",
    ordered_qty: "Ordered Qty",
    path: "Path",
    payment_account: "Payment Account",
    policy_breach_count: "Policy Breach Count",
    policy_excess_discount: "Policy Excess Discount",
    policy_limit_exceeded: "Policy Limit Exceeded",
    product: "Product",
    refund_amount: "Refund Amount",
    refund_due: "Refund Due",
    sales_type: "Sales Type",
    select_stage: "Select Stage",
    serial_no: "Serial No",
    stage: "Stage",
    top_customers_by_discount: "Top Customers by Discount",
    top_items_by_discount: "Top Items by Discount",
    top_salesmen_by_discount: "Top Salesmen by Discount",
    total_dozen_sold: "Total Dozen Sold",
    total_pairs_sold: "Total Pairs Sold",
    unit: "Unit",
    voucher_count: "Voucher Count",
    voucher_discount_details: "Voucher Discount Details",
    walk_in_customer: "Walk-in Customer",
    add_new_combinations: "Add Variants",
    variants_sent_approval: "Variants will be added once approved.",
  },
  ur: {
  sfg_cost_pending: "لاگت کا تعین باقی ہے (0)",
  sfg_transfer_cost_invalid: "نیم تیار مال کی منتقلی کی لاگت درست نہیں ہے۔ وصولی سے پہلے روانگی کی مالیت کا جائزہ لیں۔",
  sfg_transfer_cost_missing: "اس نیم تیار مال کی قابل استعمال اسٹاک لاگت موجود نہیں۔ نئے منفی اسٹاک ٹرانسفر کے لیے خام مال اور مزدوری کی شرحوں کے ساتھ منظور شدہ بی او ایم درج کریں۔ اگر اسٹاک موجود ہے مگر اس کی مالیت نہیں، تو پہلے پیداوار یا ابتدائی اسٹاک کی لاگت درست کریں۔",
  sfg_bom_cost_incomplete: "منظور شدہ نیم تیار مال کے بی او ایم کی لاگت نامکمل ہے۔ منتقلی سے پہلے خام مال اور مزدوری کی شرحیں، اکائیوں کی تبدیلی اور متعلقہ نیم تیار اجزا کے بی او ایم چیک کریں۔",
  stock_value_adjustment: "اسٹاک کی مالیت کی درستگی (مقدار تبدیل نہیں ہوئی)",
  valuation_reconciliation: "سابقہ نیم تیار مال کی منتقلی کی مالیت درست کریں",
  valuation_preview_changed: "پیش نظارہ کے بعد اسٹاک ریکارڈ بدل گیا ہے۔ مالیت کا نیا پیش نظارہ بنا کر جائزہ لیں۔",
  valuation_unresolved: "اسٹاک کی کچھ لاگت یا پیداواری روابط واضح نہیں ہیں۔ درستگی سے پہلے پیش نظارہ کا جائزہ لیں۔",
  valuation_reconciled: "اسٹاک کی سابقہ مالیت درست کر دی گئی ہے۔ مقدار تبدیل نہیں ہوئی۔",
},
};

const MOJIBAKE_MARKERS =
  /[\u00C3\u00D8\u00D9\u00DB\u00E2\u00DA\u00A2\u20AC\u017E]/;
const ARABIC_SCRIPT = /[\u0600-\u06FF]/;
const REPLACEMENT_MARKER = /�/;
const CONTROL_GARBAGE = /[\u0080-\u009f]/;

const tryDecodeMojibake = (value) => {
  if (typeof value !== "string") return value;
  if (!MOJIBAKE_MARKERS.test(value)) return value;

  const score = (text) => {
    const mojibakeCount = (String(text || "").match(MOJIBAKE_MARKERS) || [])
      .length;
    const arabicCount = (String(text || "").match(ARABIC_SCRIPT) || []).length;
    const replacementCount = (String(text || "").match(/�/g) || []).length;
    return arabicCount * 12 - replacementCount * 30 - mojibakeCount * 8;
  };

  const decodeOnce = (text) => {
    try {
      return Buffer.from(String(text || ""), "latin1").toString("utf8");
    } catch (err) {
      return String(text || "");
    }
  };

  const candidates = [value];
  let current = value;
  for (let i = 0; i < 4; i += 1) {
    current = decodeOnce(current);
    if (!candidates.includes(current)) candidates.push(current);
  }

  let best = value;
  let bestScore = score(value);
  for (const candidate of candidates) {
    const candidateScore = score(candidate);
    if (candidateScore > bestScore) {
      best = candidate;
      bestScore = candidateScore;
    }
  }
  return best;
};

const normalizeTranslationMap = (map) => {
  const normalized = {};
  Object.entries(map || {}).forEach(([key, val]) => {
    normalized[key] = typeof val === "string" ? tryDecodeMojibake(val) : val;
  });
  return normalized;
};

const isCorruptedTranslation = (value) => {
  if (typeof value !== "string") return false;
  const text = String(value || "");
  return (
    MOJIBAKE_MARKERS.test(text) ||
    REPLACEMENT_MARKER.test(text) ||
    CONTROL_GARBAGE.test(text)
  );
};

const sanitizeUrduTranslations = (urMap, enMap) => {
  const next = { ...(urMap || {}) };
  Object.keys(enMap || {}).forEach((key) => {
    const current = next[key];
    if (typeof current !== "string") {
      next[key] = enMap[key];
      return;
    }

    const decoded = tryDecodeMojibake(current);
    if (!isCorruptedTranslation(decoded)) {
      next[key] = decoded;
      return;
    }

    next[key] = enMap[key] || decoded || current;
  });
  return next;
};

translations.ur = normalizeTranslationMap(translations.ur);

translations.ur = {
  ...translations.ur,
  add_user: "نیا صارف شامل کریں",
  edit_user: "صارف میں ترمیم کریں",
  manage_system_access: "سسٹم تک رسائی کا انتظام کریں",
  back_to_users: "صارفین پر واپس",
  leave_blank_keep:
    "(نیا پاس ورڈ دیں (موجودہ برقرار رکھنے کے لیے خالی چھوڑیں))",
  select_role: "رول منتخب کریں",
  assigned_branches: "تفویض شدہ برانچز",
  branch_access_hint: "صارف صرف تفویض شدہ برانچز کا ڈیٹا دیکھ سکتا ہے۔",
  role: "رول",
  add_role: "نیا رول شامل کریں",
  manage_user_roles: "صارف رولز کا انتظام کریں",
  back_to_roles: "رولز پر واپس",
  role_name: "رول کا نام",
  configure_access_rights: "رسائی کے حقوق ترتیب دیں",
  user_overrides: "صارف اووررائیڈز",
  select_user: "صارف منتخب کریں",
  module: "ماڈیول",
  screen: "اسکرین",
  navigate: "نیویگیٹ",
  navigation: "نیویگیشن",
  report_table_view: "جدول کی صورت میں دیکھیں",
  dashboard_more_metrics: "مزید اعداد و شمار",
  dashboard_business_overview: "کاروباری جائزہ",
  dashboard_sections: "حصے",
  dashboard_fewer_metrics: "کم اعداد و شمار",
  menu: "مینو",
  toggle_theme: "روشن یا تاریک انداز تبدیل کریں",
  voucher: "واؤچر",
  report: "رپورٹ",
  view: "دیکھیں",
  create: "بنائیں",
  approve: "منظور کریں",
  approval_settings: "منظوری کی ترتیبات",
  approval_rules: "منظوری کے قواعد",
  inventory_negative_stock_overrides:
    "انوینٹری سیٹنگز: نیگیٹو اسٹاک کنٹرولڈ اووررائیڈز",
  inventory_negative_stock_overrides_help:
    "منتخب رولز یا صارفین کو مخصوص واؤچر کے لیے نیگیٹو اسٹاک بائی پاس کی اجازت دیں۔ یہ create/edit/delete منظوری پالیسیز کو بائی پاس نہیں کرتا۔",
  search_role_overrides: "رولز تلاش کریں...",
  search_user_overrides: "صارفین تلاش کریں...",
  no_roles_available: "کوئی فعال رول دستیاب نہیں۔",
  no_users_available: "کوئی فعال صارف دستیاب نہیں۔",
  inventory_negative_stock_no_vouchers:
    "نیگیٹو اسٹاک اووررائیڈ سیٹنگز کے لیے کوئی انوینٹری واؤچر دستیاب نہیں۔",
  requires_approval: "منظوری درکار",
  approval_submitted:
    "منظوری کی درخواست جمع ہو گئی ہے۔ منظوری کے بعد تبدیلی لاگو ہوگی۔",
  approval_sent:
    "تبدیلی کی درخواست منظوری کے لیے بھیج دی گئی ہے۔ منظوری کے بعد لاگو ہوگی۔",
  pending_voucher_draft_saved:
    "تبدیلیاں زیرِ التوا واؤچر پر محفوظ ہو گئی ہیں۔ پوسٹ ہونے کے لیے منظوری کے صفحے سے منظوری درکار ہے۔",
  notice: "اطلاع",
  approval_approved: "منظوری کی درخواست منظور ہو گئی ہے۔",
  approval_rejected: "منظوری کی درخواست مسترد کر دی گئی ہے۔",
  permission_denied: "اجازت نہیں ہے۔",
  error_invalid_id: "غلط شناخت۔",
  error_not_found: "ریکارڈ موجود نہیں۔",
  save_permissions: "اجازتیں محفوظ کریں",
  search_permissions: "اجازتیں تلاش کریں...",
  expand_all: "سب کھولیں",
  collapse_all: "سب بند کریں",
  branch_name: "برانچ نام",
  city: "شہر",
  is_active: "فعال ہے",
  save_changes: "تبدیلیاں محفوظ کریں",
  add_new_branch: "برانچ شامل کریں",
  brand: "INOVEX CORE",
  signed_in_as: "بطور داخل",
  branch: "برانچ",
  branch_changed_reload_confirm:
    "دوسرے ٹیب میں برانچ تبدیل ہو گئی ہے۔ کیا نئے برانچ کانٹیکسٹ کے ساتھ یہ صفحہ دوبارہ لوڈ کیا جائے؟ غیر محفوظ تبدیلیاں ضائع ہو جائیں گی۔",
  logout: "لاگ آؤٹ",
  language: "زبان",
  english: "انگریزی",
  urdu: "اردو",
  administration: "انتظامیہ",
  permissions: "اجازتیں",
  approvals: "منظوری",
  pending_approvals: "زیر التواء منظوری",
  master_data: "ماسٹر ڈیٹا",
  master_data_import: "ڈیٹا امپورٹ",
  master_data_import_description:
    "ایکسل شیٹ اپ لوڈ کریں، پہلے ڈرائی رن سے غلطیاں دیکھیں، پھر محفوظ ٹرانزیکشن کے ساتھ امپورٹ لاگو کریں۔",
  import_admin_mode: "ایڈمن اپلائی موڈ",
  import_non_admin_mode: "منظوری جمع کروانے کا موڈ",
  import_upload_file: "ایکسل ورک بک اپ لوڈ کریں",
  import_excel_file: "ایکسل فائل",
  import_last_file: "آخری منتخب فائل",
  import_targets: "امپورٹ ٹارگٹس",
  import_target_basic_master_data: "بیسک ماسٹر ڈیٹا",
  import_target_basic_master_data_desc:
    "یونٹس، سائز، کلرز، گریڈز، گروپس، شہر، محکمے، اور UOM کنورژنز۔",
  import_target_account_groups_desc:
    "اکاؤنٹ گروپس امپورٹ بمع اکاؤنٹ ٹائپ، اختیاری کوڈ، اور فعال حیثیت۔",
  import_target_accounts_desc:
    "اکاؤنٹس چارٹ امپورٹ بمع برانچ میپنگ اور پوسٹنگ کلاس ریزولوشن۔",
  import_target_parties_desc:
    "پارٹیز (کسٹمر/سپلائر) امپورٹ بمع شہر، گروپ، اور برانچ میپنگ۔",
  import_target_products_desc:
    "RM/SFG/FG آئٹمز امپورٹ بمع پروڈکٹ گروپ، سب گروپ، اور بیس یونٹ میپنگ۔",
  import_target_skus_desc:
    "FG/SFG ویریئنٹس کے لیے SKU امپورٹ، ڈائمنشن میچنگ اور سیل ریٹ اپڈیٹس کے ساتھ۔",
  import_dry_run: "ڈرائی رن چلائیں",
  import_apply_changes: "امپورٹ لاگو کریں",
  import_submit_for_approval: "منظوری کے لیے جمع کریں",
  import_non_admin_submit_notice:
    "نان ایڈمن صارف براہ راست اپلائی نہیں کر سکتا۔ یہ منظوری کے لیے بھیجا جائے گا۔",
  import_preview_summary: "ڈرائی رن خلاصہ",
  import_rows_read: "پڑھی گئی قطاریں",
  import_rows_planned: "منصوبہ بند قطاریں",
  import_create_update: "تخلیق + اپڈیٹ",
  import_errors: "غلطیاں",
  import_target: "ٹارگٹ",
  import_create: "تخلیق",
  import_update: "اپڈیٹ",
  import_skip: "اسکپ",
  import_skip_reasons: "اسکپ کی وجوہات",
  import_required_columns: "ضروری کالمز",
  import_optional_columns: "اختیاری کالمز",
  import_validation_errors: "تصدیقی غلطیاں",
  import_entity_units: "یونٹس",
  import_entity_sizes: "سائز",
  import_entity_colors: "رنگ",
  import_entity_grades: "گریڈز",
  import_entity_packing_types: "پیکنگ ٹائپس",
  import_entity_cities: "شہر",
  import_entity_product_groups: "پروڈکٹ گروپس",
  import_entity_product_subgroups: "پروڈکٹ سب گروپس",
  import_entity_product_types: "پروڈکٹ کے زمرے",
  import_entity_sales_discount_policies: "سیلز ڈسکاؤنٹ پالیسیاں",
  import_entity_party_groups: "پارٹی گروپس",
  import_entity_departments: "محکمے",
  import_entity_uom_conversions: "UOM کنورژنز",
  import_entity_account_groups: "اکاؤنٹ گروپس",
  import_entity_accounts: "اکاؤنٹس",
  import_entity_parties: "پارٹیز",
  import_entity_products: "پروڈکٹس",
  import_entity_skus: "ایس کے یوز",
  import_file_too_large: "منتخب فائل بہت بڑی ہے۔ زیادہ سے زیادہ حد 20MB ہے۔",
  import_file_required: "براہ کرم ایک ایکسل فائل منتخب کریں۔",
  import_fix_errors_first:
    "امپورٹ لاگو کرنے سے پہلے ڈرائی رن کی تمام غلطیاں درست کریں۔",
  import_apply_success: "ماسٹر ڈیٹا امپورٹ کامیابی سے مکمل ہو گیا۔",
  sheet: "شیٹ",
  error: "خرابی",
  hr_payroll: "ایچ آر اور پے رول",
  financial: "مالیاتی",
  purchase: "خریداری",
  production: "پروڈکشن",
  inventory: "انوینٹری",
  outward_returnable: "آؤٹ ورڈ اور ریٹرنیبل",
  sales: "سیلز",
  purchase_return: "خریداری ریٹرن",
  purchase_return_voucher: "خریداری ریٹرن واؤچر",
  stock_transfer_out: "اسٹاک ٹرانسفر آؤٹ",
  stock_transfer_in: "اسٹاک ٹرانسفر اِن",
  stock_transfer_out_voucher: "اسٹاک ٹرانسفر آؤٹ واؤچر",
  stock_transfer_out_received_locked: "یہ اسٹاک ٹرانسفر وصول ہو چکا ہے۔ جب تک اس کی وصولی فعال ہے، آؤٹ واؤچر میں ترمیم یا اسے حذف نہیں کیا جا سکتا۔",
  stock_transfer_in_voucher: "اسٹاک ٹرانسفر اِن واؤچر",
  voucher_no: "واؤچر نمبر",
  prev: "پچھلا",
  next: "اگلا",
  load: "لوڈ",
  labour: "لیبر",
  from_date: "شروع تاریخ",
  to_date: "اختتامی تاریخ",
  select: "منتخب کریں",
  select_date_range: "تاریخ کی حد منتخب کریں",
  invalid_date_range: "غلط تاریخ کی حد۔",
  open_date_range_picker: "تاریخ کی حد منتخب کرنے کا پینل کھولیں",
  delete: "حذف کریں",
  remove: "ہٹائیں",
  download: "ڈاؤن لوڈ",
  print: "پرنٹ",
  date: "تاریخ",
  time: "وقت",
  supplier: "سپلائر",
  select_supplier: "سپلائر منتخب کریں",
  bill_book_no: "بل بک نمبر",
  bill_book_no_required: "بل بک نمبر لازمی ہے۔",
  reference_no: "ریفرنس نمبر",
  description: "تفصیل",
  reason: "وجہ",
  return_reason: "واپسی کی وجہ",
  select_reason: "وجہ منتخب کریں",
  raw_material: "خام مال",
  color: "رنگ",
  unit: "یونٹ",
  qty: "مقدار",
  deliver_qty: "ڈیلیور مقدار",
  advance_received_amount: "ایڈوانس وصول شدہ رقم",
  receive_into_account_if_any: "وصولی اکاؤنٹ (اگر کوئی ہو)",
  payment_received_amount: "وصول شدہ رقم",
  payment_received_amount_if_any: "وصول شدہ رقم (اگر کوئی ہو)",
  current_payment_received: "موجودہ وصول شدہ رقم",
  sales_order_report: "سیلز آرڈر رپورٹ",
  sales_voucher: "سیلز ووچر",
  select_sales_order: "سیلز آرڈر منتخب کریں",
  sales_order_link: "سیلز آرڈر لنک",
  payment_type: "ادائیگی کی قسم",
  bank_voucher: "بینک ووچر",
  sales_report: "سیلز رپورٹ",
  sale_return_report: "سیل ریٹرن رپورٹ",
  sales_discount_report: "سیلز ڈسکاؤنٹ رپورٹ",
  closed: "بند",
  complete: "مکمل",
  close_date: "بند ہونے کی تاریخ",
  ordered_qty: "آرڈر مقدار",
  delivered_qty: "ڈیلیور مقدار",
  remaining_qty: "بقایا مقدار",
  available_qty: "دستیاب مقدار",
  rgp_negative_stock_needs_approval:
    "اسٹاک سے زیادہ — منظوری درکار ہے، اسٹاک منفی ہو جائے گا",
  sales_order_advance_received: "سیلز آرڈر کی ایڈوانس وصول شدہ رقم",
  sales_order_previous_payments_received:
    "اس آرڈر کے لیے پہلے سے وصول شدہ ادائیگیاں",
  sales_order_total_amount: "کل آرڈر رقم",
  sales_order_total_received_with_current: "کل وصول شدہ (سیلز آرڈر + موجودہ)",
  sales_order_total_received_for_order: "اس آرڈر کے لیے کل وصول شدہ",
  current_voucher_amount: "موجودہ واؤچر رقم",
  remaining_receivable: "باقی قابل وصول رقم",
  current_delivery_amount: "موجودہ ڈیلیوری رقم",
  outstanding_for_current_delivery: "موجودہ ڈیلیوری کے لیے بقایا",
  vendor_capabilities: "Vendor Capabilities",
  vendor_capabilities_help:
    "Choose what this supplier can handle (Material, Repair, Service).",
  material_capability: "Material",
  repair_capability: "Repair",
  service_capability: "Service",
  error_select_vendor_capabilities:
    "Please select at least one vendor capability for supplier.",
  bill_book_no: "بل بک نمبر",
  reference_no: "ریفرنس نمبر",
  description: "تفصیل",
  reason: "وجہ",
  return_reason: "واپسی کی وجہ",
  select_reason: "وجہ منتخب کریں",
  raw_material: "خام مال",
  color: "رنگ",
  unit: "یونٹ",
  qty: "مقدار",
  received_quantity: "Received Quantity",
  delivery_qty: "ڈیلیوری مقدار",
  error_due_date_must_be_after_voucher:
    "ادائیگی کی آخری تاریخ واؤچر تاریخ کے بعد ہونی چاہیے۔",
  error_advance_amount_exceeds_final:
    "ایڈوانس وصول شدہ رقم حتمی رقم سے زیادہ نہیں ہو سکتی۔",
  error_current_payment_exceeds_receivable:
    "موجودہ وصولی اس سیلز آرڈر کی باقی قابل وصول رقم سے زیادہ نہیں ہو سکتی۔",
  error_sales_order_requires_credit_sale:
    "سیلز آرڈر ریفرنس کے ساتھ صرف کریڈٹ سیل کی اجازت ہے۔",
  error_single_sales_order_only:
    "براہ کرم صرف ایک سیلز آرڈر کی لائنیں منتخب کریں۔",
  error_sales_order_not_found: "منتخب سیلز آرڈر نہیں ملا۔",
  error_no_open_sales_order_lines:
    "منتخب کسٹمر کے لیے کوئی اوپن سیلز آرڈر لائن دستیاب نہیں ہے۔",
  error_line_sale_and_return_conflict:
    "ایک ہی لائن میں سیل اور ریٹرن مقدار ساتھ نہیں ہو سکتی۔",
  error_line_sale_or_return_required:
    "ہر لائن میں سیل مقدار یا ریٹرن مقدار میں سے ایک لازمی ہے۔",
  error_line_pair_rate_required: "پیئر ریٹ صفر سے زیادہ ہونا لازمی ہے۔",
  error_line_discount_must_be_less_than_rate:
    "پیئر ڈسکاؤنٹ پیئر ریٹ سے کم ہونا لازمی ہے۔",
  error_line_sales_order_line_required:
    "اس لائن کے لیے سیلز آرڈر لائن منتخب کرنا لازمی ہے۔",
  error_line_return_not_allowed_from_so:
    "سیلز آرڈر سے منسلک لائن میں ریٹرن مقدار کی اجازت نہیں ہے۔",
  error_line_sales_order_source_invalid: "منتخب سیلز آرڈر لائن درست نہیں ہے۔",
  error_line_sales_order_qty_exceeds_open:
    "درج کردہ ڈلیور مقدار منتخب سیلز آرڈر کی اوپن مقدار سے زیادہ ہے۔",
  rate: "ریٹ",
  amount: "رقم",
  action: "عمل",
  line: "لائن",
  status: "حالت",
  serial_no: "سیریل نمبر",
  none: "کوئی نہیں",
  total: "کل",
  add_row: "قطار شامل کریں",
  confirm: "تصدیق",
  erp_system_copyright: "ای آر پی سسٹم © 2026",
};

translations.ur = sanitizeUrduTranslations(translations.ur, translations.en);
// AUTO-URDU-TRANSLATIONS-START
translations.ur = {
  ...translations.ur,
  abnormal_loss: "غیر معمولی نقصان",
  account_activity_ledger: "اکاؤنٹ ایکٹیویٹی لیجر",
  account_code: "اکاؤنٹ کوڈ",
  account_group: "اکاؤنٹ گروپ",
  account_groups: "اکاؤنٹ گروپس",
  account_groups_description: "معیاری COA عنوانات کے تحت ذیلی گروپس۔",
  account_name: "اکاؤنٹ کا نام",
  account_type: "اکاؤنٹ کی قسم",
  contra_account: "کنٹرا اکاؤنٹ",
  accounts: "اکاؤنٹس",
  accounts_parties: "اکاؤنٹس اور پارٹیز",
  accrued_expenses: "جمع شدہ اخراجات کی رپورٹ",
  actions: "اعمال",
  activate: "چالو کریں۔",
  active: "فعال",
  active_branch_hint:
    "غیر فعال شاخیں انتخاب سے پوشیدہ ہیں اور نئے لین دین کے لیے استعمال نہیں کی جا سکتیں۔",
  add: "شامل کریں۔",
  add_branch: "برانچ شامل کریں۔",
  add_conversion: "تبدیلی شامل کریں۔",
  add_new_combinations: "متغیرات شامل کریں۔",
  advance_receive: "پیشگی ادائیگی موصول ہو گئی۔",
  affected_skus: "متاثرہ SKUs",
  commission_replace_sku_rates: "موجودہ SKU ریٹس تبدیل کریں",
  physical_counts: "فزیکل اسٹاک گنتی",
  physical_counts_unavailable: "فزیکل گنتی کی تفصیلات لوڈ نہیں ہو سکیں۔ رپورٹ دوبارہ لوڈ کریں۔",
  physical_count_branches_selected: "{count} برانچیں منتخب ہیں",
  physical_count_as_of: "{date} تک کی تازہ ترین منظور شدہ گنتی",
  physical_count_view_latest: "تازہ ترین گنتی دیکھیں",
  physical_count_last_counted: "آخری گنتی",
  physical_count_not_recorded: "گنتی درج نہیں ہے",
  physical_count_articles: "گنے گئے آرٹیکلز",
  physical_count_partial: "گروپ کی جزوی گنتی",
  physical_count_ungrouped: "بغیر گروپ",
  physical_count_latest_hint: "ہر برانچ، پروڈکٹ گروپ اور اسٹاک کی قسم کے دستیاب اسٹاک کی صرف تازہ ترین منظور شدہ فزیکل گنتی دکھائی گئی ہے۔ گنتی گروپ کے صرف کچھ حصے کی بھی ہو سکتی ہے۔",
  commission_replace_sku_rates_hint: "اس انتخاب میں انفرادی SKU ریٹس کی جگہ نیا ریٹ استعمال کریں۔ آپ نیچے ہر قطار کا ریٹ بھی بدل سکتے ہیں۔",
  after: "کے بعد",
  all_branches: "تمام شاخیں۔",
  all_cashiers: "تمام کیشیئرز",
  all_modules: "تمام ماڈیولز",
  all_sizes: "تمام سائز",
  all_voucher_types: "تمام واؤچر کی اقسام",
  allowance_type: "الاؤنس کی قسم",
  allowances: "الاؤنسز",
  allowances_description: "ملازم الاؤنس کے قواعد یہاں ترتیب دیے جائیں گے۔",
  labour_allowances: "لیبر الاؤنسز",
  labour_allowances_description:
    "ہر لیبر کے لیے الاؤنسز مرتب کریں، ایک قابلِ تنظیم مؤثر تاریخ کی مدت کے ساتھ۔",
  error_duplicate_labour_allowance_rule:
    "اس لیبر کے لیے الاؤنس کی قسم پہلے سے موجود ہے۔",
  error_invalid_date: "براہِ کرم درست تاریخ درج کریں۔",
  error_invalid_date_range:
    "مؤثر تا کی تاریخ مؤثر از کی تاریخ سے پہلے نہیں ہو سکتی۔",
  amount_type: "رقم کی قسم",
  amount_type_fixed: "فکسڈ",
  amount_type_percent_basic: "بنیادی کا %",
  any_cashier: "کوئی بھی کیشئیر",
  applied: "لاگو",
  applied_entity: "اطلاق شدہ ادارہ",
  applies_to_all_labours: "تمام لیبرز پر اپلائی کریں۔",
  applies_to_labours: "لیبرز پر لاگو ہوتا ہے۔",
  apply: "لگائیں",
  apply_on: "اپلائی آن کریں۔",
  apply_on_all: "تمام مصنوعات (فلیٹ)",
  apply_on_flat: "فلیٹ",
  apply_on_group: "پروڈکٹ گروپ",
  apply_on_sku: "آرٹیکل (SKU)",
  apply_on_subgroup: "پروڈکٹ ذیلی گروپ",
  apply_rate_to_selected: "منتخب کردہ پر اپلائی کریں۔",
  approval_apply_failed:
    "منظوری لاگو ہو گئی، لیکن تبدیلی عمل میں نہیں لائی جا سکی۔",
  approval_approved_detail:
    "آپ کی منظوری کی درخواست منظور کر لی گئی: {summary}",
  approval_edit_delete_not_allowed:
    "ڈیلیٹ کی درخواستوں میں ترمیم نہیں کی جا سکتی۔",
  approval_edit_failed: "منظوری کی درخواست کو اپ ڈیٹ کرنے سے قاصر۔",
  approval_edit_invalid_payload: "غلط منظوری ترمیم پے لوڈ۔",
  approval_edit_invalid_rate_selection: "غلط ریٹ قطار کا انتخاب۔",
  approval_edit_empty_rate_selection: "کم از کم ایک ریٹ قطار باقی رہنی چاہیے۔",
  approval_rate_selection_cancelled: "تمام ریٹ قطاریں ہٹانے کی وجہ سے منظوری کی درخواست منسوخ کر دی گئی۔",
  approval_edit_no_fields: "اس درخواست میں کوئی قابل تدوین فیلڈ نہیں ملا۔",
  approval_no_changes: "منظوری کی درخواست میں کوئی تبدیلی نہیں ملی۔",
  approval_pending_details: "آپ کی درخواست جمع ہے اور منظوری زیر التواء ہے۔",
  approval_pending_subject: "زیر التواء منظوری",
  approval_rejected_detail:
    "آپ کی منظوری کی درخواست مسترد کر دی گئی: {summary}",
  approval_request_id: "منظوری کی درخواست ID",
  approval_request: "منظوری کی درخواست",
  approval_request_not_found:
    "منظوری کی درخواست نہیں ملی یا پہلے ہی فیصلہ کیا گیا ہے۔",
  approval_request_updated: "منظوری کی درخواست کو اپ ڈیٹ کر دیا گیا۔",
  approval_request_updated_detail:
    "آپ کی زیر التواء منظوری کی درخواست کو اپ ڈیٹ کر دیا گیا: {summary}",
  approval_preview_unavailable:
    "پیش نظارہ لوڈ نہیں ہو سکا۔ براہ کرم صفحہ ریفریش کر کے دوبارہ کوشش کریں۔",
  approval_generic_preview_note:
    "اس درخواست کے لیے تفصیلی فارم پیش نظارہ دستیاب نہیں ہے۔ جمع کرائی گئی اقدار ذیل میں دکھائی گئی ہیں۔",
  approval_preview_empty: "اس درخواست میں کوئی محفوظ اقدار نہیں ہیں۔",
  approval_preview_rows_truncated: "کل {total} میں سے پہلی {shown} قطاریں دکھائی جا رہی ہیں۔",
  approval_updates:
    "آپ کے آخری لاگ ان کے بعد سے: {approved} منظور، {rejected} مسترد۔",
  approved: "منظور شدہ",
  approved_values: "منظور شدہ اقدار",
  are_you_sure: "کیا آپ کو یقین ہے؟",
  article: "مضمون",
  article_name: "مضمون کا نام",
  article_sku: "آرٹیکل SKU",
  article_type: "مضمون کی قسم",
  article_type_fg: "تیار سامان (FG)",
  article_type_sfg: "نیم تیار سامان (SFG)",
  as_on: "جیسا آن",
  asset: "اثاثہ",
  consumable: "قابل استعمال / بالواسطہ مواد",
  asset_code: "اثاثہ کوڈ",
  asset_master: "اثاثہ ماسٹر",
  asset_master_description:
    "ٹولز، مولڈز، فکسچر اور لوازمات کے لیے اثاثہ ماسٹر کو برقرار رکھیں۔",
  asset_name: "اثاثہ کا نام",
  asset_type: "اثاثہ کی قسم",
  asset_types: "اثاثوں کی اقسام",
  asset_types_description:
    "اثاثوں اور قابل واپسی واؤچرز کے ذریعے استعمال ہونے والے اثاثوں کے زمرے کی وضاحت کریں۔",
  assets: "اثاثے",
  assets_description:
    "ظاہری اور قابل واپسی واؤچرز میں استعمال ہونے والے غیر اسٹاک اثاثوں کا نظم کریں۔",
  audit: "آڈٹ",
  audit_context_details: "آڈٹ سیاق و سباق کی تفصیلات",
  audit_logs: "سرگرمی لاگ",
  audit_logs_description: "سسٹم کی سرگرمیوں اور تبدیلیوں کو ٹریک کریں۔",
  auto_select_open_grn: "کھلی GRN مقداروں سے خودکار طور پر منتخب کریں۔",
  auto_translate: "خودکار ترجمہ",
  average_per_bucket: "فی بالٹی اوسط",
  average_per_bucket_help: "صرف غیر صفر بالٹیوں میں اوسط خالص خرچ؛",
  avg_purchase_rate: "اوسط خریداری کی شرح",
  current_purchase_rate: "موجودہ شرح",
  fixed_purchase_rate: "معیاری شرح",
  weighted_average_rate: "وزنی اوسط شرح",
  rate_difference: "شرح میں فرق",
  variance_amount: "فرق (رقم)",
  variance_percent: "فرق (%)",
  high_variance: "زیادہ فرق",
  high_variance_threshold: "زیادہ فرق کی حد",
  rate_alert_legend: "لیجنڈ",
  rate_changed_since: "رنگین قطاریں: اس تاریخ کے بعد ریٹ تبدیل ہوا",
  purchase_report_header_group_tooltip:
    "موجودہ آرڈر بائی انتخاب کے مطابق گروپ لیبل۔",
  purchase_report_header_voucher_no_tooltip:
    "خریداری ٹرانزیکشن کا سسٹم ووچر نمبر۔",
  purchase_report_header_date_tooltip:
    "منتخب فلٹر رینج میں ووچر کی پوسٹنگ تاریخ۔",
  purchase_report_header_bill_number_tooltip:
    "ووچر میں درج سپلائر بل/حوالہ نمبر۔",
  purchase_report_header_party_name_tooltip:
    "اس خریداری اندراج سے منسلک سپلائر۔",
  purchase_report_header_raw_material_tooltip: "خریداری لائن میں خام مال آئٹم۔",
  purchase_report_header_quantity_tooltip: "اس لائن/گروپ کی خریدی گئی مقدار۔",
  purchase_report_header_standard_rate_tooltip:
    "آر ایم ریٹ ماسٹر میں محفوظ معیاری (فکسڈ) شرح۔",
  purchase_report_header_weighted_avg_rate_tooltip:
    "آر ایم ریٹ ماسٹر کی وزنی اوسط تاریخی شرح۔",
  purchase_report_header_current_rate_tooltip:
    "اس ووچر لائن میں استعمال ہونے والی شرح۔",
  purchase_report_header_variance_amount_tooltip:
    "فرق کی رقم: موجودہ شرح - معیاری شرح۔",
  purchase_report_header_variance_percent_tooltip:
    "معیاری شرح کے مقابلے میں فرق کا فیصد۔",
  purchase_report_header_amount_tooltip: "لائن/گروپ رقم = مقدار x موجودہ شرح۔",
  purchase_report_header_branch_tooltip: "وہ برانچ جہاں ووچر پوسٹ کیا گیا۔",
  back: "پیچھے",
  back_to_branches: "شاخوں پر واپس جائیں۔",
  back_to_list: "فہرست پر واپس جائیں۔",
  balance: "توازن",
  balance_pending: "بیلنس زیر التوا ہے۔",
  bank_account: "بینک اکاؤنٹ",
  bank_payment: "بینک ادائیگی",
  bank_receipt: "بینک کی رسید",
  bank_transactions: "بینک ٹرانزیکشن رپورٹ",
  bank_voucher_description:
    "زیر التواء/کلیئرڈ/ناکام حوالوں کے ساتھ بینک واؤچرز بنائیں اور جمع کرائیں۔",
  barcode: "بارکوڈ",
  base_unit: "بیس یونٹ",
  basic_info: "بنیادی معلومات",
  basic_information: "بنیادی معلومات",
  basic_salary: "بنیادی تنخواہ",
  batch_dozen_rates: "بیچ درجن کے نرخ",
  before: "اس سے پہلے",
  biggest_increase_vs_previous: "سب سے بڑا اضافہ بمقابلہ پچھلی مدت",
  bill_count: "بل شمار",
  bill_number: "بل نمبر",
  bom: "BOM",
  bom_approval: "منظوری",
  bom_create_new_version: "نیا ورژن بنائیں",
  bom_description: "عالمی BOM ڈرافٹس، منظوریوں اور ورژنز کا نظم کریں۔",
  submit_bom_request: "BOM درخواست جمع کریں",
  bom_edit_title: "BOM میں ترمیم کریں۔",
  bom_error_already_pending:
    "اس BOM کے لیے ایک زیر التواء منظوری پہلے سے موجود ہے۔",
  bom_error_approve_requires_draft: "صرف BOM کا مسودہ منظور کیا جا سکتا ہے۔",
  bom_error_color_required_for_specific_scope:
    "مخصوص دائرہ کار کے لیے رنگ درکار ہے۔",
  bom_error_color_scope_not_allowed_no_sku_colors:
    "اس آرٹیکل میں SKU رنگی ویریئنٹس موجود نہیں۔ Color Scope میں 'All SKUs' منتخب کریں۔",
  bom_error_department_must_be_production:
    "Selected department must be an active Production department.",
  bom_error_draft_exists: "اس آئٹم اور سطح کے لیے ایک مسودہ پہلے سے موجود ہے۔",
  bom_error_existing_bom:
    "A BOM already exists for this article. Use BOM Register/Revise instead of Add BOM.",
  bom_error_item_not_found: "منتخب کردہ آئٹم موجود نہیں ہے۔",
  bom_error_item_required: "براہ کرم ایک آئٹم منتخب کریں۔",
  bom_error_labour_department_invalid:
    "منتخب لیبر اس شعبہ کے لیے درست نہیں ہے۔",
  bom_error_labour_line_invalid: "غلط لیبر لائن۔",
  bom_error_labour_department_duplicate:
    "وہی لیبر اسی شعبہ کے لیے دوبارہ شامل نہیں کیا جا سکتا۔",
  bom_error_labour_rate_type_invalid: "لیبر کی شرح کی غلط قسم۔",
  bom_error_level_item_mismatch: "منتخب کردہ سطح آئٹم کی قسم سے مماثل نہیں ہے۔",
  bom_error_level_required: "براہ کرم ایک درست BOM لیول منتخب کریں۔",
  bom_error_loss_pct_invalid: "عام نقصان % 0 اور 100 کے درمیان ہونا چاہیے۔",
  bom_error_material_required_for_specific_scope:
    "مخصوص دائرہ کار کے لیے ہدف کا مواد درکار ہے۔",
  bom_error_missing_material_rates: "مطلوبہ مواد کے نرخ غائب ہیں۔",
  bom_error_missing_material_rates_detail:
    "کے لیے فعال خریداری کی شرحیں غائب ہیں۔",
  bom_error_new_version_requires_approved:
    "نیا ورژن صرف منظور شدہ BOM سے بنایا جا سکتا ہے۔",
  bom_error_only_draft_editable: "صرف BOM کے مسودے میں ترمیم کی جا سکتی ہے۔",
  bom_error_output_qty_required: "آؤٹ پٹ کی مقدار صفر سے زیادہ ہونی چاہیے۔",
  bom_error_output_uom_required: "آؤٹ پٹ UOM درکار ہے۔",
  bom_error_item_base_uom_missing:
    "Selected article has no base unit. Please set Base Unit in product master first.",
  bom_error_output_uom_conversion_missing:
    "Output Unit must have an active conversion to the article Base Unit in UOM Conversions.",
  bom_error_packing_required_for_specific_scope:
    "پیکنگ کی قسم مخصوص دائرہ کار کے لیے درکار ہے۔",
  bom_error_rm_item_invalid: "خام مال کی لائن کو RM آئٹم کا حوالہ دینا چاہیے۔",
  bom_error_rm_line_invalid:
    "Complete this raw material row: select material, department, and quantity.",
  bom_error_rm_department_duplicate:
    "وہی میٹیریل اسی استعمال کرنے والے شعبہ کے ساتھ دوبارہ شامل نہیں کیا جا سکتا۔",
  bom_error_rm_uom_required: "خام مال UOM کی ضرورت ہے۔",
  bom_error_rm_color_required:
    "اس خام مال کے لیے رنگ منتخب کریں کیونکہ رنگ کے لحاظ سے ریٹس موجود ہیں۔",
  bom_error_rm_size_required:
    "اس خام مال کے لیے سائز منتخب کریں کیونکہ سائز کے لحاظ سے ریٹس موجود ہیں۔",
  bom_error_rm_color_invalid:
    "منتخب رنگ اس خام مال کے فعال ریٹس میں موجود نہیں ہے۔",
  bom_error_rm_size_invalid:
    "منتخب سائز اس خام مال کے فعال ریٹس میں موجود نہیں ہے۔",
  bom_error_sfg_item_invalid:
    "منتخب کردہ SKU کا تعلق نیم تیار شدہ شے سے ہونا چاہیے۔",
  bom_error_sfg_dependency_cycle:
    "نیم تیار شدہ آئٹم خود کو براہِ راست یا کسی دوسرے نیم تیار شدہ آئٹم کے ذریعے استعمال نہیں کر سکتا۔",
  bom_sfg_component_sku: "نیم تیار شدہ اِن پٹ SKU",
  bom_error_sfg_output_sku_invalid:
    "آرٹیکل SKU کا تعلق اسی BOM سے ہونا چاہیے اور اس کا سائز منتخب کردہ سائز سے ملنا چاہیے۔",
  bom_error_sfg_line_invalid: "غلط نیم تیار شدہ لائن۔",
  bom_error_sfg_section_incomplete:
    "Semi-Finished سیکشن کے تمام لازمی فیلڈز مکمل کریں (Article SKU، Step/Upper SKU، Step Quantity)۔",
  bom_error_sfg_not_allowed_for_sfg_level:
    "نیم تیار شدہ BOM میں SFG سیکشن لائنیں شامل نہیں ہو سکتیں۔",
  bom_error_sfg_requires_approved_bom:
    "منتخب کردہ SFG آئٹم میں کوئی منظور شدہ BOM نہیں ہے۔",
  bom_error_sfg_uom_required: "SFG UOM درکار ہے۔",
  bom_error_size_required_for_specific_scope:
    "مخصوص دائرہ کار کے لیے سائز درکار ہے۔",
  bom_error_snapshot_mismatch: "ڈرافٹ سنیپ شاٹ مماثل نہیں ہے۔",
  bom_error_fix_fields: "BOM بھیجنے سے پہلے تمام لازمی فیلڈز مکمل کریں۔",
  bom_error_variant_action_invalid: "مختلف قسم کی کارروائی کی غلط قسم۔",
  bom_error_color_rules_required_no_sku_colors:
    "اس آرٹیکل میں SKU رنگی ویریئنٹس موجود نہیں۔ ہر ایسے خام مال کے لیے Color Rules شامل کریں جس کے اندر متعدد رنگی ریٹس ہیں۔",
  bom_error_color_rule_missing_for_material_prefix:
    "اس میٹیریل کے لیے Color Rule موجود نہیں",
  bom_error_variant_value_invalid_json: "غلط ویرینٹ ویلیو پے لوڈ۔",
  bom_header: "BOM سیٹ اپ",
  bom_header_required_message:
    "پہلے BOM سیٹ اپ مکمل کریں۔ اس کے بعد میٹیریل، SFG اور لیبر سیکشن کھلیں گے۔",
  bom_list: "BOM رجسٹر",
  bom_new_title: "BOM شامل کریں۔",
  bom_normal_loss_pct: "عام نقصان %",
  bom_output_qty: "آؤٹ پٹ کی مقدار",
  bom_output_batch_size: "منصوبہ شدہ آؤٹ پٹ مقدار",
  bom_output_uom: "آؤٹ پٹ یونٹ (UOM)",
  bom_rm_rules_size_wise: "سائز کے مطابق خام مال کے قواعد",
  bom_rm_section_hint:
    "Material Lines: enter quantity only when all SKUs use the same raw material quantity for BOM Header Planned Output Qty. Otherwise use SKU Rules.",
  bom_rm_view_material_lines: "میٹیریل لائنز",
  bom_rm_view_variant_rules: "سائز رولز",
  bom_sku_rules: "SKU Rules",
  bom_advanced_rules: "Advanced Rules",
  bom_sku_rules_hint:
    "SKU Rules: enter per-SKU quantity for BOM Header Planned Output Qty when usage differs by SKU/size. Leave blank to fallback to Material Lines.",
  bom_select_sku: "Select SKU",
  bom_no_sku_available: "No SKU available for selected article.",
  bom_no_material_lines_for_sku_rules:
    "Add material lines first to edit SKU rules.",
  bom_labour_selection_title: "لیبر انتخاب",
  bom_labour_optional_hint: "اختیاری۔ نرخوں کی تبدیلیاں اسی BOM میں رہتی ہیں اور اسی کے ساتھ منظور ہوتی ہیں۔",
  bom_error_department_rate_invalid: "درست لیبر نرخ، نرخ کی قسم، محکمہ اور SKU درج کریں۔",
  bom_error_department_rate_duplicate: "اس محکمہ اور SKU کے لیے لیبر نرخ پہلے ہی شامل ہے۔",
  bom_error_department_rate_target_invalid: "محکمہ فعال ہونا چاہیے اور SKU اسی آرٹیکل کا ہونا چاہیے۔",
  bom_error_stage_department_scope: "منظوری کے لیے بھیجنے سے پہلے خام مال، SKU قواعد یا لیبر نرخوں میں استعمال ہونے والے تمام محکمے پیداواری مراحل میں منتخب کریں۔",
  bom_error_stage_department_scope_approve: "منظوری سے پہلے خام مال، SKU قواعد یا لیبر نرخوں میں استعمال ہونے والے تمام محکمے پیداواری مراحل میں منتخب کریں۔",
  bom_error_missing_stage_selection: "منظوری سے پہلے ان محکموں کو پیداواری مراحل میں منتخب کریں: {departments}۔ آپ کا درج کردہ ڈیٹا محفوظ ہے۔",
  bom_stage_not_selected: "پیداواری مراحل میں منتخب نہیں",
  bom_preview_labour_cost_lines: "BOM کی لیبر لاگت کی لائنیں",
  bom_preview_proposed_labour_rates: "تجویز کردہ لیبر نرخوں کی تبدیلیاں",
  bom_summary_labour_rates_note: "اس BOM میں درج لیبر نرخوں کی تبدیلیاں اسی کی منظوری میں شامل ہیں۔",
  bom_labour_no_stages: "محکمہ وار لیبر ریٹ درج کرنے کے لیے پیداواری مراحل منتخب کریں۔",
  bom_labour_apply_all_skus: "تمام SKU پر لاگو کریں",
  bom_labour_all_skus_rate: "تمام SKU کے لیے ایک ریٹ",
  bom_labour_mixed_rates: "لیبر کے ریٹ مختلف ہیں۔ سب کے ریٹ بدلنے کے لیے نیا ریٹ درج کریں۔",
  bom_labour_rate_save_failed: "لیبر ریٹ محفوظ نہیں ہو سکے۔ ریٹ دیکھ کر دوبارہ کوشش کریں۔",
  bom_copy_section_labour_rates: "لیبر ریٹس",
  bom_copy_skip_mixed_labour_rates: "لیبر کے ریٹ مختلف ہیں؛ یہ ریٹ دستی طور پر درج کریں",
  bom_copy_skip_no_matching_output_sku: "اسی سائز، رنگ، گریڈ اور پیکنگ والا منفرد آؤٹ پٹ SKU نہیں ملا۔",
  bom_copy_subtitle: "دوسرے آرٹیکل کے منظور شدہ BOM سے یہ ڈرافٹ اور دستیاب لیبر ریٹ کاپی کریں۔",
  bom_labour_selection_hint:
    "Rows are auto-loaded from active Labour Rates for the selected article. Review and adjust only if needed.",
  bom_labour_size_rules_title: "سائز رولز",
  bom_labour_size_rules_hint: "یہ ریٹس اسی سائز والے تمام SKU پر لاگو ہوں گے۔",
  bom_labour_sku_rules_hint:
    "SKU منتخب کریں اور لیبر ریٹس سیٹ کریں۔ یہ ریٹس منتخب SKU کے سائز اسکوپ کے مطابق لاگو ہوں گے۔",
  bom_no_labour_selected:
    "سائز کے مطابق ریٹس سیٹ کرنے کے لیے پہلے لیبر لائنز شامل کریں۔",
  bom_color_scope_hint:
    "میٹیریل کلر میپنگ میں ترمیم کے لیے SKU ویریئنٹ اسکوپ منتخب کریں۔",
  bom_rm_col_material: "میٹیریل",
  bom_rm_col_color: "رنگ کی قسم",
  bom_rm_col_size: "سائز کی قسم",
  bom_rm_col_department: "استعمال کرنے والا ڈیپارٹمنٹ",
  bom_rm_col_actions: "اعمال",
  bom_sku_variant_scope: "SKU ویریئنٹ اسکوپ",
  bom_hint_level:
    "یہ بتائیں کہ یہ BOM تیار شدہ فائنل گڈ بناتا ہے یا نیم تیار جزو۔",
  bom_hint_output_batch_size:
    "معیاری پیداوار کی مقدار۔ نیچے تمام خام مال کی مقداریں اسی بیچ سائز کے مطابق تناسب سے ہوں گی۔",
  bom_hint_material: "?? BOM ??? ??????? ???? ???? ??? ??? ????? ?????",
  bom_hint_base_unit:
    "??? ???? ????? ??????? ?? ??? ?? ???? ?? ??? ??? ????? ???? ??? ?? ?????",
  bom_hint_consumption_department:
    "وہ مخصوص پیداواری مرحلہ جہاں یہ مواد حقیقت میں انوینٹری سے خرچ ہوتا ہے۔",
  bom_hint_stage_mandatory_in_flow:
    "اگر منتخب ہو تو پروڈکشن ٹریکنگ اس شعبے کو بائی پاس نہیں کر سکتی۔ اگر منتخب نہ ہو تو یہ مرحلہ اختیاری ہو جاتا ہے — پروڈکشن اسے مکمل طور پر چھوڑ سکتی ہے، اور یہ کسی دوسرے مرحلے کو نہیں روکتا۔",
  bom_hint_stage_strict_sequence:
    "اگر منتخب ہو تو یہ مرحلہ پچھلا مرحلہ مکمل ہونے سے پہلے شروع نہیں ہو سکتا۔ اگر منتخب نہ ہو تو یہ مرحلہ کسی بھی وقت یا ساتھ ساتھ کیا جا سکتا ہے، لیکن کرنا لازمی رہے گا۔",
  bom_hint_normal_loss_pct:
    "پیداوار میں ضائع ہونے والے مواد کی متوقع فیصد۔ سسٹم اسی فیصد کے مطابق اضافی مقدار خود کھپت کرے گا۔",
  bom_hint_sku_rules_toggle:
    "پروڈکٹ ویریئنٹس کے مطابق استعمال ہونے والا مواد متعین کریں۔",
  bom_hint_actions: "???/????? ?? ??? ???? ?? ??? ?????",
  bom_hint_size_rule_material: "?? ??????? ?? ?? ???? ??? ???? ?????",
  bom_hint_size_rule_uom: "???? ??? ????? ?? ??? ?????",
  bom_hint_size_rule_qty: "????? ???? ?? ??? ????? ??????",
  bom_hint_color_rule_material:
    "?? ??????? ?? ?? ??? ????? ?? ?????? ???? ????? ????",
  bom_hint_rm_color: "????? SKU ????? ?? ??? ??????? ???? ???? ??? ??? ?? ????",
  bom_hint_packing_rule_material: "?????? ??????? ??? ?????? ??? ???? ???",
  bom_hint_packing: "?? ????????? ?? ??? ????? ?? ????",
  bom_hint_size_optional:
    "??????? ???? ????? ???? ????? ?? ???? ???? ?? ??? ???? ???????",
  bom_hint_replace_with: "?????? ??????? ?? ??? ??????? ???? ???? ????????",
  bom_hint_sku: "?? ?????? ??? ?? ??? ????? SKU?",
  bom_hint_target_rm: "?? SKU ?? ??? ????????? ???? ???? ???? ??? ????",
  bom_hint_override_qty: "?? SKU ??? ??????? ?? ??? ??????? ????? ??????????",
  bom_hint_exclude: "????? SKU ?? ??? ?? ??????? ?? ???? ?????",
  bom_hint_size: "?? ???? ?? ??? ???? ??????",
  bom_hint_article_sku: "?? ???? ?? ???? SKU ?? ???? ???? ???",
  bom_hint_semi_finished: "?? BOM ??? ??????? ???? ???? ??? ???? SKU?",
  bom_hint_step_upper_sku:
    "اس SFG کو پیرنٹ آئٹم کے مخصوص ویریئنٹ سے جوڑتا ہے تاکہ درست اجزاء استعمال ہوں۔",
  bom_hint_step_sku: "?? ???? SKU ?? ??? Step SKU ????? ?????",
  bom_hint_upper_sku: "?? ???? SKU ?? ??? Upper SKU ????? ?????",
  bom_hint_required_qty: "?? ???? ?? ??? ????? ??????",
  bom_hint_step_quantity: "منصوبہ بند پیداوار کے لیے منتخب نیم تیار SKU کی مطلوبہ مقدار۔",
  bom_hint_labour: "???? ???? ???? ?? ??? ???? ????? ????? ?????",
  bom_hint_department: "?? ???? ?? ??? ??????? ??????????",
  bom_hint_rate_type: "???? ?? ???? (?? ???? ?? ?? ????)?",
  bom_hint_rate_value: "????? ???? ?? ????? ??? ??????",
  bom_source_base: "Base",
  bom_source_size_rule: "Size Rule",
  bom_source_color_rule: "Color Rule",
  bom_source_packing_rule: "Packing Rule",
  bom_source_sku_override: "SKU Override",
  bom_source_excluded: "Excluded",
  bom_rules_size_picker_hint:
    "جس سائز کے لیے قواعد تبدیل کرنے ہیں، وہ سائز منتخب کریں۔",
  bom_rules_active_size_label: "اس سائز کے قواعد میں ترمیم",
  bom_rules_count_label: "رولز",
  bom_rules_col_qty: "درکار مقدار",
  bom_rules_col_uom: "یونٹ",
  bom_sfg_col_step_upper_sku: "Step/Upper SKU",
  bom_sfg_col_step_qty: "مقدار",
  bom_sfg_col_consumed_stage: "Consumed In Stage",
  bom_all_skus: "تمام SKU",
  bom_all_skus_no_color: "تمام SKU (رنگی ویریئنٹ موجود نہیں)",
  bom_rule_add_rm: "RM شامل کریں۔",
  bom_rule_adjust_qty: "مقدار کو ایڈجسٹ کریں۔",
  bom_rule_change_loss: "نقصان کو تبدیل کریں۔",
  bom_rule_remove_rm: "RM کو ہٹا دیں۔",
  bom_rule_replace_rm: "RM کو تبدیل کریں۔",
  bom_specific: "مخصوص",
  bom_tab_labour: "سائز اور ڈیپارٹمنٹ کے مطابق لیبر ریٹس",
  bom_tab_rm: "List Raw Material Used for This Article",
  bom_tab_sfg: "استعمال ہونے والی نیم تیار مصنوعات (اگر ہوں)",
  bom_tab_sfg_per_sku: "ہر SKU کے لیے استعمال ہونے والی نیم تیار مصنوعات (اگر کوئی ہوں)",
  bom_sfg_optional_eligible_hint: "ہر آرٹیکل SKU کے لیے یہ اختیاری ہے۔ صرف منظور شدہ BOM والے منسلک یا مشترک نیم تیار SKU منتخب کریں؛ استعمال نہ ہونے پر خالی چھوڑ دیں۔",
  bom_sfg_none_option: "کوئی نہیں (نیم تیار اِن پٹ استعمال نہیں ہوتا)",
  bom_sfg_existing_unavailable: "پہلے منتخب شدہ؛ اب اہل نہیں",
  bom_sfg_no_eligible_for_fg: "فی الحال کوئی اہل اِن پٹ نہیں۔ منظور شدہ BOM والے نیم تیار آئٹم کو اس آرٹیکل سے منسلک کریں یا اسے مشترک نشان زد کریں۔",
  bom_sfg_no_eligible_for_sfg: "فی الحال کوئی اہل اِن پٹ نہیں۔ اِن پٹ کے نیم تیار BOM کو منظور کریں اور اسے مشترک نشان زد کریں۔",
  bom_tab_variant_rules: "متغیر قواعد",
  bom_version_created: "نیا ورژن بنایا گیا۔",
  bom_versions: "ورژنز",
  bom_version_history_report: "بی او ایم ورژن ہسٹری",
  bom_cost_breakdown_report: "بی او ایم لاگت کی تفصیل",
  bom_lifecycle_status_report: "بی او ایم لائف سائیکل اسٹیٹس",
  bom_change_log_report: "بی او ایم تبدیلی لاگ",
  bom_approval_queue_aging_report: "بی او ایم منظوری قطار عمر",
  bom_versions_description:
    "آئٹم اور سطح کے لحاظ سے ورژن کی تاریخ اور حیثیت کو ٹریک کریں۔",
  book_number: "کتاب کا نمبر",
  branch_code: "برانچ کوڈ",
  branch_name_ur: "برانچ کا نام (اردو)",
  branch_not_found: "برانچ نہیں ملی۔",
  branches: "شاخیں",
  cancel: "منسوخ کریں۔",
  cash_account: "کیش اکاؤنٹ",
  cash_account_required: "نقد خریداری کے لیے کیش اکاؤنٹ درکار ہے۔",
  cash_book: "کیش بک",
  cash_paid_account: "کیش پیڈ اکاؤنٹ",
  cash_payment: "نقد ادائیگی",
  cash_purchase: "نقد خریداری",
  cash_receipt: "نقد رسید",
  cash_sale: "کیش سیل",
  cash_voucher: "کیش واؤچر",
  cash_voucher_description:
    "منظوری کے لیے تیار ورک فلو کے ساتھ نقد ادائیگی/رسید واؤچر بنائیں اور جمع کروائیں۔",
  cash_voucher_register: "کیش واؤچر رجسٹر",
  cashier: "کیشئیر",
  cashiers: "کیشیئرز",
  category: "زمرہ",
  change_percentage: "تبدیلی %",
  change_summary: "تبدیلی کا خلاصہ",
  change_vs_previous: "تبدیلی بمقابلہ پچھلا",
  change_vs_previous_help:
    "مثبت کا مطلب ہے گزشتہ مدت کے مقابلے اخراجات میں اضافہ۔",
  changed_fields: "تبدیل شدہ فیلڈز",
  check_availability: "دستیابی چیک کریں۔",
  choose_option_top_right: "اوپری دائیں سے آپشن کا انتخاب کریں۔",
  choose_role_above:
    "اجازتوں کو دیکھنے اور اپ ڈیٹ کرنے کے لیے اوپر ایک کردار کا انتخاب کریں۔",
  choose_role_or_user_above:
    "اجازتوں کو ترتیب دینے کے لیے اوپر ایک کردار یا صارف کا انتخاب کریں۔",
  clear: "صاف",
  closing_balance: "اختتامی بیلنس",
  cnic: "CNIC",
  code: "کوڈ",
  collapse: "سمٹنا",
  color_rates: "رنگ کے نرخ",
  colors: "رنگ",
  commission_basis: "کمیشن کی بنیاد",
  commission_basis_fixed_per_invoice: "فی انوائس فکسڈ",
  commission_basis_fixed_per_unit: "فکسڈ فی بنیادی یونٹ",
  commission_basis_gross_margin_percent: "مجموعی مارجن کا %",
  commission_basis_net_sales_percent: "خالص فروخت کا %",
  condition_at_dispatch: "ڈسپیچ کے وقت حالت",
  condition_on_return: "واپسی کی حالت",
  config: "ترتیب",
  context: "سیاق و سباق",
  continue: "جاری رکھیں",
  contribution_to_delta: "ڈیلٹا کا %",
  contribution_to_delta_tooltip:
    "دکھائے گئے ڈرائیوروں میں ہر قطار کا حصہ مطلق تبدیلی۔",
  contribution_to_driver_movement: "ڈرائیور کی نقل و حرکت کا %",
  conversion_exists: "تبدیلی پہلے سے موجود ہے۔",
  conversion_factor: "تبادلوں کا عنصر صفر سے زیادہ ہونا چاہیے۔",
  conversion_same_units: "سے اور تک یونٹس ایک جیسے نہیں ہو سکتے۔",
  coverage_scope_both: "دونوں",
  coverage_scope_fg: "ختم",
  coverage_scope_sfg: "نیم تیار",
  created: "بنایا",
  created_at: "پر تخلیق کیا گیا۔",
  created_by: "کے ذریعہ تخلیق کیا گیا۔",
  credit: "کریڈٹ",
  credit_allowed: "کریڈٹ کی اجازت ہے۔",
  credit_purchase: "کریڈٹ پرچیز",
  credit_sale: "کریڈٹ سیل",
  credits_adjustments: "کریڈٹ / ایڈجسٹمنٹ",
  current_dozen_rate: "موجودہ درجن کی شرح",
  current_period: "موجودہ دور",
  current_period_total: "موجودہ مدت کا کل",
  customer: "گاہک",
  customer_balance_information: "کسٹمر بیلنس کی معلومات",
  customer_balances_report: "کسٹمر بیلنس کی رپورٹ",
  customer_contact_analysis: "کسٹمر رابطہ تجزیہ",
  customer_analysis: "کسٹمر تجزیہ",
  analyze_by: "تجزیہ بذریعہ",
  by_phone: "فون نمبر کے حساب سے",
  by_name: "نام کے حساب سے",
  total_dozens: "کل درجن",
  days_since_last_order: "آخری آرڈر کو گزرے دن",
  not_ordered_in_last_days: "پچھلے کتنے دنوں میں آرڈر نہیں کیا",
  total_bill_amount_range: "بل کی کل رقم کی حد",
  min_amount: "کم از کم",
  max_amount: "زیادہ سے زیادہ",
  sort_ascending: "چڑھتی ترتیب",
  sort_descending: "اترتی ترتیب",
  customer_ledger_report: "کسٹمر لیجر رپورٹ",
  customer_listings: "گاہک کی فہرستیں",
  customer_name: "گاہک کا نام",
  customer_pickup: "کسٹمر پک اپ",
  customer_reports: "کسٹمر رپورٹس",
  daily: "روزانہ",
  dashboard: "ڈیش بورڈ",
  date_filters_auto_corrected:
    "تاریخ کے کچھ فلٹرز غلط تھے اور انہیں دوبارہ ترتیب دیا گیا ہے۔",
  date_range: "تاریخ کی حد",
  deactivate: "غیر فعال کریں۔",
  debit: "ڈیبٹ",
  decision: "فیصلہ",
  deleted_successfully: "کامیابی سے حذف کر دیا گیا۔",
  deletion_requested: "حذف کرنے کی درخواست کی گئی۔",
  delivery_method: "ترسیل کا طریقہ",
  delta: "ڈیلٹا",
  delta_tooltip: "موجودہ مدت کا کل مائنس پچھلی مدت کا کل۔",
  department: "محکمہ",
  department_breakdown: "محکمہ کی خرابی۔",
  departments: "محکمے",
  production_stages: "Production Stages",
  departments_description: "پیداوار بمقابلہ غیر پیداواری لاگت کے مراکز۔",
  designation_role: "عہدہ/ کردار",
  details: "تفصیلات",
  dismiss: "برطرف کرنا",
  notifications: "اطلاعات",
  mark_all_read: "سب کو پڑھا ہوا نشان زد کریں",
  no_notifications: "کوئی اطلاع نہیں",
  new_approval_request: "منظوری کی نئی درخواست",
  dozen_rate: "درجن ریٹ",
  drilldown_starts_at: "ڈرل ڈاؤن شروع ہوتا ہے۔",
  dropped_to_zero: "صفر پر گر گیا۔",
  edit: "ترمیم کریں۔",
  edit_branch: "برانچ میں ترمیم کریں۔",
  edit_rates: "شرحوں میں ترمیم کریں۔",
  edit_role: "کردار میں ترمیم کریں۔",
  effective_from: "سے موثر",
  effective_to: "کے لیے موثر",
  employees: "ملازمین",
  employees_description:
    "HR اور پے رول کے لیے ملازم کے ماسٹر ریکارڈ کا نظم کریں۔",
  enter: "داخل کریں۔",
  enter_code: "کوڈ درج کریں۔",
  enter_details_save: "تفصیلات درج کریں اور محفوظ کریں۔",
  enter_note: "ایک نوٹ درج کریں۔",
  entity: "ہستی",
  entity_id: "ہستی کی شناخت",
  entity_type: "ہستی کی قسم",
  entries: "اندراجات",
  error_action_not_allowed: "اس عمل کی اجازت نہیں ہے۔",
  error_add_valid_purchase_rate:
    "براہ کرم کم از کم ایک درست خریداری کی شرح شامل کریں۔",
  error_advance_receive_enabled_no_amount:
    "ایڈوانس وصولی فعال ہے لیکن کوئی ایڈوانس ادائیگی کی رقم درج نہیں کی گئی۔",
  error_branch_code_exists: "برانچ کوڈ پہلے سے موجود ہے۔",
  error_branch_out_of_scope:
    "ایک یا زیادہ منتخب شاخیں آپ کی برانچ کی رسائی سے باہر ہیں۔",
  error_cash_received_must_equal_final:
    "وصول شدہ رقم نقد فروخت کے لیے حتمی رقم کے برابر ہونی چاہیے۔",
  error_cash_sale_no_advanced_amount:
    "نقد فروخت کے لیے ایڈوانسڈ وصول شدہ رقم درکار ہے۔",
  error_cash_voucher_single_direction:
    "کیش واؤچر ایک طرف ہونا چاہیے: رسید یا ادائیگی کا استعمال کریں۔",
  error_delete: "حذف کرنے سے قاصر۔",
  error_duplicate_allowance_rule:
    "اس ملازم کے لیے الاؤنس کی قسم پہلے سے موجود ہے۔",
  error_duplicate_cnic: "CNIC پہلے سے موجود ہے۔",
  error_duplicate_code: "کوڈ پہلے سے موجود ہے۔",
  error_duplicate_commission_rule: "اسی طرح کا کمیشن کا اصول پہلے سے موجود ہے۔",
  error_duplicate_labour_rate_rule:
    "اسی طرح کی مزدوری کی شرح کا اصول پہلے سے موجود ہے۔",
  error_duplicate_name:
    "درخواست منظور نہیں ہو سکی کیونکہ نام پہلے سے موجود ہے۔",
  error_duplicate_phone_number: "فون نمبر پہلے سے موجود ہے۔",
  error_duplicate_record: "اسی تفصیلات کے ساتھ ایک ریکارڈ پہلے سے موجود ہے۔",
  error_generic: "خرابی",
  error_group_subgroup_only_for_bulk_commission:
    "اس اسکرین کے لیے، گروپ/سب گروپ کمیشن کی تبدیلیوں کی اجازت صرف بلک سیو کے ذریعے ہے۔",
  error_immutable_field: "طبعی مختلف خصوصیات میں ترمیم نہیں کی جا سکتی۔",
  error_invalid_account_group: "اکاؤنٹ کا غلط گروپ منتخب کیا گیا۔",
  error_invalid_amount_type: "رقم کی غلط قسم منتخب کی گئی۔",
  commission_type: "کمیشن کی قسم",
  commission_type_salesman_sale: "سیلزمین کی فروخت",
  commission_type_branch_sale: "برانچ سیل",
  commission_type_transfer: "تیار مال کی منتقلی کا کمیشن",
  commission_type_party: "پارٹی کمیشن",
  commission_type_production_fg: "پیداوار کمیشن (تیار مال)",
  commission_type_production_sfg: "پیداوار کمیشن (نیم تیار مال)",
  commission_rule: "کمیشن رول",
  commission_unclassified: "غیر درجہ بند کمیشن",
  recalculate_commission: "کمیشن دوبارہ شمار کریں",
  recalculate_commission_description: "گزشتہ تاریخوں کے محفوظ کمیشن کو ہر واؤچر کی مؤثر شرح کے مطابق دوبارہ شمار کریں۔",
  commission_recalc_today_rates_warning: "کمیشن قواعد مؤثر تاریخوں کے مطابق چلتے ہیں۔ ہر واؤچر کا کمیشن اسی واؤچر کی تاریخ پر فعال ریٹ سے دوبارہ شمار ہوگا۔ دستی تبدیلی لاگو کرنے سے پہلے پرانی اور نئی رقم دیکھ لیں۔",
  commission_recalc_clear_orphans_warning: "غیر مطابقت شدہ کمیشن صفر کر دیا جائے گا۔ یہ پہلے سے درج شدہ کمیشن ختم کر دیتا ہے جو شاید ادا بھی ہو چکا ہو۔",
  commission_recalc_unmatched: "غیر مطابقت شدہ",
  commission_recalc_unmatched_hint: "ان سطروں میں درج کمیشن کسی فعال قاعدے سے نہیں بنتا۔ نیچے خانہ منتخب کیے بغیر یہ تبدیل نہیں ہوں گی۔",
  commission_recalc_rules_applied: "لاگو ہونے والے قواعد",
  commission_recalc_no_rules: "اس انتخاب کے لیے کوئی فعال کمیشن قاعدہ نہیں ہے۔",
  commission_recalc_scanned: "جانچے گئے واؤچرز",
  clear_unmatched_commission: "غیر مطابقت شدہ کمیشن بھی صفر کریں",
  changed_only: "صرف تبدیل شدہ",
  total_change: "کل تبدیلی",
  previous_rate: "پرانی",
  new_rate: "نئی",
  change: "تبدیلی",
  rows: "سطریں",
  run_preview: "جائزہ",
  apply_changes: "لاگو کریں",
  success_commission_recalculated: "کمیشن دوبارہ شمار ہو گیا۔",
  error_recalc_date_range_required: "ابتدائی اور آخری دونوں تاریخیں منتخب کریں۔",
  error_recalc_nothing_to_write: "اس انتخاب کے لیے کچھ تبدیل نہیں ہونا۔",
  error_recalc_over_limit: "ایک وقت میں بہت زیادہ سطریں ہیں۔ تاریخوں کا دورانیہ کم کریں یا ایک ملازم منتخب کریں۔",
  error_invalid_commission_type: "غلط کمیشن قسم منتخب کی گئی۔",
  error_invalid_apply_on: "درخواست پر غلط انتخاب۔",
  error_invalid_article_type: "غلط مضمون کی قسم منتخب کی گئی۔",
  error_invalid_bulk_commission_payload: "غلط بلک کمیشن پے لوڈ۔",
  error_invalid_bulk_labour_rate_payload: "غلط لیبر ریٹ پے لوڈ۔",
  error_invalid_cnic: "غلط CNIC فارمیٹ۔",
  error_invalid_commission_basis: "کمیشن کی بنیاد پر غلط انتخاب کیا گیا۔",
  error_invalid_frequency: "غلط فریکوئنسی منتخب کی گئی۔",
  error_invalid_payroll_type: "پے رول کی غلط قسم منتخب کی گئی۔",
  error_invalid_phone_number: "فون نمبر کی غلط شکل۔",
  error_invalid_posting_class: "غلط پوسٹنگ کلاس منتخب کی گئی۔",
  error_invalid_production_category: "غلط پروڈکشن زمرہ منتخب کیا گیا۔",
  error_invalid_rate_type: "غلط شرح کی قسم منتخب کی گئی۔",
  error_invalid_commission_type: "غلط کمیشن قسم منتخب کی گئی۔",
  error_invalid_rate_value: "غلط قدر",
  error_invalid_salary: "بنیادی تنخواہ ایک غیر منفی نمبر ہونی چاہیے۔",
  error_invalid_salary_precision:
    "بنیادی تنخواہ صرف 2 اعشاریہ 2 مقامات اور درست حد تک سپورٹ کرتی ہے۔",
  error_invalid_status: "غلط حیثیت کا انتخاب کیا گیا۔",
  error_invalid_value: "ایک یا زیادہ قدریں غلط ہیں۔",
  error_invalid_value_type: "غلط قدر کی قسم منتخب کی گئی۔",
  error_no_target_skus_found: "منتخب فلٹرز کے لیے کوئی ہدف SKUs نہیں ملے۔",
  error_party_group_type: "پارٹی کی قسم منتخب گروپ سے مماثل نہیں ہے۔",
  error_record_in_use:
    "یہ ریکارڈ ERP کے دیگر حصوں میں استعمال ہو رہا ہے، اس لئے اسے حذف نہیں کیا جا سکتا۔",
  error_required_fields: "براہ کرم تمام مطلوبہ فیلڈز کو پُر کریں۔",
  error_saving: "محفوظ کرنے میں خرابی۔",
  error_select_article_type: "براہ کرم مضمون کی قسم منتخب کریں۔",
  error_select_branch: "براہ کرم ایک برانچ منتخب کریں۔",
  error_select_city: "براہ کرم شہر کا انتخاب کریں۔",
  opening_balance: "ابتدائی بیلنس",
  opening_balance_amount: "رقم",
  opening_balance_date: "تاریخ",
  opening_balance_direction: "بیلنس کی قسم",
  opening_balance_they_owe: "ہمارے لینے ہیں",
  opening_balance_we_owe: "ہمارے دینے ہیں",
  help_opening_balance:
    "اختیاری۔ اس پارٹی کے پہلے سے واجب الادا یا واجب الوصول بیلنس کو نیچے دی گئی تاریخ کے جرنل واؤچر کے طور پر درج کرتا ہے۔ اگر کوئی پرانا بیلنس نہیں تو خالی چھوڑ دیں۔",
  error_opening_balance_amount: "ابتدائی بیلنس مثبت رقم ہونی چاہیے۔",
  error_opening_balance_date: "براہ کرم ابتدائی بیلنس کی درست تاریخ منتخب کریں۔",
  error_opening_balance_future_date:
    "ابتدائی بیلنس کی تاریخ مستقبل کی نہیں ہو سکتی۔",
  error_opening_balance_party_type:
    "ابتدائی بیلنس صرف کسٹمر یا سپلائر کے لیے مقرر کیا جا سکتا ہے۔",
  error_opening_balance_post_failed:
    "پارٹی محفوظ ہو گئی، لیکن اس کا ابتدائی بیلنس پوسٹ نہیں ہو سکا:",
  error_select_commission_basis: "براہ کرم کمیشن کی بنیاد پر انتخاب کریں۔",
  error_select_department: "براہ کرم ایک شعبہ منتخب کریں۔",
  error_labour_department_in_use:
    "Department cannot be removed from labour because existing vouchers/rates/BOM already reference it.",
  error_select_group: "براہ کرم ایک پروڈکٹ گروپ منتخب کریں۔",
  error_select_labour: "براہ کرم ایک لیبر منتخب کریں۔",
  error_select_party_group: "براہ کرم پارٹی گروپ منتخب کریں۔",
  error_select_phone: "براہ کرم کم از کم ایک فون نمبر درج کریں۔",
  error_select_rate_type: "براہ کرم شرح کی قسم منتخب کریں۔",
  error_dcv_missing_labour_rate_for_sku:
    "Line {line}: {sku} ke liye labour rate missing hai. Labour + Department + SKU combination Labour Rates mein add karein.",
  dcv_no_rated_skus_for_labour:
    "اس لیبر + شعبہ کے لیے کوئی ریٹ والا مضمون نہیں",
  error_select_sku: "براہ کرم ایک مضمون (SKU) منتخب کریں۔",
  error_select_subgroup: "براہ کرم ایک پروڈکٹ ذیلی گروپ منتخب کریں۔",
  error_select_vendor_capabilities:
    "براہ کرم سپلائر کے لیے کم از کم ایک وینڈر کی اہلیت کا انتخاب کریں۔",
  error_unable_save: "محفوظ کرنے سے قاصر۔",
  error_unit_code_locked: "یونٹ کوڈ کو تبدیل نہیں کیا جا سکتا۔",
  error_rm_uom_change_approved_bom: "یونٹ تبدیل نہیں کیا جا سکتا: یہ خام مال ایک منظور شدہ BOM میں استعمال ہے اور کوئی UOM تبدیلی اصول موجود نہیں",
  error_update_status: "اسٹیٹس کو اپ ڈیٹ کرنے سے قاصر۔",
  exclude: "خارج کرنا",
  expand: "پھیلائیں۔",
  expanded: "توسیع شدہ",
  expected_return_date: "متوقع واپسی کی تاریخ",
  expense_analysis: "اخراجات کے تجزیہ کی رپورٹ",
  expense_breakdown: "اخراجات کی خرابی۔",
  expense_credit_dominant_warning:
    "کچھ ادوار خالص الٹ پلٹ ہوتے ہیں (کریڈٹ ڈیبٹ سے زیادہ ہوتے ہیں)۔",
  expense_trends: "اخراجات کے رجحانات کی رپورٹ",
  extra_discount: "اضافی رعایت",
  factor: "عامل",
  field_required: "یہ فیلڈ درکار ہے۔",
  filter_primary: "پرائمری فلٹر",
  filter_secondary: "ثانوی فلٹر",
  filters: "فلٹرز",
  final_amount: "حتمی رقم",
  financial_reports: "مالیاتی رپورٹس",
  finished: "ختم",
  finished_description:
    "تیار سامان کی اشیاء اور ان کی مختلف حالتوں کا نظم کریں۔",
  finished_goods: "تیار سامان",
  finished_setup_note: "تیار اشیاء کے لیے سائز اور مختلف سیٹ اپ ترتیب دیں۔",
  frequency: "تعدد",
  frequency_daily: "روزانہ",
  frequency_monthly: "ماہانہ",
  from_unit: "یونٹ سے",
  gate_pass: "گیٹ پاس",
  general_purchase: "عام خریداری",
  general_purchase_description:
    "کیش یا کریڈٹ کے لیے سپلائر انوائس ریکارڈ کریں اور خودکار حوالہ اوپن GRNs۔",
  general_purchase_voucher: "عام خریداری واؤچر",
  generated_combinations: "پیدا کردہ امتزاج",
  generic_error: "خرابی",
  global_sfg: "گلوبل (تمام آرٹیکلز کے لیے مشترکہ)",
  global_sfg_help:
    "ہر آرٹیکل کے لیے دستیاب ہے، اس لیے اسے usage لنکس کی ضرورت نہیں۔ اس کے SKUs آرٹیکلز سے نہیں بنتے — انہیں SKUs اسکرین پر خود بنائیں۔ سائز اور رنگ اختیاری ہیں۔",
  global_sfg_usage_disabled:
    "لاگو نہیں: گلوبل آئٹم پہلے ہی ہر آرٹیکل کے لیے دستیاب ہے۔",
  goods_receipt_note: "سامان کی رسید کا نوٹ",
  goods_receipt_note_description:
    "جب ریٹس ابھی طے نہیں ہوئے ہیں تو ریکارڈ خام مال کی مقدار موصول ہوئی ہے۔",
  goods_receipt_note_voucher: "سامان کی رسید نوٹ واؤچر",
  grade: "گریڈ",
  grade_rank: "گریڈ رینک",
  grades: "درجات",
  grand_total: "گرینڈ ٹوٹل",
  grn_reference: "GRN حوالہ",
  gross_expense: "مجموعی اخراجات",
  group: "گروپ",
  group_header: "گروپ ہیڈر",
  groups: "گروپس",
  groups_description:
    "پروڈکٹس، پارٹیوں، اکاؤنٹس اور محکموں میں استعمال ہونے والے گروپس کا نظم کریں۔",
  help_posting_class:
    "پوسٹنگ رویے کے لیے اختیاری درجہ بندی کا استعمال کیا جاتا ہے (مثال کے طور پر، بینک)۔",
  help_unit_code:
    "سسٹم کے ذریعے استعمال ہونے والی مختصر منفرد کلید (جیسے، PCS، KG)۔",
  help_unit_name: "وضاحتی نام رپورٹوں اور دستاویزات پر دکھایا گیا ہے۔",
  highest_bill: "سب سے زیادہ بل",
  highest_bucket: "چوٹی کے اخراجات کی مدت",
  home_branch: "ہوم برانچ",
  hr_screen_description:
    "اسی یونیورسل ورک فلو اور منظوریوں کا استعمال کرتے ہوئے HR اور پے رول سیٹ اپ کا نظم کریں۔",
  hr_screen_planned_note: "یہ اسکرین کا راستہ فعال ہے اور اجازتوں سے منسلک ہے۔",
  id: "ID",
  impact: "اثر",
  inactive: "غیر فعال",
  include: "شامل کریں۔",
  include_na: "N/A شامل کریں۔",
  include_non_department_postings: "غیر محکمانہ پوسٹنگ شامل کریں (N/A)",
  include_non_department_postings_hint:
    "ان لائنوں پر مشتمل ہے جہاں محکمہ لاگو نہیں ہے (نقد/بینک/ ایڈوانسز/ ٹرانسفرز)۔",
  incorrect_credentials: "غلط صارف نام یا پاس ورڈ۔",
  inventory_reports: "انوینٹری رپورٹس",
  stock_amount_report: "اسٹاک اماؤنٹ رپورٹ",
  stock_balances_report: "اسٹاک بیلنسز رپورٹ",
  stock_ledger_report: "اسٹاک لیجر رپورٹ",
  stock_movement_report: "اسٹاک موومنٹ رپورٹ",
  stock_transfer_report: "اسٹاک ٹرانسفر رپورٹ",
  transfer_out: "ٹرانسفر آؤٹ",
  transfer_in: "ٹرانسفر اِن",
  in_transit: "زیرِ ترسیل",
  max: "زیاده سے زیادہ",
  qty_in_transit: "زیرِ ترسیل مقدار",
  days_in_transit: "زیرِ ترسیل دن",
  pair_quantity: "جوڑا مقدار",
  qty_out: "آؤٹ مقدار",
  transfer_status: "ٹرانسفر اسٹیٹس",
  partially_approved: "جزوی منظور شدہ",
  ref_bill_no: "ریفرنس/بل نمبر",
  voucher_count: "واؤچر گنتی",
  mixed: "مخلوط",
  dispatch_date: "ڈسپیچ تاریخ",
  received_date: "موصول تاریخ",
  stock_ledger_error_select_date_range:
    "اسٹاک لیجر رپورٹ لوڈ کرنے کے لئے درست تاریخ کی حد منتخب کریں۔",
  stock_ledger_error_select_stock_item:
    "اسٹاک لیجر رپورٹ لوڈ کرنے کے لئے SKU، آرٹیکل یا خام مال منتخب کریں۔",
  stock_item_level: "انتخاب کی بنیاد",
  sale_rate_basis: "سیل بنیاد",
  cost_rate_basis: "کاسٹ بنیاد",
  inventory_voucher: "انوینٹری واؤچر",
  opening_stock_voucher: "اوپننگ اسٹاک واؤچر",
  item_name: "آئٹم کا نام",
  item_selector: "آئٹم سلیکٹر",
  item_type: "آئٹم کی قسم",
  items_label: "اشیاء",
  journal_type: "جرنل کی قسم",
  journal_voucher: "جرنل واؤچر",
  journal_voucher_description:
    "جمع، ایڈجسٹمنٹ، اور بند اندراجات کے لیے متوازن جرنل واؤچرز بنائیں۔",
  journal_voucher_register: "جرنل واؤچر رجسٹر",
  labours: "لیبرز",
  labours_description:
    "پیداوار اور اجرت کی کارروائی کے لیے لیبر ماسٹر ریکارڈز کا نظم کریں۔",
  last_30_days: "آخری 30 دن",
  last_3_months: "پچھلے 3 مہینے",
  last_7_days: "آخری 7 دن",
  last_month: "پچھلے مہینے",
  last_purchase_date: "آخری خریداری کی تاریخ",
  level: "سطح",
  bom_stage: "مرحلہ",
  bom_workflow_stage: "مرحلہ",
  bom_stage_mandatory_in_flow: "لازمی مرحلہ",
  bom_stage_strict_sequence: "ترتیب لازمی",
  level_account: "اکاؤنٹ لیول",
  level_department: "ڈیپارٹمنٹ لیول",
  level_group: "گروپ لیول",
  line_count: "لائن شمار",
  line_item: "لائن آئٹم",
  load_failed: "مواد لوڈ کرنے میں ناکام۔",
  load_report_to_view:
    "فلٹرز کو منتخب کریں اور رپورٹ دیکھنے کے لیے لوڈ پر کلک کریں۔",
  load_skus: "SKUs لوڈ کریں۔",
  loading: "لوڈ ہو رہا ہے۔",
  lock_posting: "لاک پوسٹنگ",
  login: "لاگ ان",
  login_failed: "لاگ ان ناکام ہو گیا۔",
  loose: "ڈھیلا",
  manage_company_locations: "برانچ کے مقامات اور دستیابی کا نظم کریں۔",
  manage_permissions: "اجازتوں کا نظم کریں۔",
  account_access: "اکاؤنٹ رسائی",
  account_access_subtitle:
    "طے کریں کہ یہ صارف اکاؤنٹ ایکٹیویٹی میں کون سے اکاؤنٹس نہیں دیکھ سکتا۔",
  account_access_subtitle_role:
    "اس رول والے تمام صارفین کے لیے اکاؤنٹ ایکٹیویٹی کی بنیادی پابندیاں۔ انفرادی صارفین انہیں تبدیل کر سکتے ہیں۔",
  account_access_financial_reports_context:
    "اکاؤنٹ ایکٹیویٹی، ملازم اور لیبر لیجر پابندیاں",
  restriction_level: "پابندی کی سطح",
  account_access_restriction_allow: "اجازت دیں (رول پابندی ختم کریں)",
  account_access_restriction_summary: "صرف تفصیلی ویو بلاک کریں",
  account_access_restriction_details: "خلاصہ اور تفصیلی ویو بلاک کریں",
  account: "اکاؤنٹ",
  employee: "ملازم",
  ledger_entity: "اکاؤنٹ / ملازم / لیبر",
  select_ledger_entity: "اکاؤنٹ، ملازم یا لیبر منتخب کریں",
  entity_access_restriction_allow: "اجازت دیں (رول پابندی ختم کریں)",
  entity_access_restriction_blocked: "بلاک شدہ (لیجر تک رسائی نہیں)",
  block_summary: "خلاصہ بلاک کریں",
  block_view_details: "تفصیلی ویو بلاک کریں",
  account_details_access_limited:
    "منتخب اکاؤنٹ کے لیے تفصیلی ویو دستیاب نہیں۔ خلاصہ دستیاب ہے۔",
  account_access_saved: "اکاؤنٹ رسائی محفوظ ہو گئی۔",
  account_access_save_failed: "اکاؤنٹ رسائی محفوظ نہیں ہو سکی۔",
  user_not_found: "صارف نہیں ملا۔",
  material_capability: "مواد",
  min_stock: "کم از کم اسٹاک",
  modules: "ماڈیولز",
  monthly: "ماہانہ",
  yearly: "سالانہ",
  monthly_short_range_daily_hint: "ٹائم گرانورٹی: ماہانہ۔",
  name: "نام",
  name_ur: "نام (اردو)",
  net_expense: "خالص اخراجات",
  net_expense_previous_period: "خالص خرچ (پچھلی مدت)",
  net_expense_this_period: "خالص خرچ (اس مدت)",
  network_error: "نیٹ ورک کی خرابی۔",
  new: "نیا",
  new_combinations_found: "نئے امتزاج ملے۔",
  new_dozen_rate: "نیا درجن ریٹ",
  new_expense: "نیا خرچہ",
  new_rate: "نیا ریٹ",
  new_value: "نئی قدر",
  no: "نہیں",
  no_data: "کوئی ڈیٹا نہیں ملا۔",
  no_data_for_selected_period: "منتخب مدت کے لیے اخراجات کے اندراجات نہیں ملے۔",
  no_entries: "ابھی تک کوئی اندراج نہیں ہے۔",
  no_labours_found_for_department:
    "منتخب محکمہ کے لیے کوئی فعال مزدور نہیں ملا۔",
  no_navigate_access_message:
    "ریکارڈز پوشیدہ ہیں کیونکہ آپ کو نیویگیشن تک رسائی نہیں ہے۔",
  no_new_combinations: "تمام منتخب کردہ امتزاج پہلے سے موجود ہیں۔",
  no_records_found: "کوئی ریکارڈ نہیں ملا",
  no_variant_dimensions: "کوئی سائز / رنگ نہیں",
  non_production_expense: "غیر پیداواری اخراجات کا تجزیہ",
  note: "نوٹ",
  of: "کی",
  ok: "ٹھیک ہے",
  old_rate: "پرانا ریٹ",
  old_value: "پرانی قدر",
  one_color: "ایک رنگ",
  one_size: "ایک سائز",
  open: "کھولیں۔",
  open_qty: "کھولیں مقدار",
  opening_balance: "اوپننگ بیلنس",
  order_by: "آرڈر بذریعہ",
  others: "دوسرے",
  our_delivery: "ہماری ڈیلیوری",
  overridden: "اوور رائڈ",
  override_mode_active: "اوور رائیڈ موڈ فعال ہے۔",
  packed: "پیک",
  packing: "پیکنگ",
  packing_type: "پیکنگ کی قسم",
  packing_types: "پیکنگ کی اقسام",
  pair_discount: "جوڑی ڈسکاؤنٹ",
  pair_rate: "جوڑی کی شرح",
  pairs: "جوڑے",
  unit_pair: "جوڑا",
  unit_dozen: "درجن",
  parties: "پارٹیاں",
  parties_label: "پارٹیاں",
  party_code: "پارٹی کوڈ",
  party_group: "پارٹی گروپ",
  party_groups: "پارٹی گروپس",
  party_groups_description: "صارفین اور سپلائرز کو تقسیم کریں۔",
  party_name: "پارٹی کا نام",
  party_type: "پارٹی کی قسم",
  password: "پاس ورڈ",
  payee: "ادا کرنے والا",
  payment_due_date: "ادائیگی کی آخری تاریخ",
  payroll_daily: "روزانہ",
  payroll_monthly: "ماہانہ",
  payroll_multiple: "متعدد",
  payroll_piece_rate: "پیس ریٹ",
  payroll_type: "پے رول کی قسم",
  payroll_wage_balance: "پے رول اور اجرت کے توازن کی رپورٹ",
  pending: "زیر التواء",
  pending_delivery_qty: "زیر التواء ترسیل کی مقدار",
  percent_of_department: "محکمہ کا %",
  percent_of_total: "کل کا %",
  period: "مدت",
  permanent_delete: "مستقل حذف کریں۔",
  permanent_delete_message: "یہ عمل مستقل طور پر ریکارڈ کو حذف کر دیتا ہے۔",
  permissions_read_only_hint:
    "آپ کو دیکھنے کی اجازت تک رسائی حاصل ہے، لیکن آپ ان میں ترمیم نہیں کر سکتے۔",
  permissions_subtitle: "صارف اور کردار تک رسائی کی سطحوں کا نظم کریں۔",
  permissions_tip_approve:
    "ریکارڈ کی حیثیت کو حتمی شکل دینے کا اختیار دیتا ہے۔",
  permissions_tip_create:
    "نئی اندراجات کو محفوظ کرنے کے لیے نیا فارم شامل کریں کو فعال کرتا ہے۔",
  permissions_tip_deactivate:
    "ریکارڈز کو غیر فعال کرنے کے اختیار کو فعال کرتا ہے۔",
  permissions_tip_delete: "مستقل طور پر ریکارڈ کو ہٹاتا ہے۔",
  permissions_tip_download: "ڈاؤن لوڈ اور ایکسپورٹ بٹن کو فعال کرتا ہے۔",
  permissions_tip_edit:
    "موجودہ ریکارڈز میں ڈیٹا کو تبدیل کرنے کی صلاحیت کو غیر مقفل کرتا ہے۔",
  permissions_tip_navigate: "موجودہ ریکارڈز میں نیویگیٹ کرنے کی اجازت دیتا ہے۔",
  permissions_tip_view: "اس ماڈیول کو کھولنے کی اجازت دیتا ہے۔",
  permissions_tip_load: "فلٹرز کے ساتھ رپورٹ ڈیٹا لوڈ کرنے کی اجازت دیتا ہے۔",
  permissions_tip_view_details:
    "رپورٹ سے ووچر/انوائس تفصیل لنکس کھولنے کی اجازت دیتا ہے۔",
  permissions_tip_print: "رپورٹ پرنٹ آؤٹ کی اجازت دیتا ہے۔",
  permissions_tip_export_excel_csv:
    "رپورٹ کو ایکسل/CSV میں ایکسپورٹ کرنے کی اجازت دیتا ہے۔",
  permissions_tip_filter_all_branches:
    "اپنی برانچ کے بجائے تمام برانچز پر فلٹر لگانے کی اجازت دیتا ہے۔",
  permissions_tip_view_cost_fields:
    "رپورٹس میں لاگت/ریٹ والے حساس کالم دیکھنے کی اجازت دیتا ہے۔",
  view_details: "تفصیلی دیکھیں",
  export_excel_csv: "ایکسپورٹ Excel/CSV",
  filter_all_branches: "تمام برانچ فلٹر",
  view_cost_fields: "لاگت کے فیلڈز دیکھیں",
  phone_1: "فون 1",
  phone_2: "فون 2",
  phone_number: "فون نمبر",
  phone_primary: "فون (بنیادی)",
  phone_secondary: "فون (ثانوی)",
  placeholder_allowance_type: "گھر، نقل و حمل، موبائل",
  placeholder_designation_role: "سیلز آفیسر",
  placeholder_employee_code: "EMP-001",
  placeholder_employee_name: "علی رضا",
  placeholder_labour_code: "LAB-001",
  placeholder_labour_name: "رفیق",
  placeholder_raw_material_name: "جیسے",
  placeholder_raw_material_name_ur: "جیسے",
  popup_blocked_new_tab: "پاپ اپ مسدود ہے۔",
  post: "پوسٹ",
  posting_class: "پوسٹنگ کلاس",
  previous_balance: "پچھلا بیلنس",
  previous_dozen_rate: "پچھلا درجن ریٹ",
  previous_period: "پچھلا دور",
  previous_period_total: "پچھلی مدت کا کل",
  previous_rate: "پچھلا ریٹ",
  primary_customer_name: "بنیادی گاہک کا نام",
  print_gate_pass: "گیٹ پاس پرنٹ کریں۔",
  thank_you_for_your_visit: "آپ کی آمد کا شکریہ",
  prepared_by: "تیار کرنے والا",
  checked_by: "جانچنے والا",
  approved_by: "منظور کرنے والا",
  proceed_change: "تبدیلی کے ساتھ آگے بڑھیں۔",
  product_group: "پروڈکٹ گروپ",
  product_groups: "پروڈکٹ گروپس",
  product_groups_bought: "پروڈکٹ گروپس خریدے گئے۔",
  product_groups_description: "RM/SFG/FG مرئیت گروپس کی وضاحت کریں۔",
  product_scope: "پروڈکٹ کا دائرہ کار",
  product_subgroups: "پروڈکٹ کے ذیلی گروپس",
  product_types: "مصنوعات کے زمرے",
  production_category: "پیداوار کا زمرہ",
  production_category_finished: "ختم",
  production_category_semi_finished: "نیم تیار",
  production_overhead: "پروڈکشن اوور ہیڈ لاگت کا تجزیہ",
  production_reports: "پیداواری رپورٹس",
  production_control_report: "پیداواری رپورٹ",
  consumption_report: "کنزمپشن رپورٹ",
  planned_consumption: "منصوبہ بند کھپت",
  consumption_report_purpose_tooltip:
    "منظور شدہ کنزمپشن ووچرز کی نقل و حرکت کو شعبہ اور آئٹم کے لحاظ سے دکھاتی ہے۔",
  department_wip_report: "ڈیپارٹمنٹ وائز زیر التوا پیداوار رپورٹ",
  department_wip_report_purpose_tooltip:
    "پچھلے اسٹیج کے نیٹ WIP بیلنس کی بنیاد پر اسٹیج وائز زیر التوا پیداوار دکھاتی ہے۔",
  report_usage_help: "اس رپورٹ کو استعمال کرنے کا طریقہ",
  department_wip_report_usage_point_1:
    "زیر التوا حساب کے لیے As Of Date کو snapshot cutoff تاریخ کے طور پر استعمال کریں۔",
  department_wip_report_usage_point_2:
    "کسی بھی شعبے کا زیر التوا حجم پچھلے اسٹیج کے net balance (IN - OUT) سے لیا جاتا ہے۔",
  department_wip_report_usage_point_3:
    "loss، consumption، اور conversion کی OUT movements زیر التوا میں خودکار منفی کر دی جاتی ہیں۔",
  department_wip_balances_report: "ڈیپارٹمنٹ WIP بیلنس رپورٹ",
  department_wip_balances_report_purpose_tooltip:
    "منتخب تاریخ تک SKU اور برانچ کے لحاظ سے موجودہ ڈیپارٹمنٹ WIP بیلنس دکھاتی ہے۔",
  department_wip_ledger_report: "ڈیپارٹمنٹ WIP لیجر رپورٹ",
  as_of_date: "بتاریخ",
  aging_bucket: "عمر بکٹ",
  pending_articles: "زیر التوا آرٹیکلز",
  avg_aging_days: "اوسط عمر (دن)",
  max_aging_days: "زیادہ سے زیادہ عمر (دن)",
  pending_pairs: "زیر التوا جوڑے",
  pending_dozen: "زیر التوا درجن",
  opening_pairs: "اوپننگ جوڑے",
  in_pairs: "اندر آنے والے جوڑے",
  out_pairs: "باہر جانے والے جوڑے",
  closing_pairs: "اختتامی جوڑے",
  closing_dozen: "اختتامی درجن",
  sku_count: "SKU گنتی",
  open_ledger: "لیجر کھولیں",
  movement: "حرکت",
  in_movement: "IN",
  out_movement: "OUT",
  production_type: "پیداواری قسم",
  select_department: "شعبہ منتخب کریں",
  select_labour: "لیبر منتخب کریں",
  select_sku: "SKU منتخب کریں",
  dcv_departments_completed: "مکمل شدہ شعبے",
  dcv_add_department: "شعبہ شامل کریں",
  dcv_labour_required_for_department:
    "{department} کے لیے لیبر منتخب کریں، ورنہ یہ شعبہ ہٹا دیں۔",
  dcv_no_rated_articles_for_department:
    "کوئی آرٹیکل ایسا نہیں جس کے ریٹ تمام منتخب شعبوں کے لیے موجود ہوں۔ {department} کے لیبر ریٹ چیک کریں۔",
  abnormal_loss_voucher: "غیر معمولی نقصان ووچر",
  finished_production_voucher: "فنشڈ پروڈکشن ووچر",
  semi_finished_production_voucher: "سیمی فنشڈ پروڈکشن ووچر",
  department_completion_voucher: "ڈیپارٹمنٹ کمپلیشن ووچر",
  consumption_voucher: "کنزمپشن ووچر",
  labour_production_voucher: "لیبر پروڈکشن ووچر",
  production_planning_voucher: "پروڈکشن پلاننگ ووچر",
  finished_production_voucher_description:
    "فنشڈ پروڈکشن ریکارڈ کریں اور متعلقہ کنزمپشن اور لیبر ووچرز خودکار بنائیں۔",
  semi_finished_production_voucher_description:
    "سیمی فنشڈ پروڈکشن ریکارڈ کریں اور متعلقہ کنزمپشن اور لیبر ووچرز خودکار بنائیں۔",
  department_completion_voucher_description:
    "ڈیپارٹمنٹ کی مکمل شدہ مقدار ریکارڈ کریں اور WIP پول میں شامل کریں۔",
  consumption_voucher_description:
    "منظور شدہ پروڈکشن ووچرز سے منسلک خودکار کنزمپشن ووچر۔",
  labour_production_voucher_description:
    "منظور شدہ پروڈکشن ووچرز سے منسلک خودکار لیبر ووچر۔",
  production_planning_voucher_description:
    "مستقبل کی پروڈکشن مقدار کی منصوبہ بندی کریں، کنزمپشن یا لیبر پوسٹنگ کے بغیر۔",
  loss_type: "نقصان کی قسم",
  plan_kind: "پلان کی قسم",
  voucher_lines_required: "ووچر لائنز لازمی ہیں۔",
  is_required: "لازمی ہے",
  must_be_positive: "صفر سے بڑا ہونا ضروری ہے",
  products: "مصنوعات",
  profit_and_loss: "منافع اور نقصان کا بیان",
  profit_derivation: "منافع کی تشریح",
  profit_derivation_note: "منتخب فلٹرز کے مطابق فارمولا اور حسابی اقدار۔",
  pl_gross_sales: "مجموعی فروخت",
  pl_sales_returns: "سیلز واپسی",
  pl_discounts: "ڈسکاؤنٹس",
  pl_net_sales: "خالص فروخت",
  pl_opening_inventory: "ابتدائی انوینٹری",
  pl_purchases: "خریداریاں",
  pl_closing_inventory: "اختتامی انوینٹری",
  pl_cogs: "فروخت شدہ مال کی لاگت (COGS)",
  pl_gross_profit: "مجموعی منافع",
  pl_operating_expenses: "آپریٹنگ اخراجات",
  pl_operating_profit_ebit: "آپریٹنگ منافع (EBIT)",
  pl_other_income: "دیگر آمدن",
  pl_inventory_adjustments: "انوینٹری ایڈجسٹمنٹ (نقصان/منافع)",
  pl_other_expenses: "دیگر اخراجات",
  pl_finance_cost: "مالی لاگت",
  pl_net_profit_before_tax: "ٹیکس سے پہلے خالص منافع",
  pl_cogs_basis:
    "منظور شدہ فروخت پر نکلے ہوئے سٹاک کی لاگت۔ ابتدائی انوینٹری، خریداریاں اور اختتامی انوینٹری صرف تناظر کے لیے ہیں۔",
  profitability_analysis: "منافع بخش تجزیہ رپورٹ",
  purchase_invoice: "عام خریداری",
  purchase_order: "خریداری کا آرڈر",
  purchase_rate: "خریداری کی شرح",
  purchase_reports: "خریداری کی رپورٹ",
  purchase_return_description: "ریکارڈ سپلائر اور وجہ کے خلاف خام مال واپس.",
  purchase_type: "خریداری کی قسم",
  quantity: "مقدار",
  quick_ranges: "فوری حدود",
  rate_change_submitted: "شرح کی تبدیلی منظوری کے لیے جمع کرائی گئی۔",
  commission_type: "کمیشن کی قسم",
  commission_type_salesman_sale: "سیلزمین کی فروخت",
  commission_type_branch_sale: "برانچ سیل",
  commission_type_transfer: "تیار مال کی منتقلی کا کمیشن",
  commission_type_party: "پارٹی کمیشن",
  commission_type_production_fg: "پیداوار کمیشن (تیار مال)",
  commission_type_production_sfg: "پیداوار کمیشن (نیم تیار مال)",
  commission_rule: "کمیشن رول",
  commission_unclassified: "غیر درجہ بند کمیشن",
  recalculate_commission: "کمیشن دوبارہ شمار کریں",
  recalculate_commission_description: "گزشتہ تاریخوں کے محفوظ کمیشن کو ہر واؤچر کی مؤثر شرح کے مطابق دوبارہ شمار کریں۔",
  commission_recalc_today_rates_warning: "کمیشن قواعد مؤثر تاریخوں کے مطابق چلتے ہیں۔ ہر واؤچر کا کمیشن اسی واؤچر کی تاریخ پر فعال ریٹ سے دوبارہ شمار ہوگا۔ دستی تبدیلی لاگو کرنے سے پہلے پرانی اور نئی رقم دیکھ لیں۔",
  commission_recalc_clear_orphans_warning: "غیر مطابقت شدہ کمیشن صفر کر دیا جائے گا۔ یہ پہلے سے درج شدہ کمیشن ختم کر دیتا ہے جو شاید ادا بھی ہو چکا ہو۔",
  commission_recalc_unmatched: "غیر مطابقت شدہ",
  commission_recalc_unmatched_hint: "ان سطروں میں درج کمیشن کسی فعال قاعدے سے نہیں بنتا۔ نیچے خانہ منتخب کیے بغیر یہ تبدیل نہیں ہوں گی۔",
  commission_recalc_rules_applied: "لاگو ہونے والے قواعد",
  commission_recalc_no_rules: "اس انتخاب کے لیے کوئی فعال کمیشن قاعدہ نہیں ہے۔",
  commission_recalc_scanned: "جانچے گئے واؤچرز",
  clear_unmatched_commission: "غیر مطابقت شدہ کمیشن بھی صفر کریں",
  changed_only: "صرف تبدیل شدہ",
  total_change: "کل تبدیلی",
  previous_rate: "پرانی",
  new_rate: "نئی",
  change: "تبدیلی",
  rows: "سطریں",
  run_preview: "جائزہ",
  apply_changes: "لاگو کریں",
  success_commission_recalculated: "کمیشن دوبارہ شمار ہو گیا۔",
  error_recalc_date_range_required: "ابتدائی اور آخری دونوں تاریخیں منتخب کریں۔",
  error_recalc_nothing_to_write: "اس انتخاب کے لیے کچھ تبدیل نہیں ہونا۔",
  error_recalc_over_limit: "ایک وقت میں بہت زیادہ سطریں ہیں۔ تاریخوں کا دورانیہ کم کریں یا ایک ملازم منتخب کریں۔",
  rate_type: "شرح کی قسم",
  view_rate_in: "ریٹ دیکھیں بطور",
  rate_type_per_dozen: "فی درجن",
  rate_type_per_pair: "فی جوڑا",
  rate_value: "ریٹ ویلیو",
  rates: "نرخ",
  raw_materials: "خام مال",
  raw_materials_description:
    "فی رنگ خریداری کی شرح کے ساتھ خام مال کو برقرار رکھیں.",
  raw_request_data: "خام درخواست کا ڈیٹا",
  read_only: "صرف پڑھنے کے لیے",
  receive_into_account: "ادائیگی موصول ہوئی اکاؤنٹ",
  received_quantity: "موصول شدہ مقدار",
  recent_vouchers: "حالیہ واؤچرز",
  ref_line: "ریف لائن",
  reject: "رد کرنا",
  rejected: "مسترد",
  remaining_amount: "باقی رقم",
  remarks: "ریمارکس",
  repair_capability: "مرمت",
  report_not_configured_yet: "یہ رپورٹ ابھی تک کنفیگر نہیں ہوئی ہے۔",
  report_type: "رپورٹ کی قسم",
  reports: "رپورٹس",
  request_approved: "درخواست منظور کر لی گئی۔",
  request_rejected: "درخواست مسترد کر دی گئی۔",
  request_type: "درخواست کی قسم",
  requested_by: "کی طرف سے درخواست کی",
  requested_entity: "درخواست کردہ ہستی",
  requester: "مانگنے والا",
  requirement_ref: "ضرورت Ref",
  resolved_from: "سے حل ہوا۔",
  return_qty: "واپسی کی مقدار",
  return_reason_damaged: "نقصان پہنچا",
  return_reason_excess_qty: "زیادہ مقدار",
  return_reason_late_delivery: "دیر سے ڈیلیوری",
  return_reason_other: "دیگر",
  return_reason_quality_issue: "معیار کا مسئلہ",
  return_reason_rate_dispute: "شرح تنازعہ",
  return_reason_wrong_item: "غلط آئٹم",
  returnable_assets: "قابل واپسی اثاثے۔",
  returnable_assets_description:
    "ظاہری/ رسید واؤچرز کے لیے واپسی کے قابل ٹولز، مولڈز، فکسچر اور لوازمات کو برقرار رکھیں۔",
  returnable_dispatch_voucher: "ڈسپیچ (باہر کی طرف)",
  returnable_receipt_voucher: "رسید (اندر کی طرف واپسی)",
  returnable_reports: "قابل واپسی رپورٹس",
  returnable_status: "قابل واپسی کی حیثیت",
  returnables: "قابل واپسی",
  pending_returnables: "زیر التوا قابل واپسی",
  overdue_returnables: "مدت سے تجاوز شدہ قابل واپسی",
  reverse_on_returns: "واپسی پر ریورس",
  rgp_outward_reference: "آر جی پی - ظاہری حوالہ",
  role_changes_global_hint:
    "کردار کی اجازت اس کردار کے لیے تفویض کردہ تمام صارفین پر لاگو ہوتی ہے۔",
  role_name_ur: "کردار کا نام (اردو)",
  roles: "کردار",
  row_notes: "قطار کے نوٹس",
  rows: "قطاریں",
  sale_mode: "سیل موڈ",
  sale_mode_direct: "براہ راست فروخت",
  sale_mode_from_so: "سیلز آرڈر سے",
  sale_qty: "فروخت کی مقدار",
  sale_rate: "فروخت کی شرح",
  sales_commission: "سیلز کمیشن",
  sales_commission_description:
    "سیلز کمیشن کے قوانین یہاں فی ملازم اور پروڈکٹ کے دائرہ کار کے مطابق ترتیب دیئے جائیں گے۔",
  sales_discount_policies: "سیلز ڈسکاؤنٹ پالیسیاں",
  sales_order: "سیلز آرڈر",
  sales_order_description:
    "زیر التواء ترسیل کی مقدار کے ساتھ کسٹمر سیلز آرڈر ریکارڈ کریں۔",
  sales_order_line: "سیلز آرڈر لائن",
  sales_reports: "سیلز رپورٹس",
  sales_voucher_description:
    "کیش/کریڈٹ ہینڈلنگ کے ساتھ سیلز آرڈرز کے خلاف براہ راست فروخت یا ترسیل ریکارڈ کریں۔",
  salesman: "سیلز مین",
  save: "محفوظ کریں۔",
  save_draft: "ڈرافٹ محفوظ کریں۔",
  saved: "محفوظ کیا گیا۔",
  saved_successfully: "کامیابی سے محفوظ ہو گیا۔",
  saving: "محفوظ کر رہا ہے...",
  scope: "دائرہ کار",
  scope_missing: "رجسٹری میں اسکوپ غائب ہے۔",
  search: "تلاش کریں۔",
  search_results_limited:
    "صرف پہلے {shown} میں سے {total} نتائج دکھائے جا رہے ہیں۔ مزید محدود کرنے کے لیے مزید لکھیں۔",
  select_account_name: "اکاؤنٹ کا نام منتخب کریں۔",
  select_all: "سبھی کو منتخب کریں۔",
  select_article: "آرٹیکل منتخب کریں۔",
  select_asset_type: "اثاثہ کی قسم منتخب کریں۔",
  select_condition: "حالت منتخب کریں۔",
  select_customer: "کسٹمر منتخب کریں۔",
  select_grn_lines: "کم از کم ایک GRN لائن منتخب کریں۔",
  select_item: "آئٹم کو منتخب کریں۔",
  select_item_type: "آئٹم کی قسم منتخب کریں۔",
  select_module: "ایک ماڈیول منتخب کریں۔",
  select_module_approval_rules:
    "منظوری کے اصول دیکھنے کے لیے سائڈبار سے ایک ماڈیول منتخب کریں۔",
  select_module_permissions:
    "اس کی اجازتوں کو دیکھنے اور اس میں ترمیم کرنے کے لیے سائڈبار سے ایک ماڈیول منتخب کریں۔",
  select_option: "آپشن منتخب کریں۔",
  select_options_to_generate: "پیدا کرنے کے لیے اختیارات منتخب کریں۔",
  select_outward_reference: "ظاہری حوالہ منتخب کریں۔",
  select_raw_material: "خام مال کو منتخب کریں۔",
  select_role_to_configure:
    "اجازتوں کو ترتیب دینے کے لیے ایک کردار منتخب کریں۔",
  select_salesman: "سیلز مین کو منتخب کریں۔",
  select_target_to_configure: "ترتیب دینے کے لیے ایک ہدف منتخب کریں۔",
  select_target_to_preview_impact:
    "اثر کا جائزہ لینے کے لیے ایک ہدف منتخب کریں۔",
  select_unit: "یونٹ منتخب کریں۔",
  select_user_to_configure: "اجازتوں کو ترتیب دینے کے لیے صارف کو منتخب کریں۔",
  select_vendor: "وینڈر کو منتخب کریں۔",
  semi_finished: "نیم تیار",
  semi_finished_description:
    "نیم تیار اشیاء اور ان کے قابل اطلاق سائز کو برقرار رکھیں۔",
  semi_finished_goods: "نیم تیار شدہ سامان",
  send_for_approval: "منظوری کے لیے بھیجیں۔",
  sent_qty: "مقدار بھیجی گئی۔",
  service_capability: "سروس",
  security: "سیکیورٹی",
  setup: "سیٹ اپ",
  sfg_part_type: "SFG حصہ کی قسم",
  show: "دکھائیں۔",
  show_raw_data: "خام ڈیٹا دکھائیں۔",
  showing: "دکھا رہا ہے۔",
  list_truncated_notice:
    "رفتار کے لیے تازہ ترین {limit} قطاریں دکھائی جا رہی ہیں۔ نتائج محدود کرنے کے لیے فلٹرز استعمال کریں۔",
  shown_rows_totals: "دکھائی گئی قطاروں کے لیے ٹوٹل",
  sign_in: "سائن ان کریں۔",
  single_grn_voucher_only: "ایک واحد واؤچر سے GRN لائنیں منتخب کریں۔",
  single_outward_voucher_only: "ایک واؤچر سے ظاہری حوالہ کی لکیریں منتخب کریں۔",
  sizes_help:
    "اس نیم تیار شدہ شے کے ذریعے استعمال ہونے والے ایک یا زیادہ سائز منتخب کریں۔",
  sku: "SKU",
  sku_code: "SKU کوڈ",
  skus: "SKUs",
  skus_description: "SKU مختلف حالتوں اور قیمتوں کو برقرار رکھیں۔",
  source: "ماخذ",
  sr_no: "Sr.No",
  start_account: "اکاؤنٹ",
  start_at: "پر شروع کریں۔",
  start_department: "محکمہ",
  start_group: "گروپ",
  step: "قدم",
  stock_count: "اسٹاک شمار",
  stock_count_adjustment_voucher: "اسٹاک کاؤنٹ واؤچر",
  stock_transfer: "اسٹاک کی منتقلی",
  reason_notes: "وجہ کی تفصیل",
  system_stock_qty: "سسٹم اسٹاک مقدار",
  physical_stock_qty: "فزیکل اسٹاک مقدار",
  difference_qty: "فرق مقدار",
  amount_difference: "فرق رقم",
  sub_group: "ذیلی گروپ",
  submitted_for_approval: "منظوری کے لیے پیش کیا گیا۔",
  viewed: "کھولا گیا",
  loaded: "لوڈ کیا گیا",
  pending_approval_updated: "زیر التوا منظوری میں ترمیم",
  report_filters: "رپورٹ فلٹرز",
  subtotal: "ذیلی کل",
  success_bulk_commission_saved: "بلک کمیشن کامیابی سے محفوظ ہو گیا۔",
  success_bulk_commission_saved_counts:
    "تخلیق کیا گیا: {created}، اپ ڈیٹ کیا گیا: {updated}۔",
  success_bulk_labour_rate_saved:
    "بڑی تعداد میں لیبر کی شرح کامیابی کے ساتھ بچ گئی۔",
  success_bulk_labour_rate_saved_counts:
    "تخلیق کیا گیا: {created}، اپ ڈیٹ کیا گیا: {updated}۔",
  labour_rate_copy_button: "دوسرے لیبر سے ریٹ کاپی کریں",
  labour_rate_copy_title: "دوسرے لیبر سے ریٹ کاپی کریں",
  labour_rate_copy_subtitle:
    "ایک لیبر کے آرٹیکل ریٹ دوسروں پر کاپی کرتا ہے۔ موجودہ ریٹ اُس وقت تک تبدیل نہیں ہوتے جب تک آپ اوور رائٹ نہ چنیں۔",
  labour_rate_copy_source: "اس لیبر سے کاپی کریں",
  labour_rate_copy_targets: "ان لیبر پر کاپی کریں",
  labour_rate_copy_targets_col: "ہدف",
  labour_rate_copy_select_source_first: "پہلے سورس لیبر منتخب کریں",
  labour_rate_copy_no_departments: "اس لیبر کے پاس کاپی کرنے کے لیے ریٹ نہیں ہیں۔",
  labour_rate_copy_no_rates: "اس شعبے میں اس لیبر کے کوئی ریٹ نہیں ہیں۔",
  labour_rate_copy_nothing:
    "کاپی کرنے کے لیے کچھ نہیں — ہر آرٹیکل پر یہی ریٹ پہلے سے موجود ہے۔",
  labour_rate_copy_narrow: "کیا کاپی کرنا ہے، محدود کریں (اختیاری)",
  labour_rate_copy_clear_filters: "فلٹر ہٹائیں",
  labour_rate_copy_pick_prompt:
    "سورس لیبر، شعبہ اور کم از کم ایک ہدف منتخب کریں۔",
  labour_rate_copy_will_copy: "{articles} آرٹیکل → {targets} لیبر = {writes} ریٹ",
  labour_rate_copy_showing:
    "{total} میں سے {shown} آرٹیکل دکھائے جا رہے ہیں۔ تمام کاپی ہوں گے۔",
  labour_rate_copy_conflict_hint:
    "وہ آرٹیکل جن پر ہدف لیبر کا پہلے سے مختلف ریٹ موجود ہے:",
  labour_rate_copy_skip: "انہیں چھوڑ دیں",
  labour_rate_copy_overwrite: "سورس ریٹ سے تبدیل کر دیں",
  labour_rate_copy_state_new: "نیا",
  labour_rate_copy_state_conflict: "ریٹ پہلے سے موجود",
  labour_rate_copy_state_identical: "یہی ریٹ",
  labour_rate_copy_blocked: "یہ کاپی وصول نہیں کر سکتے:",
  labour_rate_copy_not_assigned: "اس شعبے میں شامل نہیں",
  labour_rate_copy_inactive: "غیر فعال",
  labour_rate_copy_out_of_scope: "آپ کی برانچوں سے باہر",
  labour_rate_copy_scope_wide:
    "گروپ/سب گروپ کے عمومی ریٹ کاپی نہیں ہو سکتے — انہیں دستی طور پر شامل کریں۔",
  labour_rate_copy_two_requests:
    "مختلف ریٹ اقسام — ہر ریٹ قسم کے لیے الگ منظوری کی درخواست بنے گی۔",
  labour_rate_copy_apply: "ریٹ کاپی کریں",
  labour_rate_copy_applied: "ریٹ کاپی ہو گئے",
  error_labour_rate_copy_nothing: "موجودہ انتخاب میں کاپی کرنے کے لیے کچھ نہیں۔",
  error_labour_rate_copy_too_large:
    "ایک ساتھ بہت زیادہ ریٹ ہیں (حد {limit})۔ انتخاب کم کریں۔",
  error_select_target_labour: "کم از کم ایک ہدف لیبر منتخب کریں۔",
  summary: "خلاصہ",
  summary_row: "خلاصہ قطار",
  supplier_balance_information: "سپلائر بیلنس کی معلومات",
  supplier_balances_report: "سپلائر بیلنس کی رپورٹ",
  supplier_ledger_report: "سپلائر لیجر رپورٹ",
  supplier_analysis: "سپلائر تجزیہ",
  supplier_analysis_purpose_tooltip:
    "ایک ہی آرٹیکل کی مختلف سپلائرز سے خریداری کی شرحوں کا موازنہ — سب سے سستا سپلائر، اس سے زیادہ ادا کی گئی رقم (ممکنہ بچت)، سپلائر پر اخراجات، اور اوسط لاگت سے زیادہ چلنے والی شرحیں نمایاں کرتا ہے۔",
  by_article: "آرٹیکل کے حساب سے",
  by_supplier: "سپلائر کے حساب سے",
  only_multi_supplier_articles: "صرف متعدد سپلائر والے آرٹیکلز",
  min_price_spread_pct: "کم از کم قیمت فرق ٪",
  articles_purchased: "خریدے گئے آرٹیکلز",
  multi_supplier_articles: "متعدد سپلائر آرٹیکلز",
  potential_savings: "ممکنہ بچت",
  num_suppliers: "سپلائرز",
  total_quantity: "کل مقدار",
  total_spend: "کل اخراجات",
  min_rate: "کم از کم شرح",
  max_rate: "زیادہ سے زیادہ شرح",
  avg_rate: "اوسط شرح",
  last_rate: "آخری شرح",
  price_spread: "فرق ٪",
  article: "آرٹیکل",
  articles_supplied: "آرٹیکلز",
  cheapest_supplier: "سب سے سستا سپلائر",
  dearest_supplier: "سب سے مہنگا سپلائر",
  above_wac: "اوسط لاگت سے زیادہ",
  above_wac_tooltip:
    "اس سپلائر کی اوسط شرح آئٹم کی وزنی اوسط لاگت سے زیادہ ہے۔",
  vs_cheapest: "سستے کے مقابلے میں",
  rate_premium_vs_cheapest: "سستے کے مقابلے اوسط اضافہ",
  weighted_avg_cost: "وزنی اوسط لاگت",
  labour_ledger_report: "لیبر لیجر رپورٹ",
  labour_balances_report: "لیبر بیلنس رپورٹ",
  employee_ledger_report: "ملازم لیجر رپورٹ",
  breakdown_by_category: "قسم کے لحاظ سے تفصیل",
  employee_balances_report: "ملازم بیلنس رپورٹ",
  employee_balance_payments_label: "ادائیگیاں اور لیجر ایڈجسٹمنٹس",
  employee_balance_credit_purchases_label: "ملازم کریڈٹ خریداری",
  commission_ledger_report: "کمیشن لیجر",
  supplier_listings: "سپلائر کی فہرستیں",
  supplier_reports: "فراہم کنندہ کی رپورٹس",
  target: "ہدف",
  target_type: "ہدف کی قسم",
  taxable: "قابل ٹیکس",
  this_month: "اس مہینے",
  time_granularity: "ٹائم گرانورٹی",
  to_unit: "یونٹ کو",
  tooltip_account_type:
    "مرکزی اکاؤنٹنگ کی درجہ بندی (اثاثہ، ذمہ داری، ایکویٹی، محصول، اخراجات)۔",
  tooltip_code: "رپورٹس اور فلٹرنگ میں استعمال ہونے والا مختصر کوڈ۔",
  tooltip_contra: "اس کے پیرنٹ گروپ کے توازن کو آفسیٹ کرتا ہے۔",
  top_account_groups: "سرفہرست اکاؤنٹ گروپس",
  top_accounts: "ٹاپ اکاؤنٹس",
  top_departments: "اعلیٰ محکمے",
  top_groups: "سرفہرست گروپس",
  total_amount: "کل رقم",
  total_bill_amount: "بل کی کل رقم",
  total_credit: "کل کریڈٹ",
  total_debit: "کل ڈیبٹ",
  total_discount: "کل ڈسکاؤنٹ",
  total_returns_amount: "کل واپسی کی رقم",
  total_sales_amount: "کل فروخت کی رقم",
  transactions_count: "لین دین",
  translate_to_urdu: "اردو میں ترجمہ کریں۔",
  translation_failed: "ترجمہ دستیاب نہیں ہے۔",
  translation_fetching: "ترجمہ لا رہا ہے...",
  translation_idle: "اردو نام بھرنے کے لیے آٹو ٹرانسلیٹ پر کلک کریں۔",
  translation_ready: "ترجمہ شدہ",
  trend_chart: "رجحان چارٹ",
  trend_chart_click_hint:
    "اس مدت کو کھولنے کے لیے کسی بھی چارٹ پوائنٹ پر کلک کریں۔",
  trend_vs_previous_period: "رجحان بمقابلہ پچھلا دور",
  trial_balance: "ٹرائل بیلنس کا خلاصہ",
  unexpected_response: "غیر متوقع جواب",
  unique_identifier_hint: "اس برانچ کے لیے مختصر منفرد کوڈ (جیسے LHR01)",
  unit_code_exists: "یونٹ کوڈ پہلے سے موجود ہے۔",
  units: "یونٹس",
  unknown: "نامعلوم",
  uom_conversion_help:
    "وضاحت کریں کہ ایک یونٹ دوسرے میں کیسے تبدیل ہوتا ہے (جیسے، 1 BOX = 10 PCS)۔",
  uom_conversions: "UOM تبادلے۔",
  updated: "تازہ کاری",
  usage: "استعمال میں",
  labour_rates_description: "پیداواری اشیاء کے لیے سائز اور محکمے کے لحاظ سے لیبر ریٹس کا انتظام کریں۔",
  editing_rates_title: "نرخوں میں ترمیم:",
  editing_rates_description: "نیچے موجودہ متغیرات کے لیے جوڑی کی فروخت کی شرح کو اپ ڈیٹ کریں۔",
  usage_help: "استعمال میں مدد",
  use_credentials: "جاری رکھنے کے لیے اپنے ERP اسناد کا استعمال کریں۔",
  user_inactive: "صارف غیر فعال ہے۔",
  user_overrides_hint:
    "صرف صارف کی تبدیلیاں صرف اس صارف پر لاگو ہوتی ہیں (رول کی اجازتیں تب تک لاگو ہوتی ہیں جب تک کہ اوور رائڈ نہ ہو جائیں)۔",
  username: "صارف نام",
  users: "صارفین",
  uses_sfg: "SFG استعمال کرتا ہے۔",
  value: "قدر",
  value_type: "قدر کی قسم",
  value_type_fixed: "فکسڈ",
  value_type_percent: "فیصد",
  variance_drivers: "ویریئنس ڈرائیورز",
  variance_drivers_help:
    "پیریڈ اوور پیریڈ موومنٹ کے پیچھے اکاؤنٹ کے سب سے بڑے گروپ دکھاتا ہے۔",
  variant_id: "متغیر ID",
  variants: "متغیرات",
  variants_sent_approval: "منظوری کے بعد مختلف قسمیں شامل کی جائیں گی۔",
  supplier_type: "سپلائر کی قسم",
  supplier_type_help: "پارٹی ماسٹر ڈیٹا میں درج سپلائر گروپس۔",
  invalid_supplier_type_selection: "سپلائر کی قسم درست یا دستیاب نہیں ہے۔ دستیاب سپلائر گروپ یا سب منتخب کرکے رپورٹ دوبارہ لوڈ کریں۔",
  material_vendor: "مواد کا سپلائر",
  repair_vendor: "مرمت کا وینڈر",
  service_vendor: "سروس وینڈر",
  vendor_capabilities: "وینڈر کی صلاحیتیں۔",
  vendor_capabilities_help:
    "منتخب کریں کہ یہ سپلائر کیا سنبھال سکتا ہے (مواد، مرمت، سروس)۔",
  vendor_party: "فروش",
  version: "ورژن",
  view_pending_approval: "زیر التواء منظوری دیکھیں",
  view_voucher: "واؤچر کھولیں۔",
  voucher_deleted_read_only: "حذف شدہ واؤچر صرف پڑھنے کے لیے ہے۔",
  voucher_lines: "واؤچر لائنز",
  voucher_register: "واؤچر رجسٹر",
  voucher_summary: "واؤچر کا خلاصہ",
  transaction_details: "لین دین کی تفصیلات",
  line_items: "لائن آئٹمز",
  buyer_type: "خریدار کی قسم",
  technical_details: "تکنیکی تفصیلات (اعلی)",
  voucher_type: "واؤچر کی قسم",
  stock_type: "اسٹاک کی قسم",
  vouchers: "واؤچرز",
  vouchers_label: "واؤچرز",
  vr_no: "VR نمبر",
  weekday_fri_short: "Fr",
  weekday_mon_short: "مو",
  weekday_sat_short: "ص",
  weekday_sun_short: "ایس یو",
  weekday_thu_short: "و",
  weekday_tue_short: "ٹو",
  weekday_wed_short: "ہم",
  weekly: "ہفتہ وار",
  weekly_short_range_daily_hint: "ٹائم گرانورٹی: ہفتہ وار۔",
  welcome: "دوبارہ خوش آمدید۔",
  year_to_date: "سال تا تاریخ",
};
// AUTO-URDU-TRANSLATIONS-END

translations.ur = {
  ...translations.ur,
  sr_no: "سری نمبر",
  weekday_fri_short: "ج",
  skus: "ایس کے یوز",
  bom: "بی او ایم",
  id: "شناخت",
  cnic: "شناختی کارڈ نمبر",
  placeholder_employee_code: "ملازم-001",
  placeholder_labour_code: "لیبر-001",
  sku: "ایس کے یو",
  voucher_register_purpose_tooltip:
    "Voucher entries ko audit aur reconciliation ke liye list karta hai.",
  cash_book_purpose_tooltip:
    "Cash movement ko opening se closing balance tak dikhata hai.",
  cash_voucher_register_purpose_tooltip:
    "Sirf cash vouchers ki activity aur control view deta hai.",
  bank_transactions_purpose_tooltip:
    "Bank voucher transactions aur clearance status track karta hai.",
  expense_analysis_purpose_tooltip:
    "Kharchon ka period-wise analysis department/group/account level par deta hai.",
  expense_trends_purpose_tooltip:
    "Time ke sath expense trends aur spikes dikhata hai.",
  journal_voucher_register_purpose_tooltip:
    "Journal vouchers ka audit register dikhata hai.",
  account_activity_ledger_purpose_tooltip:
    "Selected account ki transaction-wise movement aur running balance dikhata hai.",
  trial_balance_purpose_tooltip:
    "Accounts ka debit/credit summary validation ke liye deta hai.",
  payroll_wage_balance_purpose_tooltip:
    "Payroll aur wage related balances ka control view deta hai.",
  production_overhead_purpose_tooltip:
    "Production overhead cost breakdown dikhata hai.",
  non_production_expense_purpose_tooltip:
    "Non-production expenses ka control analysis dikhata hai.",
  accrued_expenses_purpose_tooltip:
    "Accrued expenses entries ko review ke liye list karta hai.",
  profitability_analysis_purpose_tooltip:
    "Financial movement se profitability indicators analyze karta hai.",
  profit_and_loss_purpose_tooltip:
    "Period ka income vs expense summary aur net profit/loss dikhata hai.",
  supplier_listings_purpose_tooltip:
    "Suppliers ki directory aur grouping details dikhata hai.",
  supplier_ledger_report_purpose_tooltip:
    "Supplier-wise ledger movement aur running balance dikhata hai.",
  supplier_balances_report_purpose_tooltip:
    "Selected date par supplier payable balance dikhata hai.",
  labour_ledger_report_purpose_tooltip:
    "Labour-wise ledger movement aur running balance dikhata hai.",
  labour_balances_report_purpose_tooltip:
    "Labour-wise current payable/receivable balance dikhata hai.",
  employee_ledger_report_purpose_tooltip:
    "Employee-wise ledger movement aur running balance dikhata hai.",
  employee_balances_report_purpose_tooltip:
    "Employee-wise current payable/receivable balance dikhata hai.",
  purchase_reports_purpose_tooltip:
    "Purchases ko party, material, quantity aur amount ke sath analyze karta hai.",
  production_reports_purpose_tooltip:
    "Production, planning, aur pending flow reports ka main section.",
  production_control_report_purpose_tooltip:
    "Approved production output ko voucher, SKU aur department ke hisab se track karta hai.",
  consumption_report_purpose_tooltip:
    "Approved consumption vouchers ki movement ko department aur stock item ke hisab se dikhata hai.",
  planned_consumption_purpose_tooltip:
    "Planned production ko BOM expected consumption ke sath compare karta hai.",
  department_wip_balances_report_purpose_tooltip:
    "As Of date par department, SKU aur branch wise current WIP balance snapshot dikhata hai.",
  department_wip_ledger_report_purpose_tooltip:
    "Selected department aur SKU ka movement ledger aur closing balance dikhata hai.",
  inventory_reports_purpose_tooltip:
    "Stock valuation aur stock balance reports ka main section.",
  stock_amount_report_purpose_tooltip:
    "Stock quantity, rate aur amount ko filters ke mutabiq dikhata hai.",
  stock_balances_report_purpose_tooltip:
    "Stock quantities-only view dikhata hai, amount ke baghair.",
  stock_ledger_report_purpose_tooltip:
    "Selected stock type, item aur date range ke mutabiq opening, inward, outward aur closing movement ledger dikhata hai.",
  stock_movement_report_purpose_tooltip:
    "Selected filters ke mutabiq opening, production, purchase, sale, adjustment aur closing stock movement dikhata hai.",
  stock_transfer_report_purpose_tooltip:
    "Approved stock transfer in/out movement ko branch, voucher aur SKU filters ke sath dikhata hai.",
  dead_stock_report: "ڈیڈ اسٹاک رپورٹ",
  dead_stock_report_purpose_tooltip:
    "Selected period ke closing stock quantity aur value ko qty sold ke against dikhata hai, taake slow-moving aur dead stock articles identify ho sakein.",
  stock_count_accuracy_report: "اسٹاک کاؤنٹ ایکوریسی رپورٹ",
  stock_count_accuracy_report_purpose_tooltip:
    "Waqt ke sath (ہفتہ وار/ماہانہ/سالانہ) physical count system se kitna match hua, category ke lihaz se dikhata hai. Total unit (درجن) فرق aur total value فرق ke darmiyan trade-off dikhata hai. Value FG/SFG ki selling price (sale rate) hai; raw material kabhi bikta nahi is liye uski latest purchase rate use hoti hai.",
  period_grain: "مدت کی سطح",
  accuracy_trend: "ایکوریسی رجحان",
  quantity_accuracy: "مقدار کی درستگی",
  value_accuracy: "ویلیو کی درستگی",
  unit_difference: "یونٹ فرق",
  value_difference: "ویلیو کا فرق",
  total_value_difference: "کل ویلیو کا فرق",
  total_dozen_difference: "کل درجن فرق",
  difference_basis: "فرق کی بنیاد",
  difference_basis_absolute: "مطلق (کل عدم مطابقت)",
  difference_basis_net: "خالص (باہمی تلافی)",
  difference_basis_tooltip:
    "زیادہ اور کم گنتی کو کیسے جوڑا جائے۔ مطلق میں ہر غلط گنتی کو خرابی شمار کیا جاتا ہے، کچھ منسوخ نہیں ہوتا — یہ اصل گنتی کی درستگی ہے۔ خالص میں زیادہ اور کم گنتی ایک دوسرے کو منسوخ کر دیتی ہیں، جو کاؤنٹ واؤچر کے ٹوٹل سے مطابقت رکھتا ہے۔ مطلق ہمیشہ خالص سے زیادہ یا برابر ہوتا ہے۔",
  lines_counted: "شمار شدہ لائنیں",
  min_closing_qty: "کم از کم کلوزنگ مقدار",
  dead_stock_only: "صرف ڈیڈ اسٹاک",
  qty_sold_period: "فروخت شدہ مقدار (مدت)",
  turnover_ratio: "ٹرن اوور تناسب",
  turnover_ratio_tooltip:
    "Period mein Qty Sold ko Closing Qty se divide kiya jata hai. Zyada value fast-moving hai; 0 ke qareeb value ka matlab article stock ke muqable mein bohat kam bik raha hai.",
  days_of_stock_cover: "اسٹاک کوریج کے دن",
  days_of_stock_cover_tooltip:
    "Current average daily sales ki raftar par closing stock kitne dinon mein khatam hoga. Zyada value slow-moving hai; N/A ka matlab period mein koi sale nahi hui.",
  closing_qty: "کلوزنگ مقدار",
  closing_value: "کلوزنگ ویلیو",
  total_skus: "کل ایس کے یوز",
  dead_stock_sku_count: "ڈیڈ اسٹاک ایس کے یوز",
  dead_stock_value: "ڈیڈ اسٹاک ویلیو",
  sort_by: "ترتیب دیں",
  sort_closing_qty_desc: "زیادہ اسٹاک پہلے (سب سے زیادہ مقدار)",
  sort_turnover_ratio_asc: "سست ترین حرکت پہلے (کم ترین ٹرن اوور)",
  sort_stock_value_desc: "سب سے زیادہ ویلیو پہلے",
  packaging: "پیکیجنگ",
  stock_status_dead: "ڈیڈ",
  stock_status_slow: "سست حرکت",
  stock_status_healthy: "صحت مند",
  no_sales_in_period: "مدت میں کوئی فروخت نہیں",
  pending_returnables_purpose_tooltip:
    "Pending returnable cases jo abhi wapas nahi aaye unko dikhata hai.",
  overdue_returnables_purpose_tooltip:
    "Overdue returnables aur vendor performance indicators dikhata hai.",
  customer_listings_purpose_tooltip:
    "Customers ki directory aur grouping details dikhata hai.",
  customer_ledger_report_purpose_tooltip:
    "Customer-wise ledger movement aur running balance dikhata hai.",
  customer_balances_report_purpose_tooltip:
    "Selected date par customer receivable/payable balance dikhata hai.",
  customer_contact_analysis_purpose_tooltip:
    "Customer contact aur billing behavior ka summary analysis deta hai.",
  customer_analysis: "Customer Analysis",
  analyze_by: "Analyze By",
  by_phone: "Phone Number Ke Hisaab Se",
  by_name: "Naam Ke Hisaab Se",
  total_dozens: "Total Dozens",
  days_since_last_order: "Aakhri Order Ko Guzray Din",
  not_ordered_in_last_days: "Pichhle Kitne Dino Mein Order Nahi Kiya",
  total_bill_amount_range: "Total Bill Amount Range",
  min_amount: "Min",
  max_amount: "Max",
  sort_ascending: "Sort Ascending",
  sort_descending: "Sort Descending",
  sales_order_report_purpose_tooltip:
    "Sales order, delivered quantity aur remaining pending quantity track karta hai.",
  sales_report_purpose_tooltip:
    "Sales performance ko voucher, party/account aur article ke mutabiq analyze karta hai.",
  sale_return_report_purpose_tooltip:
    "Sale return quantity aur value analysis dikhata hai.",
  sales_discount_report_purpose_tooltip:
    "Discount impact ko voucher/customer level par monitor karta hai.",
  other_party: "دیگر",
  vendor_party: "وصول کنندہ",
  select_vendor: "پارٹی منتخب کریں۔",
};

Object.assign(translations.en, {
  active_users: "Active Users",
  active_users_dashboard_tooltip:
    "Branch specific: distinct active users with non-expired sessions seen in the last {minutes} minutes.",
  active_users_window: "Seen in last {minutes}m",
  aging_days: "Aging Days",
  articles: "Articles",
  availability: "Availability",
  availability_check: "Check Availability",
  availability_ok: "Availability OK",
  availability_short: "Availability Short",
  available: "Available",
  bom_error_lifecycle_requires_approved:
    "Only approved BOM can be activated or deactivated.",
  bom_error_sfg_consumed_stage_not_mapped:
    "Selected consumed stage is not mapped in BOM routing.",
  bom_error_sfg_consumed_stage_required:
    "Consumed stage is required for SFG consumption.",
  bom_error_stage_required_for_sfg: "Stage selection is required for SFG.",
  bom_header_change_apply_clear_quantities:
    "Apply header changes and clear dependent quantities?",
  bom_hint_sfg_consumed_stage:
    "The department where this sub-assembly is joined with the main product.",
  check: "Check",
  checking: "Checking",
  close: "Close",
  confirm_delete: "Confirm Delete",
  convertible_from_better_grade: "Convertible From Better Grade",
  deficit: "Deficit",
  department_count: "Department Count",
  effective_available: "Effective Available",
  fill_required_fields_then_check_availability:
    "Fill required fields and then check availability.",
  final_stage_only: "Final Stage Only",
  item: "Item",
  lines: "Lines",
  na: "N/A",
  no_data_found: "No data found.",
  no_previous_stage_requirement: "No previous-stage requirement for this row.",
  no_sfg_required_for_this_stage: "No SFG required for this stage.",
  opening_stock: "Opening Stock",
  pending_departments: "Pending Departments",
  planned: "Planned",
  previous_stage: "Previous Stage",
  product_subgroup: "Product Subgroup",
  production_unit: "Production Unit",
  recent_activity: "Recent Activity",
  required: "Required",
  select_color: "Select Color",
  select_size: "Select Size",
  short: "Short",
  source_production_voucher: "Source Production Voucher",
  stage_scope: "Stage Scope",
  system: "System",
  total_logs_today: "Total Logs Today",
  total_logs_today_dashboard_tooltip:
    "Branch specific: total activity logs created today for the selected branch.",
  total_deficit: "Total Deficit",
  type: "Type",
  return_reason_wrong_size: "Wrong Size",
  return_reason_missing_items: "Missing Items",
  return_reason_customer_changed_mind: "Customer Changed Mind",
  return_reason_quality_defect: "Quality Defect",
  vouchers_today: "Vouchers Today",
  vouchers_today_dashboard_tooltip:
    "Branch specific: vouchers posted today in the selected branch.",
  md_changes_today: "MD Changes Today",
  master_data_changes_dashboard_tooltip:
    "Global: master data changes today across all branches.",
  pending_approvals_dashboard_tooltip:
    "Branch specific: pending approvals for the selected branch.",
  view_all: "View All",
});

Object.assign(translations.en, {
  dcv_require_sfg_stock: "DCV: Require SFG stock at the consumption stage",
  dcv_require_sfg_stock_help:
    "When checked, no user or administrator can post a DCV that would consume more SFG than this branch has on hand. Earlier stages may still be recorded. When unchecked, the DCV Neg. Stock approval rule applies.",
  dcv_sfg_stock_shortage:
    "DCV cannot post: {sku} needs {required} pairs of SFG in this branch; {available} are available.",
});

Object.assign(translations.ur, {
  dcv_require_sfg_stock: "DCV: استعمال کے مرحلے پر SFG اسٹاک لازمی کریں",
  dcv_require_sfg_stock_help:
    "نشان لگانے پر کوئی صارف یا منتظم ایسا DCV پوسٹ نہیں کر سکتا جو اس برانچ کے دستیاب SFG اسٹاک سے زیادہ استعمال کرے۔ پہلے مراحل درج کیے جا سکتے ہیں۔ نشان ہٹانے پر DCV کا منفی اسٹاک منظوری کا اصول لاگو ہوگا۔",
  dcv_sfg_stock_shortage:
    "DCV پوسٹ نہیں ہو سکتا: اس برانچ میں {sku} کے {required} جوڑے درکار ہیں؛ {available} جوڑے دستیاب ہیں۔",
});

Object.assign(translations.ur, {
  pending_grn_report: "زیر التوا جی آر این (غیر بل شدہ)",
  pending_grn_report_purpose_tooltip:
    "تمام سپلائرز اور برانچز میں وہ جی آر این لائنیں جن کی موصولہ مقدار ابھی تک جنرل پرچیز واؤچر کے ذریعے مکمل طور پر بل نہیں ہوئی۔",
  pending_grn_report_quantity_only_note:
    "یہ رپورٹ صرف مقدار دکھاتی ہے۔ جی آر این لائنوں کی قیمت ابھی طے نہیں ہوئی، اس لیے کوئی مالیت کا ٹوٹل نہیں دکھایا جاتا۔",
  days_pending: "زیر التوا دن",
  billed_qty: "بل شدہ مقدار",
  pending_qty: "زیر التوا مقدار",
  grn_qty: "جی آر این مقدار",
  active_users: "فعال صارفین",
  active_users_dashboard_tooltip:
    "برانچ کے لحاظ سے: گزشتہ {minutes} منٹ میں غیر میعاد ختم سیشن والے منفرد فعال صارفین۔",
  active_users_window: "گزشتہ {minutes} منٹ میں فعال",
  aging_days: "دنوں کی عمر",
  articles: "آرٹیکلز",
  availability: "دستیابی",
  availability_check: "دستیابی چیک کریں",
  availability_ok: "دستیابی درست",
  availability_short: "دستیابی کم",
  available: "دستیاب",
  bom_error_lifecycle_requires_approved:
    "صرف منظور شدہ بی او ایم کو فعال یا غیر فعال کیا جا سکتا ہے۔",
  bom_error_sfg_consumed_stage_not_mapped:
    "منتخب شدہ خرچ مرحلہ بی او ایم روٹنگ میں میپ نہیں ہے۔",
  bom_error_sfg_consumed_stage_required:
    "ایس ایف جی خرچ کے لئے consumed stage لازمی ہے۔",
  bom_error_stage_required_for_sfg:
    "ایس ایف جی کے لئے مرحلہ منتخب کرنا لازمی ہے۔",
  bom_header_change_apply_clear_quantities:
    "ہیڈر تبدیلیاں لاگو کر کے متعلقہ مقداریں صاف کی جائیں؟",
  bom_hint_sfg_consumed_stage:
    "وہ شعبہ جہاں یہ سب اسمبلی مین پروڈکٹ کے ساتھ جوڑی جاتی ہے۔",
  check: "چیک",
  checking: "چیک ہو رہا ہے",
  close: "بند کریں",
  confirm_delete: "حذف کی تصدیق",
  convertible_from_better_grade: "بہتر گریڈ سے قابل تبدیل",
  deficit: "کمی",
  department_count: "شعبہ تعداد",
  effective_available: "موثر دستیاب",
  fill_required_fields_then_check_availability:
    "ضروری فیلڈز پُر کریں پھر دستیابی چیک کریں۔",
  final_stage_only: "صرف آخری مرحلہ",
  item: "آئٹم",
  lines: "لائنیں",
  na: "لاگو نہیں",
  no_data_found: "کوئی ڈیٹا نہیں ملا۔",
  no_previous_stage_requirement: "اس لائن کے لئے پچھلے مرحلے کی ضرورت نہیں ہے۔",
  no_sfg_required_for_this_stage:
    "اس مرحلے کے لئے کوئی ایس ایف جی درکار نہیں ہے۔",
  opening_stock: "ابتدائی اسٹاک",
  pending_departments: "زیر التوا شعبے",
  planned: "منصوبہ بند",
  previous_stage: "پچھلا مرحلہ",
  product_subgroup: "مصنوعہ ذیلی گروپ",
  production_unit: "پیداواری یونٹ",
  recent_activity: "حالیہ سرگرمی",
  required: "درکار",
  select_color: "رنگ منتخب کریں",
  select_size: "سائز منتخب کریں",
  short: "کم",
  source_production_voucher: "سورس پروڈکشن واؤچر",
  stage_scope: "مرحلہ دائرہ",
  system: "سسٹم",
  total_logs_today: "آج کے کل لاگز",
  total_logs_today_dashboard_tooltip:
    "برانچ کے لحاظ سے: منتخب برانچ میں آج بننے والے سرگرمی لاگز کی کل تعداد۔",
  total_deficit: "کل کمی",
  type: "قسم",
  return_reason_wrong_size: "غلط سائز",
  return_reason_missing_items: "اشیاء نامکمل",
  return_reason_customer_changed_mind: "کسٹمر نے فیصلہ تبدیل کیا",
  return_reason_quality_defect: "معیار میں خرابی",
  vouchers_today: "آج کے واؤچرز",
  vouchers_today_dashboard_tooltip:
    "برانچ کے لحاظ سے: منتخب برانچ میں آج پوسٹ ہونے والے واؤچرز۔",
  md_changes_today: "آج کی ماسٹر ڈیٹا تبدیلیاں",
  master_data_changes_dashboard_tooltip:
    "عالمی: تمام برانچز میں آج کی ماسٹر ڈیٹا تبدیلیاں۔",
  pending_approvals_dashboard_tooltip:
    "برانچ کے لحاظ سے: منتخب برانچ کی زیر التواء منظوریاں۔",
  view_all: "سب دیکھیں",
  size: "سائز",
  sizes: "سائز",
  sales_return: "سیلز واپسی",
  qty_in: "داخل مقدار",
  system_qty: "سسٹم مقدار",
  counted_stock: "شمار شدہ اسٹاک",
  amount_diff: "رقم کا فرق",
  select_product_group_first: "براہ کرم محفوظ کرنے سے پہلے پروڈکٹ گروپ منتخب کریں۔",
  fill_all_quantities:
    "براہ کرم ہر آرٹیکل کے لیے شمار شدہ مقدار درج کریں۔ اگر کچھ نہ ملے تو 0 درج کریں۔",
  articles_missing_added:
    "کچھ آرٹیکلز جن میں اسٹاک موجود تھا فہرست میں شامل نہیں تھے اور اب نیچے شامل کر دیے گئے ہیں۔ براہ کرم تصدیق سے پہلے ان کی شمار شدہ مقدار درج کریں۔",
  reconcile_articles_failed:
    "محفوظ کرنے سے پہلے آرٹیکل کی فہرست کی تصدیق نہیں ہو سکی۔ براہ کرم اپنا کنکشن چیک کریں اور دوبارہ کوشش کریں۔",
});

Object.assign(translations.en, {
  // --- Admin Home Dashboard ---
  not_tracked: "Not tracked",
  todays_sales: "Today's Sales",
  yesterdays_sales: "Yesterday's Sales",
  yesterday: "Yesterday",
  monthly_revenue: "Monthly Revenue",
  monthly_purchase: "Monthly Purchase",
  dozens_sold_today: "Dozens Sold Today",
  dozens_sold_yesterday: "Dozens Sold Yesterday",
  dozens_sold_week: "Dozens Sold This Week",
  dozens_sold_month: "Dozens Sold This Month",
  dzn: "dzn",
  branch_performance: "Branch Performance",
  branch_performance_note:
    "Consolidated across all branches. Receivable/Payable are netted per party within each branch, so branch totals may differ slightly from the company-wide KPI.",
  cash_bank_balance: "Cash & Bank Balance",
  accounts_receivable: "Accounts Receivable",
  accounts_payable: "Accounts Payable",
  // Short forms for the Branch Performance grid, where the column already sits
  // under an "Outstanding" group caption.
  outstanding: "Outstanding",
  receivable: "Receivable",
  payable: "Payable",
  total_payable: "Total Payable",
  total_receivable: "Total Receivable",
  orders_pending: "Orders Pending",
  // --- Order pipeline (commitments, deliberately NOT revenue) ---
  order_pipeline: "Order Pipeline",
  order_pipeline_note:
    "Booked orders are commitments, not revenue — they are not included in Sales or Monthly Revenue. Order value is recognised as revenue only when the goods are delivered.",
  sales_group: "Sales",
  orders_booked: "Orders Booked",
  orders_booked_today: "Orders Booked Today",
  orders_booked_yesterday: "Orders Booked Yesterday",
  orders_booked_month: "Orders Booked This Month",
  open_order_value: "Open Order Value",
  pending_order_value: "Pending Order Value",
  advances_received_today: "Advances Received Today",
  advances_received_yesterday: "Advances Received Yesterday",
  advances_held_open_orders: "Advances Held (Open Orders)",
  month_to_date: "Month",
  production_progress: "Production Progress",
  dispatches_today: "Dispatches Today",
  dispatches_yesterday: "Dispatches Yesterday",
  critical_alerts: "Critical Alerts",
  alerts_needing_attention: "Alerts Needing Attention",
  all_clear: "All clear — no alerts right now.",
  overdue_customer_invoices: "Overdue Customer Invoices",
  overdue_supplier_bills: "Overdue Supplier Bills",
  raw_materials_below_min: "Raw Materials Below Minimum Stock",
  employees_absent_today: "Employees Absent Today",
  production_behind_schedule: "Production Orders Behind Schedule",
  purchase_orders_awaiting_receipt: "Purchase Orders Awaiting Receipt",
  go_to_approval_center: "Go to Approval Center",
  purchase_vouchers: "Purchase Vouchers",
  sales_vouchers: "Sales Vouchers",
  journal_vouchers: "Journal Vouchers",
  payment_vouchers: "Payment Vouchers",
  inventory_adjustments: "Inventory Adjustments",
  leave_requests: "Leave Requests",
  master_data_approvals: "Master Data",
  hr_payroll_approvals: "HR & Payroll",
  other_approvals: "Other Approvals",
  view: "View",
  business_analytics: "Business Analytics",
  monthly_sales_trend: "Monthly Sales Trend",
  sales_vs_purchase: "Sales vs Purchase",
  revenue_vs_expenses: "Revenue vs Expenses",
  top_selling_products: "Top 10 Selling Products",
  production_by_stage: "Production by Stage",
  inventory_status: "Inventory Status",
  receivables_vs_payables: "Receivables vs Payables",
  period_today: "Today",
  period_week: "This Week",
  period_month: "This Month",
  period_year: "This Year",
  period_custom: "Custom",
  no_data_available: "No data available",
  inv_available: "Available",
  inv_reserved: "Reserved",
  inv_low_stock: "Low Stock",
  inv_out_of_stock: "Out of Stock",
  load_more: "Load More",
  view_record: "View Record",
  all_users: "All Users",
  all_actions: "All Actions",
  reset: "Reset",
  applies_to: "Applies To",
  max_pair_discount: "Max Discount Per Pair",
  lock_posting_help: "Prevent vouchers from posting to this account.",
  group_name: "Group Name",
  group_type: "Group Type",
  both: "Both",
  product_type: "Product Category",
  subgroup_name: "Subgroup Name",
  production_department: "Production Department",
  account_type_help:
    "Select the main classification (Asset, Liability, Equity, Revenue, Expense).",
  account_group_name_help: "Name of the account group.",
  account_group_name_placeholder: "Cash & Bank, Trade Receivables",
  urdu_name_help: "Urdu display name for reports and screens.",
  urdu_name_placeholder: "Urdu name",
  unit_name_placeholder: "Pieces, Dozen, Kilogram",
  size_name_placeholder: "7/10, 40, 41",
  color_name_placeholder: "Black, White, Mix",
  grade_name_placeholder: "A, B, C",
  grade_rank_placeholder: "1, 2, 3",
  packing_type_placeholder: "Thaili, Box, Carton",
  city_name_placeholder: "Lahore, Karachi",
  product_group_name_placeholder: "EVA, PU, Footwear",
  subgroup_name_placeholder: "Ballman, Ragzeen",
  product_type_placeholder: "Slipper, Sandal, Pumpy",
  party_group_name_placeholder: "Wholesale, Retail, Suppliers",
  department_name_placeholder: "Cutting, Stitching, Accounts",
  production_stage_placeholder: "Cutting, Stitching, Finishing",
  party_name_placeholder: "Hamza Traders",
  phone_placeholder: "0300-0000000",
  address_placeholder: "Street, area, city",
  credit_allowed_help: "Only allowed for customers. Requires a credit limit.",
  account_name_placeholder: "Cash Main, Bank Alfalah",
  liability: "Liability",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expense",
  below_required: "below required quantity",
  bom_cascade_apply_success: "Cascaded BOM update applied successfully.",
  bom_cascade_error_draft_exists:
    "A draft already exists for this article. Resolve it before applying cascaded updates.",
  bom_cascade_error_not_eligible:
    "This BOM is not eligible for a cascaded update.",
  bom_cascade_review_link: "Review",
  bom_cascade_review_title: "Review dependent BOM updates",
  bom_change_log_max_date_range:
    "Date range cannot exceed 7 days for global change log search.",
  bom_change_log_not_available:
    "BOM change log is not available in this environment.",
  bom_change_log_requires_date_range:
    "Date range is required when article and BOM number are not selected.",
  bom_copied_dependents_notice_prefix:
    "These articles' BOMs were copied from this one — review whether they need a new version:",
  cash: "Cash",
  changed: "Changed",
  changed_only: "Changed only",
  rate_changes_of_total: "{changed} of {total} rates changing",
  no_rate_changes: "No rate changes — all {total} SKUs keep their current rate",
  error_loading: "Failed to load. Click to retry.",
  error_select_target: "Please select a target.",
  fixed: "Fixed",
  flexible: "Flexible",
  insufficient_stock: "Insufficient Stock",
  items: "Items",
  link_to_sales_order: "Link to Sales Order",
  load_report: "Load Report",
  neg_stock: "Neg. Stock",
  approval_tip_create:
    "Ticked: creating a record on this screen needs approval before it takes effect.",
  approval_tip_edit:
    "Ticked: editing an existing record needs approval before it takes effect.",
  approval_tip_deactivate:
    "Ticked: deactivating a record needs approval before it takes effect.",
  approval_tip_permanent_delete:
    "Ticked: permanently deleting a record needs approval before it takes effect.",
  approval_tip_neg_stock:
    "Ticked: a voucher that would push stock below zero is sent for approval instead of posting. Unticked, it posts and stock goes negative. Users who can approve this voucher are not stopped.",
  approval_tip_na_group:
    "This is a group. Set approval rules on the screens inside it.",
  approval_tip_na_voucher_only: "Applies to vouchers only.",
  approval_tip_na_stock_only:
    "Applies only to vouchers that move stock.",
  optional: "Optional",
  rate_editable_off: "Rate: Fixed — click to allow editing",
  rate_editable_on: "Rate: Editable — click to fix",
  records: "records",
  send_whatsapp_notification: "Send WhatsApp Notification",
  send_whatsapp_notification_hint: "Notify the sales group about this rate change",
  send_whatsapp_notification_hint_new:
    "Notify the sales group about this new article",
  send_new_article_rate_title: "Send new-article rate?",
  send_new_article_rate_body:
    "Send the new article's rate message to the WhatsApp group?",
  send_and_approve: "Send & Approve",
  approve_only: "Approve only",
  notify_payees_on_approval: "Notify parties on approval (WhatsApp)",
  notify_payees_on_approval_hint:
    "When approved, WhatsApp each supplier, labour, or employee paid on this voucher.",
  notify_suppliers_on_approval: "Suppliers",
  notify_suppliers_on_approval_hint: "Notify supplier payees.",
  notify_labours_on_approval: "Labours",
  notify_labours_on_approval_hint: "Notify labour payees.",
  notify_employees_on_approval: "Employees",
  notify_employees_on_approval_hint: "Notify employee payees.",
  whatsapp_notification_failures: "WhatsApp Notification Failures",
  whatsapp_notification_failures_description:
    "Payment notifications that could not be delivered — wrong number or send failure.",
  whatsapp_messages_not_sent: "WhatsApp messages not sent",
  recipient: "Recipient",
  phone: "Phone",
  previous: "Previous",
  wa_reason_no_phone: "No phone number on record",
  wa_reason_invalid_phone: "Invalid phone number",
  wa_reason_not_on_whatsapp: "Number is not on WhatsApp",
  wa_reason_ack_error: "WhatsApp rejected the message — number unreachable",
  wa_reason_not_delivered: "Delivery not confirmed by WhatsApp",
  wa_reason_client_unavailable: "WhatsApp not connected",
  wa_status_sent: "Sent",
  wa_status_failed: "Failed",
  wa_status_resolved: "Handled",
  wa_status_queued: "Waiting to retry",
  wa_reason_max_retries: "Gave up after repeated retries",
  wa_attempts: "Attempts",
  wa_next_retry: "next try",
  wa_filter_failed: "Failures",
  wa_filter_queued: "Queued",
  wa_filter_all: "All",
  wa_mark_handled: "Mark handled",
  wa_reason_cooldown: "Paused — WhatsApp was refusing messages",
  wa_reason_chat_unavailable: "Could not open a chat with this number",
  wa_reason_cancelled: "Cancelled by user",
  wa_reason_attempts_exhausted: "Gave up after repeated delivery attempts",
  wa_reason_expired_unsent: "Too old to send",
  wa_conn_connected: "WhatsApp is connected",
  wa_conn_not_linked: "WhatsApp is not linked",
  wa_conn_not_linked_hint:
    "No messages can be sent until the session is linked again. Everything below stays queued until then — no delivery attempts are being used up.",
  wa_conn_scan_qr: "Scan QR to link",
  wa_conn_disabled: "WhatsApp sending is switched off",
  wa_conn_disabled_hint:
    "WHATSAPP_CLIENT_DISABLED is set on this server, so notifications are recorded but never sent.",
  wa_conn_cooldown: "Sending paused to protect the account",
  wa_conn_cooldown_hint:
    "WhatsApp refused several messages in a row, so sending is paused until",
  wa_queued_pending: "Notifications waiting to be sent",
  wa_cancel_all: "Cancel all queued",
  wa_cancel_all_hint:
    "Stops these from ever being sent. Do this before re-linking WhatsApp if the queue is old — reconnecting sends the whole backlog at once.",
  wa_cancel_retry: "Cancel",
  wa_confirm_cancel_row:
    "Stop retrying this notification? It will not be sent, and will be listed as cancelled.",
  wa_confirm_cancel_all:
    "Cancel every queued notification? None of them will be sent. This cannot be undone.",
  wa_conn_reconnect_drains_pending:
    "Warning: connecting also sends every waiting rate message to the group — those go out first, before the notifications above. Cancel them first if they should not go out now.",
  wa_pending_group_messages: "Rate messages waiting to be sent",
  wa_pending_group_hint:
    "Rate-change and new-article messages for the group chat. These are held in memory, not in the log below, so cancelling queued notifications does not stop them — and a server restart clears them.",
  wa_pending_dropped: "Lost because the waiting list was full",
  wa_confirm_cancel_pending_row:
    "Cancel this rate message? It will not be sent, and no record of it is kept.",
  wa_confirm_cancel_pending_all:
    "Cancel every waiting rate message? None of them will be sent, and no record is kept. This cannot be undone.",
  shortage: "Shortage",
  desc_units:
    "Define the units of measure used across items, vouchers, and stock.",
  desc_sizes: "Size labels used in variants (e.g., 7/10, 9/10).",
  desc_colors: "Color options for raw materials and finished variants.",
  desc_grades: "Quality grades for product variants.",
  desc_packing_types: "Packaging types for packed stock and variant rules.",
  desc_cities: "Maintain city master for party addresses and reporting.",
  desc_product_groups:
    "Product group visibility for raw, semi-finished, and finished items.",
  desc_product_subgroups:
    "Define reusable product sub-groups for all product groups.",
  desc_product_types: "Define product categories (e.g., Slipper, Sandal, Pumpy).",
  desc_sales_discount_policies:
    "Define the maximum allowed discount per pair for each product group.",
  desc_party_groups:
    "Organize customers and suppliers into reusable party groups.",
  desc_account_groups:
    "Define chart of account groups under standard account types.",
  desc_departments:
    "Department master for production and non-production cost centers.",
  desc_production_stages:
    "Define production stages and map each stage to a production department.",
  desc_parties: "Manage customer and supplier master records.",
  desc_accounts: "Maintain chart of accounts used in vouchers and reporting.",
});

Object.assign(translations.ur, {
  // --- Admin Home Dashboard ---
  not_tracked: "ٹریک نہیں",
  todays_sales: "آج کی فروخت",
  yesterdays_sales: "کل کی فروخت",
  // `today` had no Urdu entry, so sanitizeUrduTranslations was serving the
  // English word next to its translated "Yesterday" column.
  today: "آج",
  yesterday: "گزشتہ کل",
  monthly_revenue: "ماہانہ آمدنی",
  monthly_purchase: "ماہانہ خریداری",
  dozens_sold_today: "آج فروخت شدہ درجن",
  dozens_sold_yesterday: "کل فروخت شدہ درجن",
  dozens_sold_week: "اس ہفتے فروخت شدہ درجن",
  dozens_sold_month: "اس ماہ فروخت شدہ درجن",
  dzn: "درجن",
  branch_performance: "برانچ کارکردگی",
  branch_performance_note:
    "تمام برانچوں کا مجموعہ۔ قابل وصول/قابل ادا رقوم ہر برانچ میں فی پارٹی نیٹ کی گئی ہیں، اس لیے برانچ کے مجموعے کمپنی کے مجموعی KPI سے تھوڑے مختلف ہو سکتے ہیں۔",
  cash_bank_balance: "نقد اور بینک بیلنس",
  accounts_receivable: "قابل وصول رقوم",
  accounts_payable: "قابل ادائیگی رقوم",
  outstanding: "واجبات",
  receivable: "قابل وصول",
  payable: "قابل ادائیگی",
  total_payable: "کل قابل ادائیگی",
  total_receivable: "کل قابل وصول",
  orders_pending: "زیر التواء آرڈرز",
  // --- Order pipeline (commitments, deliberately NOT revenue) ---
  order_pipeline: "آرڈر پائپ لائن",
  order_pipeline_note:
    "بک کیے گئے آرڈرز وعدے ہیں، آمدنی نہیں — یہ فروخت یا ماہانہ آمدنی میں شامل نہیں ہیں۔ آرڈر کی رقم صرف مال کی ترسیل پر آمدنی شمار ہوتی ہے۔",
  sales_group: "فروخت",
  orders_booked: "بک شدہ آرڈرز",
  orders_booked_today: "آج بک ہونے والے آرڈرز",
  orders_booked_yesterday: "کل بک ہونے والے آرڈرز",
  orders_booked_month: "اس ماہ بک ہونے والے آرڈرز",
  open_order_value: "کھلے آرڈرز کی مالیت",
  pending_order_value: "زیر التواء آرڈرز کی مالیت",
  advances_received_today: "آج موصولہ ایڈوانس",
  advances_received_yesterday: "کل موصولہ ایڈوانس",
  advances_held_open_orders: "ایڈوانس (کھلے آرڈرز پر)",
  month_to_date: "ماہ",
  production_progress: "پیداواری پیش رفت",
  dispatches_today: "آج کی ترسیلات",
  dispatches_yesterday: "کل کی ترسیلات",
  critical_alerts: "اہم انتباہات",
  alerts_needing_attention: "توجہ طلب انتباہات",
  all_clear: "سب ٹھیک ہے — فی الحال کوئی انتباہ نہیں۔",
  overdue_customer_invoices: "واجب الادا کسٹمر انوائسز",
  overdue_supplier_bills: "واجب الادا سپلائر بلز",
  raw_materials_below_min: "کم از کم اسٹاک سے کم خام مال",
  employees_absent_today: "آج غیر حاضر ملازمین",
  production_behind_schedule: "شیڈول سے پیچھے پیداواری آرڈرز",
  purchase_orders_awaiting_receipt: "وصولی کے منتظر خریداری آرڈرز",
  go_to_approval_center: "اپروول سینٹر پر جائیں",
  purchase_vouchers: "خریداری واؤچرز",
  sales_vouchers: "فروخت واؤچرز",
  journal_vouchers: "جرنل واؤچرز",
  payment_vouchers: "ادائیگی واؤچرز",
  inventory_adjustments: "انوینٹری ایڈجسٹمنٹس",
  leave_requests: "چھٹی کی درخواستیں",
  master_data_approvals: "ماسٹر ڈیٹا",
  hr_payroll_approvals: "ایچ آر اور پے رول",
  other_approvals: "دیگر منظوریاں",
  view: "دیکھیں",
  business_analytics: "کاروباری تجزیات",
  monthly_sales_trend: "ماہانہ فروخت کا رجحان",
  sales_vs_purchase: "فروخت بمقابلہ خریداری",
  revenue_vs_expenses: "آمدنی بمقابلہ اخراجات",
  top_selling_products: "10 سب سے زیادہ فروخت ہونے والی مصنوعات",
  production_by_stage: "مرحلہ وار پیداوار",
  inventory_status: "انوینٹری کی صورتحال",
  receivables_vs_payables: "قابل وصول بمقابلہ قابل ادائیگی",
  period_today: "آج",
  period_week: "اس ہفتے",
  period_month: "اس ماہ",
  period_year: "اس سال",
  period_custom: "حسب ضرورت",
  no_data_available: "کوئی ڈیٹا دستیاب نہیں",
  inv_available: "دستیاب",
  inv_reserved: "مختص شدہ",
  inv_low_stock: "کم اسٹاک",
  inv_out_of_stock: "اسٹاک ختم",
  load_more: "مزید دیکھیں",
  view_record: "ریکارڈ دیکھیں",
  all_users: "تمام صارفین",
  all_actions: "تمام اعمال",
  reset: "ری سیٹ",
  applies_to: "لاگو ہوتا ہے",
  max_pair_discount: "زیادہ سے زیادہ ڈسکاؤنٹ فی جوڑا",
  lock_posting_help: "اس اکاؤنٹ میں واؤچرز پوسٹ ہونے سے روکیں۔",
  group_name: "گروپ کا نام",
  group_type: "گروپ کی قسم",
  both: "دونوں",
  product_type: "پروڈکٹ کا زمرہ",
  subgroup_name: "ذیلی گروپ کا نام",
  production_department: "پیداواری شعبہ",
  account_type_help:
    "بنیادی درجہ بندی منتخب کریں (اثاثہ، ذمہ داری، ایکویٹی، آمدنی، اخراجات)۔",
  account_group_name_help: "اکاؤنٹ گروپ کا نام۔",
  account_group_name_placeholder: "کیش اینڈ بینک، قابل وصول تجارتی رقوم",
  urdu_name_help: "رپورٹس اور اسکرینز کے لیے اردو ڈسپلے نام۔",
  urdu_name_placeholder: "اردو نام",
  unit_name_placeholder: "پیس، درجن، کلوگرام",
  size_name_placeholder: "7/10, 40, 41",
  color_name_placeholder: "کالا، سفید، مکس",
  grade_name_placeholder: "اے، بی، سی",
  grade_rank_placeholder: "1, 2, 3",
  packing_type_placeholder: "تھیلی، باکس، کارٹن",
  city_name_placeholder: "لاہور، کراچی",
  product_group_name_placeholder: "ای وی اے، پی یو، فٹ ویئر",
  subgroup_name_placeholder: "بالمین، رگزین",
  product_type_placeholder: "سلیپر، سینڈل، پمپی",
  party_group_name_placeholder: "ہول سیل، ریٹیل، سپلائرز",
  department_name_placeholder: "کٹنگ، سلائی، اکاؤنٹس",
  production_stage_placeholder: "کٹنگ، سلائی، فنشنگ",
  party_name_placeholder: "حمزہ ٹریڈرز",
  phone_placeholder: "0300-0000000",
  address_placeholder: "گلی، علاقہ، شہر",
  credit_allowed_help: "صرف کسٹمرز کے لیے اجازت ہے۔ کریڈٹ لمٹ درکار ہے۔",
  account_name_placeholder: "کیش مین، بینک الفلاح",
  liability: "ذمہ داری",
  equity: "ایکویٹی",
  revenue: "آمدنی",
  expense: "اخراجات",
  below_required: "مطلوبہ مقدار سے کم",
  bom_cascade_apply_success: "کاسکیڈڈ بی او ایم اپڈیٹ کامیابی سے لاگو ہو گئی۔",
  bom_cascade_error_draft_exists:
    "اس آرٹیکل کے لیے پہلے سے ایک ڈرافٹ موجود ہے۔ کاسکیڈڈ اپڈیٹس لاگو کرنے سے پہلے اسے حل کریں۔",
  bom_cascade_error_not_eligible:
    "یہ بی او ایم کاسکیڈڈ اپڈیٹ کے لیے اہل نہیں ہے۔",
  bom_cascade_review_link: "جائزہ لیں",
  bom_cascade_review_title: "منحصر بی او ایم اپڈیٹس کا جائزہ لیں",
  bom_change_log_max_date_range:
    "عالمی تبدیلی لاگ سرچ کے لیے تاریخ کی حد 7 دن سے زیادہ نہیں ہو سکتی۔",
  bom_change_log_not_available:
    "بی او ایم تبدیلی لاگ اس ماحول میں دستیاب نہیں ہے۔",
  bom_change_log_requires_date_range:
    "جب آرٹیکل اور بی او ایم نمبر منتخب نہ ہوں تو تاریخ کی حد لازمی ہے۔",
  bom_copied_dependents_notice_prefix:
    "یہ آرٹیکلز کے بی او ایم اسی سے کاپی کیے گئے تھے — جائزہ لیں کہ کیا انہیں نئے ورژن کی ضرورت ہے:",
  cash: "نقد",
  changed: "تبدیل شدہ",
  changed_only: "صرف تبدیل شدہ",
  rate_changes_of_total: "{total} میں سے {changed} ریٹس تبدیل ہو رہے ہیں",
  no_rate_changes:
    "کوئی ریٹ تبدیل نہیں ہو رہا — تمام {total} SKUs کا موجودہ ریٹ برقرار رہے گا",
  error_loading: "لوڈ کرنے میں ناکام۔ دوبارہ کوشش کے لیے کلک کریں۔",
  error_select_target: "براہ کرم ایک ہدف منتخب کریں۔",
  fixed: "مقررہ",
  flexible: "لچکدار",
  insufficient_stock: "ناکافی اسٹاک",
  items: "اشیاء",
  link_to_sales_order: "سیلز آرڈر سے لنک کریں",
  load_report: "رپورٹ لوڈ کریں",
  neg_stock: "منفی اسٹاک",
  approval_tip_create:
    "نشان لگانے پر: اس اسکرین میں نیا ریکارڈ بنانے کے لیے پہلے منظوری درکار ہوگی۔",
  approval_tip_edit:
    "نشان لگانے پر: موجودہ ریکارڈ میں ترمیم کے لیے پہلے منظوری درکار ہوگی۔",
  approval_tip_deactivate:
    "نشان لگانے پر: ریکارڈ غیر فعال کرنے کے لیے پہلے منظوری درکار ہوگی۔",
  approval_tip_permanent_delete:
    "نشان لگانے پر: ریکارڈ مستقل حذف کرنے کے لیے پہلے منظوری درکار ہوگی۔",
  approval_tip_neg_stock:
    "نشان لگانے پر: جو ووچر اسٹاک کو صفر سے نیچے لے جائے وہ پوسٹ ہونے کے بجائے منظوری کے لیے بھیجا جائے گا۔ نشان نہ ہو تو ووچر پوسٹ ہو جائے گا اور اسٹاک منفی ہو جائے گا۔ جو صارفین اس ووچر کی منظوری دے سکتے ہیں ان پر یہ لاگو نہیں ہوتا۔",
  approval_tip_na_group:
    "یہ ایک گروپ ہے۔ منظوری کے قواعد اس کے اندر موجود اسکرینز پر مقرر کریں۔",
  approval_tip_na_voucher_only: "یہ صرف ووچرز پر لاگو ہوتا ہے۔",
  approval_tip_na_stock_only:
    "یہ صرف ان ووچرز پر لاگو ہوتا ہے جو اسٹاک کو متاثر کرتے ہیں۔",
  optional: "اختیاری",
  rate_editable_off: "ریٹ: مقررہ — تبدیل کرنے کی اجازت دینے کے لیے کلک کریں",
  rate_editable_on: "ریٹ: قابل ترمیم — مقرر کرنے کے لیے کلک کریں",
  records: "ریکارڈز",
  send_whatsapp_notification: "واٹس ایپ اطلاع بھیجیں",
  send_whatsapp_notification_hint: "اس ریٹ تبدیلی کے بارے میں سیلز گروپ کو مطلع کریں",
  send_whatsapp_notification_hint_new:
    "اس نئے آرٹیکل کے بارے میں سیلز گروپ کو مطلع کریں",
  send_new_article_rate_title: "نیا آرٹیکل ریٹ بھیجیں؟",
  send_new_article_rate_body:
    "کیا نئے آرٹیکل کا ریٹ پیغام واٹس ایپ گروپ پر بھیجیں؟",
  send_and_approve: "بھیجیں اور منظور کریں",
  approve_only: "صرف منظور کریں",
  notify_payees_on_approval: "منظوری پر فریقین کو اطلاع دیں (واٹس ایپ)",
  notify_payees_on_approval_hint:
    "منظوری پر اس واؤچر میں ادائیگی پانے والے ہر سپلائر، لیبر یا ملازم کو واٹس ایپ پیغام بھیجا جائے گا۔",
  notify_suppliers_on_approval: "سپلائرز",
  notify_suppliers_on_approval_hint: "سپلائر وصول کنندگان کو اطلاع دیں۔",
  notify_labours_on_approval: "لیبرز",
  notify_labours_on_approval_hint: "لیبر وصول کنندگان کو اطلاع دیں۔",
  notify_employees_on_approval: "ملازمین",
  notify_employees_on_approval_hint: "ملازم وصول کنندگان کو اطلاع دیں۔",
  whatsapp_notification_failures: "واٹس ایپ اطلاعات کی ناکامیاں",
  whatsapp_notification_failures_description:
    "ادائیگی کی اطلاعات جو نہیں پہنچ سکیں — غلط نمبر یا بھیجنے میں ناکامی۔",
  whatsapp_messages_not_sent: "واٹس ایپ پیغامات نہیں بھیجے گئے",
  recipient: "وصول کنندہ",
  phone: "فون",
  previous: "پچھلا",
  wa_reason_no_phone: "ریکارڈ میں فون نمبر موجود نہیں",
  wa_reason_invalid_phone: "غلط فون نمبر",
  wa_reason_not_on_whatsapp: "یہ نمبر واٹس ایپ پر نہیں ہے",
  wa_reason_ack_error: "واٹس ایپ نے پیغام مسترد کر دیا — نمبر تک رسائی نہیں",
  wa_reason_not_delivered: "واٹس ایپ سے ڈیلیوری کی تصدیق نہیں ہوئی",
  wa_reason_client_unavailable: "واٹس ایپ منسلک نہیں",
  wa_status_sent: "بھیج دیا گیا",
  wa_status_failed: "ناکام",
  wa_status_resolved: "حل شدہ",
  wa_status_queued: "دوبارہ کوشش کے انتظار میں",
  wa_reason_max_retries: "بار بار کوشش کے بعد ناکام",
  wa_attempts: "کوششیں",
  wa_next_retry: "اگلی کوشش",
  wa_filter_queued: "قطار میں",
  wa_filter_failed: "ناکامیاں",
  wa_filter_all: "تمام",
  wa_mark_handled: "حل شدہ نشان زد کریں",
  wa_reason_cooldown: "روک دیا گیا — واٹس ایپ پیغامات مسترد کر رہا تھا",
  wa_reason_chat_unavailable: "اس نمبر کے ساتھ چیٹ نہیں کھل سکی",
  wa_reason_cancelled: "صارف نے منسوخ کر دیا",
  wa_reason_attempts_exhausted: "بار بار کوشش کے بعد بھیجنا بند کر دیا گیا",
  wa_reason_expired_unsent: "بہت پرانا — اب نہیں بھیجا جائے گا",
  wa_conn_connected: "واٹس ایپ منسلک ہے",
  wa_conn_not_linked: "واٹس ایپ منسلک نہیں ہے",
  wa_conn_not_linked_hint:
    "جب تک سیشن دوبارہ منسلک نہیں ہوتا، کوئی پیغام نہیں بھیجا جا سکتا۔ نیچے دی گئی تمام اطلاعات قطار میں محفوظ رہیں گی — کوئی کوشش ضائع نہیں ہو رہی۔",
  wa_conn_scan_qr: "منسلک کرنے کے لیے QR اسکین کریں",
  wa_conn_disabled: "واٹس ایپ بھیجنا بند ہے",
  wa_conn_disabled_hint:
    "اس سرور پر WHATSAPP_CLIENT_DISABLED مقرر ہے، اس لیے اطلاعات ریکارڈ تو ہوتی ہیں مگر بھیجی نہیں جاتیں۔",
  wa_conn_cooldown: "اکاؤنٹ کے تحفظ کے لیے بھیجنا روک دیا گیا",
  wa_conn_cooldown_hint:
    "واٹس ایپ نے مسلسل کئی پیغامات مسترد کیے، اس لیے بھیجنا اس وقت تک روکا گیا ہے:",
  wa_queued_pending: "بھیجنے کے انتظار میں اطلاعات",
  wa_cancel_all: "تمام قطار منسوخ کریں",
  wa_cancel_all_hint:
    "یہ اطلاعات کبھی نہیں بھیجی جائیں گی۔ اگر قطار پرانی ہے تو واٹس ایپ دوبارہ منسلک کرنے سے پہلے یہ کریں — منسلک ہوتے ہی پوری قطار ایک ساتھ بھیج دی جاتی ہے۔",
  wa_cancel_retry: "منسوخ کریں",
  wa_confirm_cancel_row:
    "کیا اس اطلاع کی کوششیں روک دی جائیں؟ یہ نہیں بھیجی جائے گی اور منسوخ شدہ کے طور پر درج ہوگی۔",
  wa_confirm_cancel_all:
    "کیا قطار میں موجود تمام اطلاعات منسوخ کر دی جائیں؟ ان میں سے کوئی نہیں بھیجی جائے گی۔ یہ عمل واپس نہیں ہو سکتا۔",
  wa_conn_reconnect_drains_pending:
    "انتباہ: منسلک ہوتے ہی انتظار میں موجود تمام ریٹ پیغامات بھی گروپ میں بھیج دیے جائیں گے — اور یہ اوپر والی اطلاعات سے پہلے جاتے ہیں۔ اگر یہ اب نہیں جانے چاہئیں تو پہلے انہیں منسوخ کریں۔",
  wa_pending_group_messages: "بھیجنے کے انتظار میں ریٹ پیغامات",
  wa_pending_group_hint:
    "گروپ چیٹ کے لیے ریٹ اپ ڈیٹ اور نئے آرٹیکل کے پیغامات۔ یہ صرف میموری میں محفوظ ہوتے ہیں، نیچے دیے گئے ریکارڈ میں نہیں — اس لیے قطار والی اطلاعات منسوخ کرنے سے یہ نہیں رکتے، اور سرور دوبارہ شروع ہونے پر ختم ہو جاتے ہیں۔",
  wa_pending_dropped: "انتظار کی فہرست بھر جانے کی وجہ سے ضائع ہوئے",
  wa_confirm_cancel_pending_row:
    "کیا یہ ریٹ پیغام منسوخ کر دیا جائے؟ یہ نہیں بھیجا جائے گا اور اس کا کوئی ریکارڈ محفوظ نہیں رہے گا۔",
  wa_confirm_cancel_pending_all:
    "کیا انتظار میں موجود تمام ریٹ پیغامات منسوخ کر دیے جائیں؟ ان میں سے کوئی نہیں بھیجا جائے گا اور کوئی ریکارڈ محفوظ نہیں رہے گا۔ یہ عمل واپس نہیں ہو سکتا۔",
  shortage: "کمی",
  desc_units:
    "وہ اکائیاں (یونٹس) بیان کریں جو آئٹمز، واؤچرز اور اسٹاک میں استعمال ہوتی ہیں۔",
  desc_sizes: "ویریئنٹس میں استعمال ہونے والے سائز لیبل (مثلاً 7/10، 9/10)۔",
  desc_colors: "خام مال اور تیار شدہ ویریئنٹس کے لیے رنگ کے اختیارات۔",
  desc_grades: "پروڈکٹ ویریئنٹس کے لیے کوالٹی گریڈز۔",
  desc_packing_types: "پیک شدہ اسٹاک اور ویریئنٹ قواعد کے لیے پیکنگ کی اقسام۔",
  desc_cities: "پارٹی ایڈریسز اور رپورٹنگ کے لیے شہروں کی ماسٹر فہرست برقرار رکھیں۔",
  desc_product_groups:
    "خام، نیم تیار اور تیار شدہ اشیاء کے لیے پروڈکٹ گروپ کی نمائش۔",
  desc_product_subgroups:
    "تمام پروڈکٹ گروپس کے لیے قابل استعمال ذیلی گروپس بنائیں۔",
  desc_product_types: "مصنوعات کے زمرے بیان کریں (مثلاً سلیپر، سینڈل، پمپی)۔",
  desc_sales_discount_policies:
    "ہر پروڈکٹ گروپ کے لیے فی جوڑا زیادہ سے زیادہ اجازت یافتہ ڈسکاؤنٹ بیان کریں۔",
  desc_party_groups: "کسٹمرز اور سپلائرز کو قابل استعمال پارٹی گروپس میں منظم کریں۔",
  desc_account_groups: "معیاری اکاؤنٹ اقسام کے تحت چارٹ آف اکاؤنٹ گروپس بیان کریں۔",
  desc_departments: "پیداواری اور غیر پیداواری کاسٹ سینٹرز کے لیے شعبہ ماسٹر۔",
  desc_production_stages:
    "پیداواری مراحل بیان کریں اور ہر مرحلے کو ایک پیداواری شعبے سے منسلک کریں۔",
  desc_parties: "کسٹمر اور سپلائر ماسٹر ریکارڈز کا انتظام کریں۔",
  desc_accounts: "واؤچرز اور رپورٹنگ میں استعمال ہونے والا چارٹ آف اکاؤنٹس برقرار رکھیں۔",
});

// Withdrawing an own pending approval request (approvals page).
Object.assign(translations.en, {
  withdraw: "Withdraw",
  withdrawn: "Withdrawn",
  approval_withdrawn: "Approval request withdrawn.",
  confirm_withdraw_title: "Withdraw Request",
  confirm_withdraw_approval:
    "This request will stop waiting for approval. Nothing is deleted, and you can submit it again.",
});

Object.assign(translations.ur, {
  withdraw: "واپس لیں",
  withdrawn: "واپس لی گئی",
  approval_withdrawn: "منظوری کی درخواست واپس لے لی گئی ہے۔",
  confirm_withdraw_title: "درخواست واپس لیں",
  confirm_withdraw_approval:
    "یہ درخواست منظوری کے انتظار میں نہیں رہے گی۔ کوئی ریکارڈ حذف نہیں ہوگا اور آپ دوبارہ جمع کرا سکتے ہیں۔",
});

// Dashboard: Top Selling Products measure toggle, per-user activity feed, and
// mobile line-entry helpers. NOTE: translations.ur is reassigned wholesale as
// late as line 3680, so Urdu keys must live in a trailing Object.assign like
// this one or they are silently discarded.
Object.assign(translations.en, {
  activity_per_user: "Latest per user",
  add_item: "Add item",
  line_items: "Line Items",
  no_activity_yet: "No activity yet",
  row: "Row",
});

Object.assign(translations.ur, {
  // "dozens" was left untranslated by the machine-translation pass.
  dozens: "درجن",
  activity_per_user: "ہر صارف کی تازہ ترین سرگرمی",
  add_item: "آئٹم شامل کریں",
  line_items: "تفصیلی سطریں",
  no_activity_yet: "ابھی تک کوئی سرگرمی نہیں",
  row: "سطر",
});

// Approvals: the mandatory reason a checker types when rejecting a request (and
// a maker types when withdrawing one), plus the surfaces that show it back to
// the requester. Same trailing-Object.assign rule as the block above --
// translations.ur is reassigned wholesale further up the file, so these must
// stay at the tail. Urdu is not optional here: STRICT_URDU_UI defaults on, and
// sanitizeUrduTranslations already ran long before this block exists, so a
// missing key renders "ترجمہ درکار" rather than falling back to English.
Object.assign(translations.en, {
  reject_request: "Reject Request",
  reject_reason: "Reason for rejection",
  reject_reason_placeholder:
    "Explain why this request is being rejected. The requester will see this.",
  reject_reason_required: "Enter a reason before rejecting this request.",
  rejection_reason: "Rejection Reason",
  withdraw_request: "Withdraw Request",
  withdraw_reason: "Reason for withdrawal",
  withdraw_reason_placeholder:
    "Explain why you are pulling this request back. Approvers will see this.",
  withdraw_reason_required: "Enter a reason before withdrawing this request.",
  withdrawal_reason: "Withdrawal Reason",
  approval_rejected_detail_with_reason:
    "Your approval request was rejected: {summary} — Reason: {reason}",
  // System-generated decision notes (see utils/approval-decision-notes.js).
  decision_note_voucher_deleted:
    "Closed automatically: the voucher was deleted.",
  decision_note_voucher_confirmed:
    "Closed automatically: the voucher was confirmed.",
  decision_note_self_resolved:
    "Closed automatically: the requester resolved this themselves.",
});

Object.assign(translations.ur, {
  reject_request: "درخواست مسترد کریں",
  reject_reason: "مسترد کرنے کی وجہ",
  reject_reason_placeholder:
    "وضاحت کریں کہ یہ درخواست کیوں مسترد کی جا رہی ہے۔ درخواست دہندہ کو یہ نظر آئے گی۔",
  reject_reason_required: "اس درخواست کو مسترد کرنے سے پہلے وجہ درج کریں۔",
  rejection_reason: "مسترد کرنے کی وجہ",
  withdraw_request: "درخواست واپس لیں",
  withdraw_reason: "واپس لینے کی وجہ",
  withdraw_reason_placeholder:
    "وضاحت کریں کہ آپ یہ درخواست کیوں واپس لے رہے ہیں۔ منظوری دینے والوں کو یہ نظر آئے گی۔",
  withdraw_reason_required: "اس درخواست کو واپس لینے سے پہلے وجہ درج کریں۔",
  withdrawal_reason: "واپس لینے کی وجہ",
  approval_rejected_detail_with_reason:
    "آپ کی منظوری کی درخواست مسترد کر دی گئی: {summary} — وجہ: {reason}",
  decision_note_voucher_deleted: "خود بخود بند: واؤچر حذف کر دیا گیا۔",
  decision_note_voucher_confirmed: "خود بخود بند: واؤچر کی تصدیق ہو گئی۔",
  decision_note_self_resolved:
    "خود بخود بند: درخواست دہندہ نے خود اسے مکمل کر دیا۔",
});

// Voucher line grids show a chosen article as plain text with a small pencil
// button that swaps that one row back to the picker (see the opening stock and
// stock count voucher views). Same trailing-Object.assign rule as the blocks
// above -- translations.ur is reassigned wholesale further up the file.
Object.assign(translations.en, {
  change_article: "Change Article",
  error_lines_required: "At least one valid line is required.",
});

Object.assign(translations.ur, {
  change_article: "مضمون تبدیل کریں",
  error_lines_required: "کم از کم ایک درست سطر درکار ہے۔",
});

// Approving a SKU rate change messages the sales group. The confirm modal on
// the approvals screen used to cover new articles only, so edits and bulk rate
// updates sent silently -- these are the edit-side strings for that same modal,
// plus the line telling the approver what the requester had ticked. Same
// trailing-Object.assign rule as the blocks above.
Object.assign(translations.en, {
  send_rate_change_title: "Send rate change to WhatsApp?",
  send_rate_change_body:
    "Approving updates the rate either way. Choose whether the sales group is also notified.",
  requester_asked_to_send: "The requester asked for a WhatsApp notification.",
  requester_asked_not_to_send:
    "The requester asked NOT to send a WhatsApp notification.",
});

Object.assign(translations.ur, {
  send_rate_change_title: "ریٹ کی تبدیلی واٹس ایپ پر بھیجیں؟",
  send_rate_change_body:
    "منظوری سے ریٹ ہر صورت اپ ڈیٹ ہو جائے گا۔ منتخب کریں کہ سیلز گروپ کو بھی اطلاع دی جائے یا نہیں۔",
  requester_asked_to_send:
    "درخواست دہندہ نے واٹس ایپ اطلاع بھیجنے کا کہا تھا۔",
  requester_asked_not_to_send:
    "درخواست دہندہ نے واٹس ایپ اطلاع نہ بھیجنے کا کہا تھا۔",
});

// Per-branch commission rates + effective dating, and the employment window on
// employees. Same trailing-Object.assign rule as the blocks above: translations.ur
// is reassigned wholesale further up, and sanitizeUrduTranslations has already
// run by the time this executes -- so a key missing from the ur block renders
// "ترجمہ درکار" rather than quietly falling back to English.
Object.assign(translations.en, {
  all_employee_branches: "All branches (this employee)",
  show_past_rates: "Show past rates",
  past_rate: "Past rate",
  shadowed_rate: "Shadowed by a more specific rate",
  effective_to_hint: "Leave blank — applies until changed",
  employment_start_date: "Start Date",
  employment_end_date: "End Date",
  employment_end_date_hint: "Leave blank if still employed",
  error_effective_from_required: "Select the date this rate starts applying.",
  error_employee_not_at_branch:
    "This employee is not mapped to the selected branch.",
  backdated_recalc_title: "This rate starts in the past",
  backdated_recalc_body:
    "{count} posted voucher(s) fall in this range. They still hold the old commission until you recalculate them.",
  review_and_recalculate: "Review & recalculate",
  not_now: "Not now",
});

Object.assign(translations.ur, {
  all_employee_branches: "تمام برانچز (اسی ملازم کی)",
  show_past_rates: "پچھلے ریٹ دکھائیں",
  past_rate: "پچھلا ریٹ",
  shadowed_rate: "زیادہ مخصوص ریٹ کی وجہ سے غیر مؤثر",
  effective_to_hint: "خالی چھوڑ دیں — تبدیلی تک لاگو رہے گا",
  employment_start_date: "ملازمت شروع ہونے کی تاریخ",
  employment_end_date: "ملازمت ختم ہونے کی تاریخ",
  employment_end_date_hint: "اگر ملازمت جاری ہے تو خالی چھوڑ دیں",
  error_effective_from_required:
    "وہ تاریخ منتخب کریں جس سے یہ ریٹ لاگو ہوگا۔",
  error_employee_not_at_branch:
    "یہ ملازم منتخب کردہ برانچ سے منسلک نہیں ہے۔",
  backdated_recalc_title: "یہ ریٹ گزشتہ تاریخ سے شروع ہو رہا ہے",
  backdated_recalc_body:
    "اس مدت میں {count} واؤچر پوسٹ شدہ ہیں۔ دوبارہ حساب کرنے تک ان پر پرانا کمیشن ہی لاگو رہے گا۔",
  review_and_recalculate: "جائزہ لیں اور دوبارہ حساب کریں",
  not_now: "ابھی نہیں",
});

// Stock Ledger: the voucher code alone ("DCV-4", "STN_OUT-237") never says what
// the movement was or where it went, so the report prints a plain-language
// voucher kind under the code and leads the Details cell with the counterparty.
// Same trailing-Object.assign rule as the blocks above -- every en key needs its
// ur twin here or Urdu renders "ترجمہ درکار".
Object.assign(translations.en, {
  sent_to: "Sent to",
  received_from: "Received from",
  against_voucher: "Against",
  party: "Party",
  voucher_kind_production_completion: "Production Completion",
  voucher_kind_production_consumption: "Production Consumption",
  voucher_kind_production_labour: "Production Labour",
  voucher_kind_production_plan: "Production Plan",
  voucher_kind_abnormal_loss: "Abnormal Loss",
  voucher_kind_branch_transfer_out: "Branch Transfer (Sent)",
  voucher_kind_branch_transfer_in: "Branch Transfer (Received)",
  voucher_kind_stock_count: "Stock Count Adjustment",
  voucher_kind_opening_stock: "Opening Stock",
  voucher_kind_purchase_invoice: "Purchase Invoice",
  voucher_kind_purchase_return: "Purchase Return",
  voucher_kind_sale: "Sale",
  voucher_kind_sales_order: "Sales Order",
  voucher_kind_returnable_dispatch: "Returnable Dispatch",
  voucher_kind_returnable_receipt: "Returnable Receipt",
});

Object.assign(translations.ur, {
  sent_to: "بھیجا گیا",
  received_from: "موصول ہوا از",
  against_voucher: "کے مقابل",
  party: "پارٹی",
  voucher_kind_production_completion: "پروڈکشن تکمیل",
  voucher_kind_production_consumption: "پروڈکشن کھپت",
  voucher_kind_production_labour: "پروڈکشن لیبر",
  voucher_kind_production_plan: "پروڈکشن پلان",
  voucher_kind_abnormal_loss: "غیر معمولی نقصان",
  voucher_kind_branch_transfer_out: "برانچ ٹرانسفر (بھیجا گیا)",
  voucher_kind_branch_transfer_in: "برانچ ٹرانسفر (موصول)",
  voucher_kind_stock_count: "اسٹاک کاؤنٹ ایڈجسٹمنٹ",
  voucher_kind_opening_stock: "ابتدائی اسٹاک",
  voucher_kind_purchase_invoice: "خریداری انوائس",
  voucher_kind_purchase_return: "خریداری واپسی",
  voucher_kind_sale: "فروخت",
  voucher_kind_sales_order: "سیلز آرڈر",
  voucher_kind_returnable_dispatch: "قابل واپسی روانگی",
  voucher_kind_returnable_receipt: "قابل واپسی وصولی",
});

const formatDateDisplay = (value, fallback = "-") => {
  if (value === null || value === undefined || value === "") return fallback;
  const text = String(value).trim();
  const ymdMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) return `${ymdMatch[3]}-${ymdMatch[2]}-${ymdMatch[1]}`;
  const isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})[T\s].*$/);
  if (isoMatch) return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return text || fallback;
  const dd = String(dt.getDate()).padStart(2, "0");
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const yyyy = String(dt.getFullYear());
  return `${dd}-${mm}-${yyyy}`;
};

const trimTrailingZeros = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (!text.includes(".")) return text === "-0" ? "0" : text;
  const normalized = text
    .replace(/(\.\d*?[1-9])0+$/, "$1")
    .replace(/\.0+$/, "")
    .replace(/\.$/, "");
  return normalized === "-0" ? "0" : normalized;
};

const formatNumberDisplay = (value, options = {}) => {
  const fallback = Object.prototype.hasOwnProperty.call(options, "fallback")
    ? options.fallback
    : "-";
  if (value === null || value === undefined || value === "") return fallback;
  const decimals =
    Number.isInteger(options.decimals) && options.decimals >= 0
      ? options.decimals
      : null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    const raw = String(value).trim();
    return raw || fallback;
  }
  const rounded =
    decimals === null ? numeric : Number(numeric.toFixed(decimals));
  if (options.grouping) return rounded.toLocaleString("en-PK", { maximumFractionDigits: decimals ?? 20 });
  return trimTrailingZeros(String(rounded));
};

const STRICT_URDU_UI = String(process.env.STRICT_URDU_UI || "1").trim() !== "0";
const URDU_MISSING_FALLBACK = "ترجمہ درکار";

const hasOwn = (obj, key) =>
  Boolean(obj) && Object.prototype.hasOwnProperty.call(obj, key);

const normalizeDynamicToken = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

const RETURN_REASON_DYNAMIC_MAP = {
  wrong_size: "return_reason_wrong_size",
  wrong_item: "return_reason_wrong_item",
  quality_defect: "return_reason_quality_defect",
  quality_issue: "return_reason_quality_issue",
  missing_items: "return_reason_missing_items",
  customer_changed_mind: "return_reason_customer_changed_mind",
  late_delivery: "return_reason_late_delivery",
  other: "return_reason_other",
  damaged: "return_reason_damaged",
  excess_qty: "return_reason_excess_qty",
  rate_dispute: "return_reason_rate_dispute",
};

const PRODUCTION_CATEGORY_DYNAMIC_MAP = {
  fg: "production_category_finished",
  finished: "production_category_finished",
  finished_goods: "production_category_finished",
  sfg: "production_category_semi_finished",
  semi_finished: "production_category_semi_finished",
  semifinished: "production_category_semi_finished",
  semi_finished_goods: "production_category_semi_finished",
  rm: "raw_material",
  raw_material: "raw_material",
  rawmaterial: "raw_material",
  raw_materials: "raw_materials",
};

const resolveDynamicTranslationKey = (key) => {
  const normalizedKey = String(key || "").trim();
  if (normalizedKey.startsWith("return_reason_")) {
    const suffix = normalizeDynamicToken(
      normalizedKey.slice("return_reason_".length),
    );
    return RETURN_REASON_DYNAMIC_MAP[suffix] || `return_reason_${suffix}`;
  }
  if (normalizedKey.startsWith("production_category_")) {
    const suffix = normalizeDynamicToken(
      normalizedKey.slice("production_category_".length),
    );
    return PRODUCTION_CATEGORY_DYNAMIC_MAP[suffix] || normalizedKey;
  }
  return null;
};

const resolveKnownTranslation = (
  locale,
  key,
  { strictUrdu = STRICT_URDU_UI } = {},
) => {
  const ur = translations.ur || {};
  const en = translations.en || {};
  if (locale === "ur") {
    if (hasOwn(ur, key) && ur[key]) return ur[key];
    if (!strictUrdu && hasOwn(en, key) && en[key]) return en[key];
    return null;
  }
  if (hasOwn(en, key) && en[key]) return en[key];
  return null;
};

const resolveTranslation = (locale, key) => {
  const normalizedKey = String(key || "").trim();
  const direct = resolveKnownTranslation(locale, normalizedKey);
  if (direct) return direct;

  const dynamicKey = resolveDynamicTranslationKey(normalizedKey);
  if (dynamicKey) {
    const dynamicValue = resolveKnownTranslation(locale, dynamicKey);
    if (dynamicValue) return dynamicValue;
  }

  if (locale === "ur") return URDU_MISSING_FALLBACK;
  return normalizedKey || key;
};

// BOM Readiness report. sanitizeUrduTranslations already ran far above, so it
// will NOT backfill anything added down here -- every key needs an explicit
// Urdu entry or the report silently renders English words inside an RTL page.
Object.assign(translations.en, {
  bom_readiness_report: "BOM Readiness",
  bom_readiness_report_description:
    "Find articles that cannot be produced yet - the FG recipe or the SFG part recipe is missing or unapproved.",
  bom_readiness_report_tooltip:
    "An article needs an approved FG BOM, plus an approved BOM for every semi-finished part it uses. This lists the pairs that are only half built.",
  bom_readiness_issue: "Issue",
  bom_readiness_checked: "Articles checked",
  bom_readiness_problems: "Need attention",
  bom_readiness_include_inactive: "Include inactive articles",
  bom_readiness_sort_severity: "Most serious first",
  bom_readiness_all_clear: "Every article checked is ready to produce.",
  bom_readiness_state_missing: "Missing",
  bom_readiness_uses_sfg: "Uses SFG",
  bom_readiness_fg_bom: "FG BOM",
  bom_readiness_sfg_part: "SFG part",
  bom_readiness_sfg_bom: "SFG BOM",
  bom_readiness_issue_all: "All",
  bom_readiness_issue_problems: "Problems only",
  bom_readiness_issue_fg_missing_sfg_ready: "SFG ready, FG not ready",
  bom_readiness_issue_fg_bom_missing: "FG BOM missing",
  bom_readiness_issue_sfg_bom_missing: "SFG BOM missing",
  bom_readiness_issue_sfg_not_linked: "No SFG part linked",
  bom_readiness_issue_fg_bom_not_approved: "FG BOM not approved",
  bom_readiness_issue_sfg_bom_not_approved: "SFG BOM not approved",
  bom_readiness_issue_sfg_orphan: "SFG not used by any article",
  bom_readiness_issue_ready: "Ready",
});

Object.assign(translations.ur, {
  bom_readiness_report: "بی او ایم تیاری",
  bom_readiness_report_description:
    "ایسے آرٹیکل تلاش کریں جو ابھی تیار نہیں ہو سکتے - ایف جی یا ایس ایف جی کی ریسیپی غائب یا غیر منظور شدہ ہے۔",
  bom_readiness_report_tooltip:
    "ہر آرٹیکل کے لیے منظور شدہ ایف جی بی او ایم اور ہر نیم تیار پرزے کا منظور شدہ بی او ایم ضروری ہے۔",
  bom_readiness_issue: "مسئلہ",
  bom_readiness_checked: "جانچے گئے آرٹیکل",
  bom_readiness_problems: "توجہ درکار",
  bom_readiness_include_inactive: "غیر فعال آرٹیکل شامل کریں",
  bom_readiness_sort_severity: "سب سے سنگین پہلے",
  bom_readiness_all_clear: "جانچے گئے تمام آرٹیکل تیار ہیں۔",
  bom_readiness_state_missing: "غائب",
  bom_readiness_uses_sfg: "ایس ایف جی استعمال",
  bom_readiness_fg_bom: "ایف جی بی او ایم",
  bom_readiness_sfg_part: "ایس ایف جی پرزہ",
  bom_readiness_sfg_bom: "ایس ایف جی بی او ایم",
  bom_readiness_issue_all: "تمام",
  bom_readiness_issue_problems: "صرف مسائل",
  bom_readiness_issue_fg_missing_sfg_ready:
    "ایس ایف جی تیار، ایف جی تیار نہیں",
  bom_readiness_issue_fg_bom_missing: "ایف جی بی او ایم غائب",
  bom_readiness_issue_sfg_bom_missing: "ایس ایف جی بی او ایم غائب",
  bom_readiness_issue_sfg_not_linked:
    "کوئی ایس ایف جی پرزہ منسلک نہیں",
  bom_readiness_issue_fg_bom_not_approved:
    "ایف جی بی او ایم غیر منظور شدہ",
  bom_readiness_issue_sfg_bom_not_approved:
    "ایس ایف جی بی او ایم غیر منظور شدہ",
  bom_readiness_issue_sfg_orphan:
    "کسی آرٹیکل میں استعمال نہیں",
  bom_readiness_issue_ready: "تیار",
});

module.exports = (req, res, next) => {
  const cookies = parseCookies(req);
  const requested =
    (req.query && req.query.lang) ||
    cookies.lang ||
    (req.headers["accept-language"] || "").split(",")[0];
  const normalized = (requested || "en").toLowerCase();
  const locale = normalized.startsWith("ur") ? "ur" : "en";

  if (req.query && req.query.lang) {
    setCookie(res, "lang", locale, {
      path: "/",
      sameSite: "Lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  req.locale = locale;
  res.locals.locale = locale;
  res.locals.t = (key) => resolveTranslation(locale, key);
  res.locals.formatDateDisplay = formatDateDisplay;
  res.locals.formatNumberDisplay = formatNumberDisplay;
  next();
};

// Cross-branch work-in-process transfer. STN_OUT gained a mode that moves half-made pairs
// between branches, so the dispatch screen and its gate pass need to name the mode and the
// production stage the pairs came off. Same trailing-Object.assign rule as the blocks above:
// translations.ur is reassigned wholesale further up the file, so these must stay at the tail.
// Urdu is mandatory here -- STRICT_URDU_UI is on by default, so a missing key renders
// "ترجمہ درکار" rather than quietly falling back to English.
Object.assign(translations.en, {
  work_in_process: "Work In Process",
  work_in_process_transfer: "Work In Process Transfer",
  production_stage: "Production Stage",
  transfer_stage_output: "Send part-finished pairs to another branch",
  wip_select_stage_first:
    "Select a production stage first — available pairs are counted at that stage.",
});

Object.assign(translations.ur, {
  // select_stage predates this block and was only ever defined in English.
  select_stage: "مرحلہ منتخب کریں",
  work_in_process: "زیرِ تکمیل کام",
  work_in_process_transfer: "زیرِ تکمیل کام کی منتقلی",
  production_stage: "پیداواری مرحلہ",
  transfer_stage_output: "نامکمل جوڑے دوسری برانچ بھیجیں",
  wip_select_stage_first:
    "پہلے پیداواری مرحلہ منتخب کریں — دستیاب جوڑے اسی مرحلے پر شمار ہوتے ہیں۔",
});

// Ledger description labels. The party/account ledgers compose a sales line
// into one sentence ("Article: X | Qty: ... | Line Total: ...") and the HR
// ledgers fall back to a generated label; both used to be assembled from
// English literals, so the Urdu column still read in English. Same
// trailing-Object.assign rule as the blocks above, and Urdu is mandatory --
// STRICT_URDU_UI is on by default, so a missing key renders the
// "translation needed" marker instead of quietly falling back to English.
Object.assign(translations.en, {
  line_total: "Line Total",
  ledger_more_lines: "more",
});

Object.assign(translations.ur, {
  line_total: "لائن کل",
  ledger_more_lines: "مزید",
});

Object.assign(translations.en, {
  department_wip_reason: "Department WIP Physical Count",
  wip_count_effect_title: "This adjusts department work in progress quantities",
  wip_count_help: "Choose a production department, then enter the actual pairs for every listed article. Confirming adjusts that department's WIP balance to the counted quantities. It does not change FG, SFG, or RM warehouse stock.",
  wip_count_today_explanation: "Record today's physical count. Approved changes post immediately; other changes wait for Administrator approval.",
  wip_count_system_qty: "System Pairs",
  wip_count_physical_qty: "Counted Pairs",
  wip_count_variance: "Variance",
  wip_count_selective_note: "Articles previously handled by this department load automatically. Enter a counted quantity for each; enter 0 when none are present.",
  wip_count_add_article: "Add an article to this count",
  wip_count_add_button: "Add Article",
  wip_count_unit_cost: "Unit Cost / Pair",
  wip_count_cost_help: "For an article with no department WIP cost, enter its unit cost per pair when counting more than the system quantity.",
  wip_count_invalid_unit_cost: "Enter a valid unit cost per pair for a newly added article with a positive count.",
  wip_count_empty_department: "No articles have been handled by this department yet.",
  wip_count_load_failed: "Unable to load department articles. Check your connection and try again.",
  wip_count_fill_all_quantities: "Enter a whole-number counted quantity for every article. Zero is valid.",
  wip_count_too_many_articles: "This department has more than 500 articles. Contact an administrator before counting.",
  wip_count_today_only: "Department WIP counts must use today's date.",
  wip_count_use_reason_mode: "Select Department WIP Physical Count from the reason list to count department quantities.",
  wip_count_immutable: "A posted or pending department WIP count cannot be edited or deleted. Create a new count to correct it.",
  wip_count_submitted: "Change submitted for Administrator approval.",
  wip_count_posted: "Department WIP count posted successfully.",
  wip_count_invalid_department: "Select a valid production department.",
  wip_count_invalid_voucher: "Department WIP count voucher is invalid.",
  wip_count_lines_required: "Add at least one article.",
  wip_count_invalid_input: "Enter a department, reason, notes, and counted articles.",
  wip_count_invalid_line: "An article or quantity in the count is invalid.",
  wip_count_stale_balance: "Department quantities changed since the count was loaded. Refresh and recount before posting.",
  wip_count_missing_cost: "This article has no department WIP cost. Enter a unit cost per pair before increasing its count.",
  wip_count_no_variance: "Enter at least one counted quantity that differs from the system quantity.",
});

Object.assign(translations.ur, {
  department_wip_reason: "شعبے کے زیرِ تکمیل مال کی حقیقی گنتی",
  wip_count_effect_title: "یہ شعبے کے زیرِ تکمیل مال کی مقدار درست کرتا ہے",
  wip_count_help: "پیداواری شعبہ منتخب کریں اور ہر آرٹیکل کے حقیقی جوڑے درج کریں۔ تصدیق پر اس شعبے کا زیرِ تکمیل بیلنس گنی ہوئی مقدار کے مطابق ہوگا۔ گودام کے FG، SFG یا RM اسٹاک میں تبدیلی نہیں ہوگی۔",
  wip_count_today_explanation: "آج کی حقیقی گنتی درج کریں۔ منظور شدہ تبدیلی فوراً لاگو ہوگی؛ دیگر منظوری کے لیے جائیں گی۔",
  wip_count_system_qty: "سسٹم کے جوڑے",
  wip_count_physical_qty: "گنے ہوئے جوڑے",
  wip_count_variance: "فرق",
  wip_count_selective_note: "اس شعبے میں پہلے کام ہونے والے آرٹیکلز خودکار طور پر آتے ہیں۔ ہر ایک کی گنی ہوئی مقدار درج کریں؛ موجود نہ ہونے پر صفر لکھیں۔",
  wip_count_add_article: "اس گنتی میں آرٹیکل شامل کریں",
  wip_count_add_button: "آرٹیکل شامل کریں",
  wip_count_unit_cost: "فی جوڑا لاگت",
  wip_count_cost_help: "اگر آرٹیکل کی اس شعبے میں زیرِ تکمیل لاگت موجود نہیں تو سسٹم سے زیادہ مقدار گنتے وقت فی جوڑا لاگت درج کریں۔",
  wip_count_invalid_unit_cost: "مثبت گنتی والے نئے آرٹیکل کے لیے درست فی جوڑا لاگت درج کریں۔",
  wip_count_empty_department: "اس شعبے میں ابھی کسی آرٹیکل پر کام نہیں ہوا۔",
  wip_count_load_failed: "شعبے کے آرٹیکلز لوڈ نہیں ہو سکے۔ کنکشن چیک کرکے دوبارہ کوشش کریں۔",
  wip_count_fill_all_quantities: "ہر آرٹیکل کے لیے مکمل عدد میں گنی ہوئی مقدار درج کریں۔ صفر درست ہے۔",
  wip_count_too_many_articles: "اس شعبے میں 500 سے زیادہ آرٹیکلز ہیں۔ گنتی سے پہلے منتظم سے رابطہ کریں۔",
  wip_count_today_only: "شعبے کے زیرِ تکمیل مال کی گنتی آج کی تاریخ پر ہونی چاہیے۔",
  wip_count_use_reason_mode: "شعبے کی مقدار گننے کے لیے وجہ میں شعبے کے زیرِ تکمیل مال کی حقیقی گنتی منتخب کریں۔",
  wip_count_immutable: "زیرِ التوا یا درج شدہ شعبے کی گنتی تبدیل یا حذف نہیں ہو سکتی۔ درستگی کے لیے نئی گنتی بنائیں۔",
  wip_count_submitted: "تبدیلی منتظم کی منظوری کے لیے جمع کر دی گئی ہے۔",
  wip_count_posted: "ڈیپارٹمنٹ کی گنتی کامیابی سے درج ہو گئی۔",
  wip_count_invalid_department: "درست پیداواری شعبہ منتخب کریں۔",
  wip_count_invalid_voucher: "ڈیپارٹمنٹ گنتی واؤچر درست نہیں ہے۔",
  wip_count_lines_required: "کم از کم ایک آرٹیکل شامل کریں۔",
  wip_count_invalid_input: "شعبہ، وجہ، تفصیل اور گنے ہوئے آرٹیکلز درج کریں۔",
  wip_count_invalid_line: "گنتی میں آرٹیکل یا مقدار درست نہیں ہے۔",
  wip_count_stale_balance: "گنتی کھولنے کے بعد شعبے کی مقدار بدل گئی ہے۔ دوبارہ تازہ کرکے گنتی درج کریں۔",
  wip_count_missing_cost: "اس آرٹیکل کی شعبے میں زیرِ تکمیل لاگت موجود نہیں ہے۔ مقدار بڑھانے سے پہلے فی جوڑا لاگت درج کریں۔",
  wip_count_no_variance: "کم از کم ایک گنی ہوئی مقدار سسٹم کی مقدار سے مختلف درج کریں۔",
});

module.exports.translations = translations;
module.exports.resolveTranslation = resolveTranslation;

Object.assign(translations.en, {
  next_stage: "Next Stage",
  transfer_type: "Transfer Type",
  regular_stock: "Stock",
  wip_transfer_short: "WIP",
  current_stage: "Current Stage",
  stage_dispute: "Dispute",
  stage_dispute_override: "Current stage differs",
  stage_dispute_reason: "Dispute Reason",
  wip_select_next_stage_first: "Select the next stage first.",
  wip_current_stage_required: "Current stage could not be determined. Check the item and next stage.",
  wip_dispute_reason_required: "Enter a reason for the disputed stage.",
  wip_next_stage_required: "Next stage is required.",
  wip_dispute_reason_long: "Dispute reason is too long.",
  wip_dispute_current_required: "Current stage is required for a dispute.",
  wip_next_stage_unreachable: "Next stage is not reachable for SKU",
  wip_current_stage_invalid: "Current stage is not a valid predecessor for SKU",
  wip_mixed_current_stages: "Items with different current stages need separate transfer vouchers.",
  wip_current_stage_unresolved: "Current stage could not be determined.",
  wip_route_changed: "Production route changed. Review the transfer stages and submit again.",
  wip_stock_type_invalid: "Work-in-process requires finished or semi-finished stock.",
  wip_preview_item_count: "Select between 1 and 100 items.",
  wip_preview_item_invalid: "Invalid item in voucher lines.",
  wip_stage_preview_timeout: "Stage lookup timed out. Try again.",
  wip_stage_mismatch_warning: "BOM expected current stage:",
  wip_choose_current_stage: "Select the actual Current Stage to deduct WIP from the correct production department.",
  wip_source_check_timeout: "Stock check timed out. Try again.",
});

Object.assign(translations.ur, {
  next_stage: "اگلا مرحلہ",
  transfer_type: "منتقلی کی قسم",
  regular_stock: "اسٹاک",
  wip_transfer_short: "زیرِ تکمیل",
  current_stage: "موجودہ مرحلہ",
  stage_dispute: "اختلاف",
  stage_dispute_override: "موجودہ مرحلہ مختلف ہے",
  stage_dispute_reason: "اختلاف کی وجہ",
  wip_select_next_stage_first: "پہلے اگلا مرحلہ منتخب کریں۔",
  wip_current_stage_required: "موجودہ مرحلے کا تعین نہیں ہو سکا۔ آئٹم اور اگلا مرحلہ چیک کریں۔",
  wip_dispute_reason_required: "مختلف مرحلے کی وجہ درج کریں۔",
  wip_next_stage_required: "اگلا مرحلہ ضروری ہے۔",
  wip_dispute_reason_long: "اختلاف کی وجہ بہت طویل ہے۔",
  wip_dispute_current_required: "اختلاف کی صورت میں موجودہ مرحلہ ضروری ہے۔",
  wip_next_stage_unreachable: "اس SKU کے لیے اگلا مرحلہ دستیاب نہیں:",
  wip_current_stage_invalid: "اس SKU کے لیے موجودہ مرحلہ درست سابقہ مرحلہ نہیں:",
  wip_mixed_current_stages: "مختلف موجودہ مرحلوں والی اشیا کے لیے الگ منتقلی واؤچر بنائیں۔",
  wip_current_stage_unresolved: "موجودہ مرحلے کا تعین نہیں ہو سکا۔",
  wip_route_changed: "پیداواری ترتیب بدل گئی ہے۔ منتقلی کے مرحلے چیک کر کے دوبارہ جمع کرائیں۔",
  wip_stock_type_invalid: "زیرِ تکمیل کام کے لیے تیار یا نیم تیار اسٹاک ضروری ہے۔",
  wip_preview_item_count: "ایک سے سو تک اشیا منتخب کریں۔",
  wip_preview_item_invalid: "واؤچر کی سطروں میں غلط آئٹم ہے۔",
  wip_stage_preview_timeout: "مرحلہ تلاش کرنے میں وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔",
  wip_stage_mismatch_warning: "BOM کے مطابق متوقع موجودہ مرحلہ:",
  wip_choose_current_stage: "درست پیداواری شعبے کے WIP اسٹاک سے کمی کرنے کے لیے اصل موجودہ مرحلہ منتخب کریں۔",
  wip_source_check_timeout: "اسٹاک چیک کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔",
});

Object.assign(translations.en, {
  change_submitted_admin_approval: "Change submitted for Administrator approval.",
  repack_rules: "Packaging conversion rules",
  repack_rules_help: "Choose an article and a permitted packing change. On a sale, only a shortage of the selected destination packing is converted from the matching source SKU.",
  back_to_skus: "Back to SKUs",
  add_repack_rule: "Add conversion rule",
  edit_repack_rule: "Edit conversion rule",
  repack_rule_material_help: "Enter only the extra packing material. The shoe production BOM is never consumed again. Enable the rule when it is ready for sales.",
  repack_from: "From packing",
  select_packing: "Select packing",
  repack_to: "To packing",
  repack_consume_material: "Packing material to consume",
  repack_pairs_per_pack: "Pairs in one packing unit",
  repack_qty_per_pack: "RM quantity for that unit",
  repack_optional_details: "Optional material details and recovery",
  repack_material_color: "Material color (blank for uncolored stock)",
  repack_material_size: "Material size (blank for unsized stock)",
  repack_no_color: "No color",
  repack_no_size: "No size",
  repack_recover_material: "Reusable material to return",
  repack_no_recovery: "No material recovery",
  repack_recover_qty_per_pair: "Return quantity per pair (RM base unit)",
  repack_recover_color: "Return material color",
  repack_recover_size: "Return material size",
  repack_enable_on_sale: "Auto repack on sale (enabled)",
  repack_existing_rules: "Existing conversion rules",
  repack_conversion: "Conversion",
  repack_rule_invalid: "Choose a finished article, two different packing types, a positive number of pairs per pack, and a valid packing material quantity. Recovery requires both a material and quantity.",
  repack_ambiguous_rule: "More than one active packing conversion can supply this SKU. Ask an administrator to leave one rule enabled.",
  repack_source_missing: "No single matching source SKU was found for this packing conversion. Check article, size, grade, color, and packing.",
  repack_source_short: "Matching source packing does not have enough stock to complete this sale.",
  repack_material_short: "Packing raw material stock is insufficient to complete this sale.",
  repack_cost_invalid: "Packing conversion cost cannot be calculated safely. Check stock values.",
  repack_rollback_missing: "A packing conversion stock entry is missing; this voucher cannot be changed safely.",
  repack_sale_notice: "Auto repack: {qty} pairs converted to the requested packing.",
  repack_sale_detail: "Auto repack: {qty} pairs converted from {source} to {target} for this sale.",
  repack_approval_summary: "Packaging conversion: {item} / {source} → {target}",
  voucher_already_submitted: "This voucher was already saved. The existing voucher has been opened.",
  error_voucher_form_expired: "This voucher form has expired. Refresh the page before saving.",
  error_voucher_submission_conflict: "This form was already used for a different voucher. Open a new voucher form.",
});

Object.assign(translations.ur, {
  change_submitted_admin_approval: "تبدیلی ایڈمنسٹریٹر کی منظوری کے لیے جمع کر دی گئی ہے۔",
  repack_rules: "پیکنگ کی تبدیلی کے اصول",
  repack_rules_help: "آرٹیکل اور اجازت یافتہ پیکنگ تبدیلی منتخب کریں۔ فروخت پر مطلوبہ پیکنگ کی صرف کمی اسی خصوصیات والے دوسرے SKU سے پوری کی جائے گی۔",
  back_to_skus: "SKUs پر واپس",
  add_repack_rule: "تبدیلی کا اصول شامل کریں",
  edit_repack_rule: "تبدیلی کا اصول تبدیل کریں",
  repack_rule_material_help: "صرف اضافی پیکنگ کا خام مال درج کریں۔ جوتے کا پیداواری BOM دوبارہ استعمال نہیں ہوگا۔ اصول تیار ہونے پر اسے فعال کریں۔",
  repack_from: "موجودہ پیکنگ",
  select_packing: "پیکنگ منتخب کریں",
  repack_to: "مطلوبہ پیکنگ",
  repack_consume_material: "استعمال ہونے والا پیکنگ خام مال",
  repack_pairs_per_pack: "ایک پیکنگ یونٹ میں جوڑے",
  repack_qty_per_pack: "اس یونٹ کے لیے خام مال کی مقدار",
  repack_optional_details: "اختیاری خام مال اور واپسی کی تفصیل",
  repack_material_color: "خام مال کا رنگ (بغیر رنگ کے لیے خالی)",
  repack_material_size: "خام مال کا سائز (بغیر سائز کے لیے خالی)",
  repack_no_color: "بغیر رنگ",
  repack_no_size: "بغیر سائز",
  repack_recover_material: "واپس آنے والا قابل استعمال خام مال",
  repack_no_recovery: "کوئی خام مال واپس نہیں",
  repack_recover_qty_per_pair: "فی جوڑا واپسی کی مقدار (بنیادی اکائی)",
  repack_recover_color: "واپس آنے والے خام مال کا رنگ",
  repack_recover_size: "واپس آنے والے خام مال کا سائز",
  repack_enable_on_sale: "فروخت پر خودکار پیکنگ تبدیلی فعال کریں",
  repack_existing_rules: "موجودہ تبدیلی کے اصول",
  repack_conversion: "تبدیلی",
  repack_rule_invalid: "تیار شدہ آرٹیکل، دو مختلف پیکنگ اقسام، اور خام مال کی درست مقدار منتخب کریں۔ واپسی کے لیے خام مال اور مقدار دونوں درکار ہیں۔",
  repack_ambiguous_rule: "اس SKU کے لیے ایک سے زیادہ فعال پیکنگ تبدیلیاں ہیں۔ منتظم سے صرف ایک اصول فعال رکھنے کو کہیں۔",
  repack_source_missing: "پیکنگ کی تبدیلی کے لیے ایک واضح مماثل SKU نہیں ملا۔ آرٹیکل، سائز، گریڈ، رنگ اور پیکنگ چیک کریں۔",
  repack_source_short: "مماثل موجودہ پیکنگ کے اسٹاک سے یہ فروخت پوری نہیں ہو سکتی۔",
  repack_material_short: "پیکنگ کے خام مال کا اسٹاک اس فروخت کے لیے ناکافی ہے۔",
  repack_cost_invalid: "پیکنگ تبدیلی کی لاگت محفوظ طریقے سے نہیں نکالی جا سکی۔ اسٹاک کی قدر چیک کریں۔",
  repack_rollback_missing: "پیکنگ تبدیلی کا اسٹاک اندراج موجود نہیں؛ یہ واؤچر محفوظ طریقے سے تبدیل نہیں ہو سکتا۔",
  repack_sale_notice: "خودکار پیکنگ تبدیلی: {qty} جوڑے مطلوبہ پیکنگ میں تبدیل ہوئے۔",
  repack_sale_detail: "خودکار پیکنگ تبدیلی: اس فروخت کے لیے {qty} جوڑے {source} سے {target} میں تبدیل ہوئے۔",
  repack_approval_summary: "پیکنگ کی تبدیلی: {item} / {source} → {target}",
  voucher_already_submitted: "یہ واؤچر پہلے ہی محفوظ ہو چکا ہے۔ موجودہ واؤچر کھول دیا گیا ہے۔",
  error_voucher_form_expired: "یہ واؤچر فارم پرانا ہو گیا ہے۔ محفوظ کرنے سے پہلے صفحہ تازہ کریں۔",
  error_voucher_submission_conflict: "یہ فارم کسی دوسرے واؤچر کے لیے استعمال ہو چکا ہے۔ نیا واؤچر فارم کھولیں۔",
});
Object.assign(translations.en, require("../../utils/salary-commission-translations").en);
Object.assign(translations.ur, require("../../utils/salary-commission-translations").ur);
Object.assign(translations.en, require('../../utils/guaranteed-pay-translations').en);
Object.assign(translations.ur, require('../../utils/guaranteed-pay-translations').ur);

Object.assign(translations.en, {
  labour_rate_zero_grade_b: "Rs 0 for Grade B SKUs",
  labour_rate_zero_grade_b_hint: "Set Grade B SKUs to zero for all selected articles and labours in this batch. Other grades keep their entered rates.",
  production_articles: "Production articles",
});
Object.assign(translations.ur, {
  labour_rate_zero_grade_b: "گریڈ بی کے ایس کے یوز کی شرح صفر روپے",
  labour_rate_zero_grade_b_hint: "اس بیچ کے تمام منتخب آرٹیکلز اور لیبرز کے گریڈ بی ایس کے یوز کی شرح صفر کریں۔ دوسرے گریڈز کی درج کردہ شرحیں برقرار رہیں گی۔",
  production_articles: "پیداواری آرٹیکلز",
});

Object.assign(translations.en, { consumption_source_unattributed: "{count} older consumption entries could not be linked reliably to an individual production article and are excluded from this filtered result. Select ALL to include them." });
Object.assign(translations.ur, { consumption_source_unattributed: "{count} پرانے استعمال کے اندراجات کو کسی ایک پیداواری آرٹیکل سے قابل اعتماد طریقے سے منسلک نہیں کیا جا سکا، اس لیے وہ اس فلٹر شدہ نتیجے میں شامل نہیں۔ انہیں دیکھنے کے لیے تمام منتخب کریں۔" });

Object.assign(translations.en, require('../../utils/salary-review-translations').en);
Object.assign(translations.ur, require('../../utils/salary-review-translations').ur);
Object.assign(translations.en, require('../../utils/payroll-ledger-translations').en);
Object.assign(translations.ur, require('../../utils/payroll-ledger-translations').ur);

Object.assign(translations.en, require('../../utils/stock-production-report-translations').en);
Object.assign(translations.ur, require('../../utils/stock-production-report-translations').ur);

// Shared homepage period controls and analytics states.
Object.assign(translations.en, {
  dashboard_period: "Dashboard period",
  dashboard_retry: "Retry charts",
  dashboard_unavailable: "Unavailable",
  dashboard_skus_available: "SKUs in stock",
  dashboard_skus_empty: "SKUs out of stock",
  dashboard_rm_low: "Raw materials below minimum",
  dashboard_completed_pairs: "Completed pairs",
  dashboard_stage_unassigned: "Unassigned stage",
  dashboard_current_snapshot: "Current balances across all branches; independent of the selected period.",
  dashboard_stage_note: "Approved department completions, measured in pairs.",
  dashboard_production_pending: "Pending Work by Department",
  dashboard_production_pending_note: "Pairs waiting after each department for the next step. Current approved on-hand balances across all branches; in-transit pairs are excluded.",
  dashboard_pending_pairs: "Waiting pairs",
  dashboard_total_waiting: "Total waiting",
  dashboard_oldest_waiting: "Oldest waiting",
  dashboard_waiting_days_unit: "days",
  dashboard_overdue_receipts_note: "Only unpaid balances past their due date. Approved receipts and credits clear the oldest balances first.",
  dashboard_top_products_note: "Amount is net of returns; dozens count sales.",
  dashboard_product_grouping: "Group products by",
  dashboard_product_measure: "Rank products by",
  dashboard_revenue_expenses_purchases: "Revenue, Expenses & Stock Purchases",
  dashboard_expenses_purchases: "Expenses & Stock Purchases",
  dashboard_net_stock_purchases: "Net stock purchases",
  dashboard_profit_trend: "Profit Trend",
  dashboard_profit_trend_note: "Gross profit and net profit before tax across all branches.",
  dashboard_stock_purchase_note: "Stock purchases include raw materials bought on credit or in cash, less discounts and returns.",
  dashboard_net_sales_note: "Sales amounts include deductions for returns.",
  dashboard_approved_entries_note: "Approved accounting entries for the selected period.",
  dashboard_rolling_period: "Last 7/30 days",
  dashboard_calendar_period: "This week/month",
  dashboard_last_30_days: "Last 30 days",
  dashboard_period_rolling_note: "Includes today. Activity charts and branch period totals cover the last 30 days.",
  dashboard_period_calendar_note: "Week starts Monday. Activity charts and branch period totals cover this month to date.",
  dashboard_revenue_30_days: "Revenue · Last 30 days",
  dashboard_revenue_this_month: "Revenue · This month",
  dashboard_purchases_30_days: "Purchases · Last 30 days",
  dashboard_purchases_this_month: "Purchases · This month",
  dashboard_dozens_7_days: "Dozens Sold · Last 7 days",
  dashboard_dozens_30_days: "Dozens Sold · Last 30 days",
  dashboard_orders_30_days: "Orders Booked · Last 30 days",
  dashboard_sales_trend: "Sales Trend",
});

// Shared homepage period controls and analytics states.
Object.assign(translations.ur, {
  dashboard_period: "ڈیش بورڈ کی مدت",
  dashboard_retry: "چارٹس دوبارہ لوڈ کریں",
  dashboard_unavailable: "دستیاب نہیں",
  dashboard_skus_available: "اسٹاک میں موجود SKU",
  dashboard_skus_empty: "اسٹاک سے خالی SKU",
  dashboard_rm_low: "کم از کم مقدار سے کم خام مال",
  dashboard_completed_pairs: "مکمل شدہ جوڑے",
  dashboard_stage_unassigned: "غیر متعین مرحلہ",
  dashboard_current_snapshot: "تمام برانچوں کے موجودہ بیلنس؛ منتخب مدت سے آزاد۔",
  dashboard_stage_note: "منظور شدہ شعبہ وار تکمیل، جوڑوں میں۔",
  dashboard_production_pending: "شعبہ وار منتظر کام",
  dashboard_production_pending_note: "ہر شعبے کے بعد اگلے کام کے منتظر جوڑے۔ تمام برانچوں کے موجودہ منظور شدہ، موجود مال کا بیلنس؛ راستے میں موجود جوڑے شامل نہیں۔",
  dashboard_pending_pairs: "منتظر جوڑے",
  dashboard_total_waiting: "کل منتظر جوڑے",
  dashboard_oldest_waiting: "سب سے پرانا انتظار",
  dashboard_waiting_days_unit: "دن",
  dashboard_overdue_receipts_note: "صرف مقررہ تاریخ گزرنے کے بعد باقی واجب الادا رقم۔ منظور شدہ وصولیاں اور کریڈٹ پہلے پرانے بیلنس ادا کرتے ہیں۔",
  dashboard_top_products_note: "رقم میں واپسی منہا ہے؛ درجن صرف فروخت کے ہیں۔",
  dashboard_product_grouping: "مصنوعات کی گروپ بندی",
  dashboard_product_measure: "مصنوعات کی درجہ بندی کا پیمانہ",
  dashboard_revenue_expenses_purchases: "آمدنی، اخراجات اور اسٹاک کی خریداری",
  dashboard_expenses_purchases: "اخراجات اور اسٹاک کی خریداری",
  dashboard_net_stock_purchases: "اسٹاک کی خالص خریداری",
  dashboard_profit_trend: "منافع کا رجحان",
  dashboard_profit_trend_note: "تمام شاخوں کا مجموعی منافع اور ٹیکس سے پہلے خالص منافع۔",
  dashboard_stock_purchase_note: "اسٹاک کی خریداری میں ادھار یا نقد خریدا گیا خام مال شامل ہے۔ رعایتیں اور واپسی کی رقم منہا کی گئی ہے۔",
  dashboard_net_sales_note: "فروخت کی رقم میں واپس شدہ مال کی رقم منہا ہے۔",
  dashboard_approved_entries_note: "منتخب مدت کی منظور شدہ حسابی اندراجات۔",
  dashboard_rolling_period: "گزشتہ 7/30 دن",
  dashboard_calendar_period: "اس ہفتے/ماہ",
  dashboard_last_30_days: "گزشتہ 30 دن",
  dashboard_period_rolling_note: "آج شامل ہے۔ سرگرمی کے چارٹس اور برانچ کی مدتی رقوم گزشتہ 30 دنوں کی ہیں۔",
  dashboard_period_calendar_note: "ہفتہ پیر سے شروع ہوتا ہے۔ سرگرمی کے چارٹس اور برانچ کی مدتی رقوم اس ماہ کے آغاز سے آج تک کی ہیں۔",
  dashboard_revenue_30_days: "آمدنی · گزشتہ 30 دن",
  dashboard_revenue_this_month: "آمدنی · اس ماہ",
  dashboard_purchases_30_days: "خریداری · گزشتہ 30 دن",
  dashboard_purchases_this_month: "خریداری · اس ماہ",
  dashboard_dozens_7_days: "فروخت شدہ درجن · گزشتہ 7 دن",
  dashboard_dozens_30_days: "فروخت شدہ درجن · گزشتہ 30 دن",
  dashboard_orders_30_days: "بک شدہ آرڈرز · گزشتہ 30 دن",
  dashboard_sales_trend: "فروخت کا رجحان",
});

Object.assign(translations.en, {
  report_bill_reference: "Bill #",
  report_rate_not_confirmed: "Rate not confirmed",
  report_unit_kilogram: "Kilogram",
  report_unit_gram: "Gram",
  report_unit_piece: "Piece",
  report_unit_meter: "Metre",
  report_unit_liter: "Litre",
});
Object.assign(translations.ur, {
  report_bill_reference: "بل نمبر",
  report_rate_not_confirmed: "قیمت کی تصدیق نہیں ہوئی",
  report_unit_kilogram: "کلوگرام",
  report_unit_gram: "گرام",
  report_unit_piece: "عدد",
  report_unit_meter: "میٹر",
  report_unit_liter: "لیٹر",
});


Object.assign(translations.en, {
  dashboard_profitability: "Revenue, Costs & Net Profit",
  dashboard_profitability_note: "Matches the Profit and Loss statement. Net profit before tax includes other income, inventory adjustments and finance costs; stock purchases are not deducted again.",
  dashboard_other_costs: "Expenses & adjustments",
  dashboard_top_raw_materials: "Top Raw Materials by Purchase Value",
  dashboard_top_raw_materials_note: "Top 10 raw materials by approved purchase invoice amount across all branches. Before final invoice discounts and purchase returns; ranked by value, not quantity.",
  dashboard_sales_purchase_basis: "Sales are net of returned goods. Purchases are approved invoice line totals, before final invoice discounts and purchase returns, matching the purchase summary. Includes cash and credit; these are not cash flows.",
  dashboard_purchase_invoice_value: "Purchase invoice value",
  dashboard_sales_value: "Sales value",
  dashboard_previous_period: "Previous equal period",
  dashboard_this_week: "This week",
  dashboard_this_year: "This year",
  dashboard_updated: "Updated",
  dashboard_count: "Count",
  dashboard_current_snapshot_label: "Current snapshot",
  dashboard_analytics_scope: "Dates apply to analytics only. Inventory and outstanding balances show current snapshots.",
  dashboard_open_report: "Open report",
  dashboard_period_rolling_note: "Includes today. Overview and branch period totals cover the last 30 days. Analytics has its own date filter.",
  dashboard_period_calendar_note: "Week starts Monday. Overview and branch period totals cover this month to date. Analytics has its own date filter.",
});


Object.assign(translations.ur, {
  dashboard_profitability: "آمدنی، لاگت اور خالص منافع",
  dashboard_profitability_note: "منافع و نقصان کے گوشوارے کے مطابق۔ ٹیکس سے پہلے خالص منافع میں دیگر آمدنی، اسٹاک کی ایڈجسٹمنٹ اور مالی اخراجات شامل ہیں؛ اسٹاک کی خریداری دوبارہ منہا نہیں ہوتی۔",
  dashboard_other_costs: "اخراجات اور ایڈجسٹمنٹ",
  dashboard_top_raw_materials: "مالیت کے لحاظ سے سب سے زیادہ خریدا گیا خام مال",
  dashboard_top_raw_materials_note: "تمام برانچوں کی منظور شدہ خریداری کی رقم کے لحاظ سے پہلے ۱۰ خام مال۔ انوائس کی آخری رعایت اور خریداری کی واپسی منہا کرنے سے پہلے؛ ترتیب رقم کے مطابق ہے، مقدار کے مطابق نہیں۔",
  dashboard_sales_purchase_basis: "فروخت میں واپس شدہ مال منہا ہے۔ خریداری کی رقم منظور شدہ انوائس کی سطروں کا مجموعہ ہے، آخری رعایت اور خریداری کی واپسی منہا کرنے سے پہلے، خریداری کے خلاصے کے مطابق۔ نقد اور ادھار دونوں شامل ہیں؛ یہ نقد بہاؤ نہیں۔",
  dashboard_purchase_invoice_value: "خریداری کی انوائس کی مالیت",
  dashboard_sales_value: "فروخت کی مالیت",
  dashboard_previous_period: "پچھلی مساوی مدت",
  dashboard_this_week: "اس ہفتے",
  dashboard_this_year: "اس سال",
  dashboard_updated: "تازہ کاری",
  dashboard_count: "تعداد",
  dashboard_current_snapshot_label: "موجودہ صورت حال",
  dashboard_analytics_scope: "منتخب تاریخیں صرف تجزیات پر لاگو ہیں۔ اسٹاک اور واجب الادا بیلنس موجودہ صورت حال دکھاتے ہیں۔",
  dashboard_open_report: "رپورٹ کھولیں",
  dashboard_period_rolling_note: "آج شامل ہے۔ جائزے اور برانچ کی مدتی رقوم گزشتہ ۳۰ دنوں کی ہیں۔ تجزیے کے لیے تاریخ کا الگ فلٹر ہے۔",
  dashboard_period_calendar_note: "ہفتہ پیر سے شروع ہوتا ہے۔ جائزے اور برانچ کی مدتی رقوم اس ماہ کے آغاز سے آج تک کی ہیں۔ تجزیے کے لیے تاریخ کا الگ فلٹر ہے۔",
});

Object.assign(translations.en, {
  dashboard_financial_focus: "Financial overview", dashboard_margin: "Net margin before tax",
  dashboard_profit_short: "Profit", dashboard_costs_short: "Costs", dashboard_more_charts: "More insights",
  dashboard_analytics_scope_short: "Period activity · balances are current",
});
Object.assign(translations.ur, {
  dashboard_financial_focus: "مالی جائزہ", dashboard_margin: "ٹیکس سے پہلے خالص منافع کی شرح",
  dashboard_profit_short: "منافع", dashboard_costs_short: "لاگت", dashboard_more_charts: "مزید تجزیات",
  dashboard_analytics_scope_short: "منتخب مدت کی سرگرمی · بیلنس موجودہ ہیں",
});

Object.assign(translations.en, { dashboard_previous_short: "vs previous period" });
Object.assign(translations.ur, { dashboard_previous_short: "بمقابلہ پچھلی مدت" });

Object.assign(translations.en, {
  "bom_cost_breakdown_report_description": "SKU recipe costs including semi-finished components, finished-stage materials and labour.",
  "bom_cost_skus": "SKUs",
  "bom_cost_missing_sfg_mapping": "No SFG component is mapped to this SKU or size",
  "bom_cost_labour_sum": "BOM fallback: sum labour rows",
  "bom_cost_labour_avg": "BOM fallback: average labour rows",
  "bom_cost_labour_max": "BOM fallback: highest labour row",
  "bom_cost_labour_hint": "Department SKU rates are used first. This setting combines legacy BOM labour rows only when no department rate exists.",
  "bom_cost_quantity_pairs": "Quantity for each SKU (pairs)",
  "bom_cost_show_average": "Show article average",
  "bom_cost_invalid_quantity": "Enter a positive quantity up to 1,000,000,000 pairs.",
  "bom_cost_incomplete": "Incomplete",
  "bom_cost_sku_variant": "SKU / colour / size / grade / packing",
  "bom_cost_per_pair": "Cost per pair",
  "bom_cost_finished_materials": "Current-stage materials",
  "bom_cost_finished_labour": "Current-stage labour",
  "bom_cost_component_cost": "SFG components (including upper)",
  "bom_cost_quantity_basis": "Costs are for the requested quantity of each SKU.",
  "bom_cost_sku_basis": "Each row uses that SKU’s material overrides, matching SFG size and applicable labour rates. Costs are estimates from approved BOMs.",
  "bom_cost_average_basis": "Simple average per pair across the selected SKUs of each article. Every SKU has equal weight; this is not a production-weighted average.",
  "bom_cost_partial_note": "Some costs are missing or ambiguous. Component figures show known amounts; complete totals and averages are withheld.",
  "bom_cost_department_rate": "Department labour rate",
  "bom_cost_bom_labour_rate": "BOM labour rate",
  "bom_cost_missing_material_rate": "Material rate missing",
  "bom_cost_missing_labour_rate": "Labour rate missing",
  "bom_cost_mixed_labour_rates": "Different worker rates: labour cost needs a rate selection",
  "bom_cost_missing_uom": "Unit conversion missing",
  "bom_cost_missing_child_bom": "Approved SFG BOM missing; stock cost shown where available",
  "bom_cost_bom_cycle": "BOM cycle or depth limit: full explosion unavailable",
  "bom_cost_missing_sfg_rate": "SFG stock rate missing"
});
Object.assign(translations.ur, {
  "bom_cost_breakdown_report_description": "ہر ایس کے یو کے نیم تیار اجزاء، موجودہ مرحلے کے مواد اور مزدوری کی لاگت۔",
  "bom_cost_skus": "ایس کے یوز",
  "bom_cost_missing_sfg_mapping": "اس ایس کے یو یا سائز کے لیے نیم تیار جزو مقرر نہیں",
  "bom_cost_labour_sum": "متبادل بی او ایم: مزدوری کا مجموعہ",
  "bom_cost_labour_avg": "متبادل بی او ایم: مزدوری کی اوسط",
  "bom_cost_labour_max": "متبادل بی او ایم: سب سے زیادہ مزدوری",
  "bom_cost_labour_hint": "پہلے شعبے کے ایس کے یو ریٹ استعمال ہوتے ہیں۔ شعبے کا ریٹ نہ ہونے پر یہ ترتیب پرانے بی او ایم کی مزدوری قطاروں کو یکجا کرتی ہے۔",
  "bom_cost_quantity_pairs": "ہر ایس کے یو کی مقدار (جوڑے)",
  "bom_cost_show_average": "آرٹیکل کی اوسط دکھائیں",
  "bom_cost_invalid_quantity": "1,000,000,000 جوڑوں تک مثبت مقدار درج کریں۔",
  "bom_cost_incomplete": "نامکمل",
  "bom_cost_sku_variant": "ایس کے یو / رنگ / سائز / گریڈ / پیکنگ",
  "bom_cost_per_pair": "فی جوڑا لاگت",
  "bom_cost_finished_materials": "موجودہ مرحلے کا مواد",
  "bom_cost_finished_labour": "موجودہ مرحلے کی مزدوری",
  "bom_cost_component_cost": "نیم تیار اجزاء (اپر سمیت)",
  "bom_cost_quantity_basis": "لاگت ہر ایس کے یو کی مطلوبہ مقدار کے لیے ہے۔",
  "bom_cost_sku_basis": "ہر قطار میں اسی ایس کے یو کا مواد، متعلقہ نیم تیار سائز اور قابل اطلاق مزدوری ریٹ استعمال ہوتا ہے۔ لاگت منظور شدہ بی او ایم کا تخمینہ ہے۔",
  "bom_cost_average_basis": "ہر آرٹیکل کے منتخب ایس کے یوز کی فی جوڑا سادہ اوسط۔ ہر ایس کے یو کو برابر وزن دیا گیا ہے؛ یہ پیداوار کی مقدار کے حساب سے اوسط نہیں ہے۔",
  "bom_cost_partial_note": "کچھ ریٹ موجود نہیں یا مختلف ہیں۔ اجزاء میں معلوم رقم دکھائی گئی ہے؛ مکمل ٹوٹل اور اوسط نہیں دکھائے گئے۔",
  "bom_cost_department_rate": "شعبے کا مزدوری ریٹ",
  "bom_cost_bom_labour_rate": "بی او ایم کا مزدوری ریٹ",
  "bom_cost_missing_material_rate": "مواد کا ریٹ موجود نہیں",
  "bom_cost_missing_labour_rate": "مزدوری ریٹ موجود نہیں",
  "bom_cost_mixed_labour_rates": "کاریگروں کے ریٹ مختلف ہیں؛ مزدوری ریٹ کا انتخاب درکار ہے",
  "bom_cost_missing_uom": "اکائی کی تبدیلی موجود نہیں",
  "bom_cost_missing_child_bom": "منظور شدہ نیم تیار بی او ایم موجود نہیں؛ دستیاب اسٹاک لاگت دکھائی گئی ہے",
  "bom_cost_bom_cycle": "بی او ایم میں دہراؤ یا گہرائی کی حد؛ مکمل تفصیل دستیاب نہیں",
  "bom_cost_missing_sfg_rate": "نیم تیار اسٹاک ریٹ موجود نہیں"
});

Object.assign(translations.en, {
  "vendor_return_performance": "Vendor Return Performance",
  "vendor_return_performance_help": "Compare return times, overdue work and condition issues by vendor. On-time rates use completed returns with a recorded due date and currently overdue cases. Missing due dates and open work not yet due do not reduce the score. A dash means there is no timing data to assess.",
  "vendor_timing_unavailable": "No completed dated returns or overdue cases to assess.",
  "whatsapp_message_center": "WhatsApp Message Center",
  "whatsapp_message_center_description": "View sent messages, queued messages and delivery failures, and manage follow-up.",
  "wa_mark_all_handled": "Mark All as Handled",
  "wa_mark_all_handled_hint": "Clear all unresolved failed-message alerts in your accessible branches, across every page.",
  "wa_confirm_mark_all_handled": "Mark all unresolved failed messages in your accessible branches as handled? This clears their alerts and keeps the history. It does not send messages or cancel queued messages."
});

Object.assign(translations.ur, {
  "vendor_return_performance": "واپسی کے لحاظ سے وینڈر کی کارکردگی",
  "vendor_return_performance_help": "ہر وینڈر کی واپسی کا وقت، تاخیر اور حالت کے مسائل دیکھیں۔ بروقت واپسی کی شرح میں صرف مقررہ تاریخ والے مکمل واپس شدہ کیس اور اس وقت تاخیر والے کیس شامل ہیں۔ بغیر مقررہ تاریخ یا ابھی مقررہ مدت میں موجود کام سے اسکور کم نہیں ہوگا۔ ڈیش کا مطلب وقت کے جائزے کے لیے معلومات موجود نہیں۔",
  "vendor_timing_unavailable": "جائزے کے لیے مقررہ تاریخ والا مکمل واپس شدہ یا تاخیر والا کیس موجود نہیں۔",
  "whatsapp_message_center": "واٹس ایپ پیغامات مرکز",
  "whatsapp_message_center_description": "بھیجے گئے، قطار میں موجود اور ناکام پیغامات دیکھیں اور ضروری کارروائی کریں۔",
  "wa_mark_all_handled": "سب پر کارروائی مکمل نشان لگائیں",
  "wa_mark_all_handled_hint": "اپنی رسائی والی برانچوں کے تمام صفحات پر موجود ناکام پیغامات کے غیر حل شدہ الرٹس صاف کریں۔",
  "wa_confirm_mark_all_handled": "اپنی رسائی والی برانچوں کے تمام غیر حل شدہ ناکام پیغامات پر کارروائی مکمل نشان لگائیں؟ الرٹس صاف ہوں گے اور سابقہ ریکارڈ محفوظ رہے گا۔ پیغامات بھیجے نہیں جائیں گے اور قطار میں موجود پیغامات منسوخ نہیں ہوں گے۔"
});


Object.assign(translations.en, {
  "party_balance_alerts": "Balance reversal alerts",
  "party_balance_alerts_note": "Current posted balances across all branches. Review supplier advances, customer overpayments or posting errors. These are warnings, not blocked transactions.",
  "supplier_balance_receivable": "Suppliers with receivable balances",
  "customer_balance_payable": "Customers with payable balances"
});

Object.assign(translations.ur, {
  "party_balance_alerts": "بیلنس کی نوعیت بدلنے کے الرٹس",
  "party_balance_alerts_note": "تمام برانچوں کے موجودہ پوسٹ شدہ بیلنس۔ سپلائر کو پیشگی ادائیگی، کسٹمر کی زائد ادائیگی یا اندراج کی غلطی چیک کریں۔ یہ تنبیہ ہے؛ لین دین نہیں روکا جاتا۔",
  "supplier_balance_receivable": "وصول طلب بیلنس والے سپلائر",
  "customer_balance_payable": "قابل ادا بیلنس والے کسٹمر"
});

Object.assign(translations.en, {
  wip_source_stage: "Source stage",
  wip_available_now: "Available now",
  wip_available_now_help: "Current stock at the source branch and source stage, from posted WIP movements. Other stages and stock in transit are separate.",
});
Object.assign(translations.ur, {
  wip_source_stage: "بھیجنے کا مرحلہ",
  wip_available_now: "اب دستیاب مقدار",
  wip_available_now_help: "بھیجنے والی برانچ اور مرحلے کی موجودہ مقدار، پوسٹ شدہ زیر تکمیل مال کی نقل و حرکت کے مطابق۔ دوسرے مراحل اور راستے میں موجود مال الگ ہیں۔",
});
