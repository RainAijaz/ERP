/*
 * voucher-mobile-lines.js — stacked-card line entry for phones.
 *
 * Every voucher screen renders its own hand-written line table (10 different
 * row builders, three different field-attribute conventions), but they all
 * agree on two hooks: `[data-lines-table]` and `[data-lines-body]`. This layer
 * uses those to turn the wide table into labelled cards below `lg`, without
 * touching a single row builder.
 *
 * It is pure progressive enhancement:
 *   - labels come from the table's own <thead>, so new columns work for free;
 *   - a MutationObserver re-stamps after each render, because every view
 *     replaces its rows wholesale (`linesBody.innerHTML = …`);
 *   - desktop is untouched — all layout lives behind a max-width media query.
 *
 * The matching CSS lives in src/styles.css under "MOBILE / TOUCH IMPROVEMENTS".
 */
(function () {
  "use strict";

  var MOBILE_QUERY = "(max-width: 1023px)";
  var mq = window.matchMedia(MOBILE_QUERY);
  var I18N_ADD_ITEM = <%- JSON.stringify(t("add_item")).replace(/</g, "\\u003c") %>;
  var I18N_EDIT = <%- JSON.stringify(t("edit")).replace(/</g, "\\u003c") %>;
  var I18N_FIELDS = <%- JSON.stringify({ qty: t("qty"), rate: t("rate"), amount: t("amount") }).replace(/</g, "\\u003c") %>;

  // Field names that hold numbers, across all three attribute conventions in
  // use (data-f in sales, data-field in bank/cash/journal/inventory/stock-count,
  // data-row-field in purchase/production/stn/returnables).
  var NUMERIC_FIELD = /(qty|rate|amount|discount|receipt|payment|price|cost|weight|pairs|dozen|stock|balance)/i;

  var text = function (el) {
    return String((el && el.textContent) || "").replace(/\s+/g, " ").trim();
  };

  /* ---------------------------------------------------------------------
   * Header labels
   * ------------------------------------------------------------------ */

  // Expand a <thead> row into one label per grid column, honouring colspan.
  var labelsFromRow = function (row) {
    var out = [];
    Array.prototype.forEach.call(row.cells, function (th) {
      var span = Math.max(1, Number(th.getAttribute("colspan") || 1));
      var label = text(th);
      for (var i = 0; i < span; i += 1) out.push(label);
    });
    return out;
  };

  // Several views stack a grouped header above the real one, so pick the row
  // that resolves to the most columns rather than blindly taking the last.
  var headerLabels = function (table) {
    var rows = table.tHead ? Array.prototype.slice.call(table.tHead.rows) : [];
    var best = [];
    rows.forEach(function (row) {
      var labels = labelsFromRow(row);
      if (labels.length >= best.length) best = labels;
    });
    return best;
  };

  /* ---------------------------------------------------------------------
   * Per-cell classification
   * ------------------------------------------------------------------ */

  var isActionCell = function (td) {
    if (td.hasAttribute("data-dcv-availability-cell")) return false;
    if (td.querySelector("input, select, textarea")) return false;
    return Boolean(td.querySelector("button, a[href]"));
  };

  // A wide control (article / account picker) gets its own full-width row.
  var isWideCell = function (td) {
    return Boolean(
      td.querySelector(
        'select, [data-searchable-select], [data-searchable-wrapper], textarea, input[type="text"][data-searchable-select]',
      ),
    );
  };

  var isSerialCell = function (td, label) {
    if (td.hasAttribute("data-row-no")) return true;
    if (td.querySelector("input, select, textarea, button, a[href]")) return false;
    // Bare numeric cell whose header reads like a row counter.
    return /^(sr|s\.?no|#|serial|row)\b/i.test(label || "");
  };

  var markNumericInputs = function (scope) {
    var controls = scope.querySelectorAll("input");
    Array.prototype.forEach.call(controls, function (input) {
      if (input.getAttribute("inputmode")) return;
      var type = String(input.type || "text").toLowerCase();
      if (type === "checkbox" || type === "radio" || type === "hidden") return;

      var field =
        input.getAttribute("data-f") ||
        input.getAttribute("data-field") ||
        input.getAttribute("data-row-field") ||
        input.getAttribute("name") ||
        "";

      // type=number already implies a numeric keypad on most phones, but being
      // explicit gives a decimal point on iOS too. Sales line inputs have no
      // type at all (their values are pre-formatted strings that type=number
      // would reject), so inputmode is the only safe fix there.
      var numeric =
        type === "number" ||
        NUMERIC_FIELD.test(field) ||
        /\btext-right\b/.test(String(input.className || ""));

      if (numeric) input.setAttribute("inputmode", "decimal");
    });
  };

  /* ---------------------------------------------------------------------
   * Stamping
   * ------------------------------------------------------------------ */

  var stampTable = function (table) {
    var labels = headerLabels(table);
    var bodies = table.tBodies ? Array.prototype.slice.call(table.tBodies) : [];

    bodies.forEach(function (tbody) {
      Array.prototype.forEach.call(tbody.rows, function (tr) {
        var col = 0;
        Array.prototype.forEach.call(tr.cells, function (td) {
          var label = labels[col] || "";
          col += Math.max(1, Number(td.getAttribute("colspan") || 1));

          if (isSerialCell(td, label)) {
            td.setAttribute("data-mobile-role", "serial");
            return;
          }
          if (isActionCell(td)) {
            td.setAttribute("data-mobile-role", "action");
            return;
          }
          // A cell with neither a control nor text is a spacer — showing its
          // header as a bare label (e.g. a stray "Department") just confuses.
          if (!td.querySelector("input, select, textarea, button, a[href]") && !text(td)) {
            td.setAttribute("data-mobile-role", "empty");
            return;
          }
          td.removeAttribute("data-mobile-role");
          td.setAttribute("data-mobile-label", label);
          if (isWideCell(td)) td.setAttribute("data-mobile-span", "full");
        });
      });
      markNumericInputs(tbody);
    });

    // Totals row: label each populated cell, drop the empty spacer cells, and
    // hide the add-row button (it moves to the sticky bar).
    var foot = table.tFoot;
    if (foot) {
      Array.prototype.forEach.call(foot.rows, function (tr) {
        var pending = "";
        var col = 0;
        Array.prototype.forEach.call(tr.cells, function (td) {
          var headerLabel = labels[col] || "";
          col += Math.max(1, Number(td.getAttribute("colspan") || 1));

          // The in-table add button is replaced by the sticky bar on mobile.
          if (td.querySelector("[data-add-row]") && !td.querySelector("input, select")) {
            td.setAttribute("data-mobile-role", "empty");
            return;
          }
          var control = td.querySelector("input, select");
          if (!control) {
            // A bare text cell is the label for the control cell that follows;
            // either way it is not shown as its own line in the totals card.
            var own = text(td);
            if (own) pending = own;
            td.setAttribute("data-mobile-role", "empty");
            return;
          }
          // Prefer an explicit aria-label, then a preceding text cell, and
          // finally the column header this total sits under — without the
          // fallback, views whose totals carry no aria-label (stock count,
          // inventory) render a stack of bare numbers.
          var label =
            control.getAttribute("aria-label") || pending || headerLabel;
          pending = "";
          td.removeAttribute("data-mobile-role");
          td.setAttribute("data-mobile-label", label || "");
          if (td.querySelectorAll("input, select").length > 1) {
            td.setAttribute("data-mobile-span", "full");
            td.setAttribute("data-mobile-label", "");
          }
        });
      });
    }
  };

  /* ---------------------------------------------------------------------
   * Sticky "Add item" bar
   * ------------------------------------------------------------------ */

  // The card that wraps the lines table — the bar has to land immediately after
  // it. Appending to the form instead parks the button below the Confirm button,
  // a screen or more away from the rows it appends to, which is the last place
  // anyone looks for it.
  var linesCard = function (table) {
    var stop = table.closest("form") || table.parentElement;
    var node = table;
    var hops = 0;
    while (node.parentElement && node.parentElement !== stop && hops < 4) {
      node = node.parentElement;
      hops += 1;
    }
    return node;
  };

  var buildAddBar = function (table) {
    var addBtn = table.querySelector("[data-add-row]");
    if (!addBtn) return null;

    var anchor = linesCard(table);
    if (!anchor || !anchor.parentElement) return null;
    var existing = anchor.nextElementSibling;
    if (existing && existing.hasAttribute("data-mobile-add-bar")) return null;

    var bar = document.createElement("div");
    bar.setAttribute("data-mobile-add-bar", "");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("data-mobile-add-btn", "");
    btn.textContent = "+ " + I18N_ADD_ITEM;
    btn.addEventListener("click", function () {
      // Delegate to the view's own handler so per-view seeding/validation runs.
      addBtn.click();
      window.requestAnimationFrame(function () {
        var body = table.querySelector("[data-lines-body]") || table.tBodies[0];
        var last = body && body.rows[body.rows.length - 1];
        if (!last) return;
        // A line card is often taller than the viewport, so centring it hides
        // the article picker at the top — the one field you always fill first.
        var tall = last.getBoundingClientRect().height > window.innerHeight * 0.7;
        last.scrollIntoView({ block: tall ? "start" : "center", behavior: "smooth" });
      });
    });
    bar.appendChild(btn);
    var form = table.closest("form");
    var submit = form && form.querySelector('button[type="submit"]');
    if (table.hasAttribute("data-mobile-entry") && submit) {
      bar.setAttribute("data-mobile-entry-actions", "");
      var totals = document.createElement("div");
      totals.setAttribute("data-mobile-entry-totals", "");
      bar.prepend(totals);
      var syncTotals = function () {
        totals.textContent = Array.prototype.map.call(form.querySelectorAll("[data-footer-total-pill], [data-footer-amount]"), function (input) {
          return text(input.previousElementSibling) + ": " + input.value;
        }).join(" · ");
      };
      form.addEventListener("voucher:totals", syncTotals);
      syncTotals();
      var confirm = document.createElement("button");
      confirm.type = "button";
      confirm.className = submit.className;
      confirm.textContent = text(submit);
      confirm.addEventListener("click", function () { submit.click(); });
      bar.appendChild(confirm);
      var syncConfirm = function () { confirm.disabled = submit.disabled; };
      syncConfirm();
      new MutationObserver(syncConfirm).observe(submit, {
        attributes: true, attributeFilter: ["disabled"],
      });
      // Hide the floating actions while the keyboard or a picker is in use.
      // The original submit control stays in the form for native validation.
      var syncKeyboard = function () {
        var focused = document.activeElement;
        var editing = focused && form.contains(focused) &&
          focused.matches('input:not([readonly]), textarea, [data-enhanced-select-trigger]');
        var keyboard = window.visualViewport &&
          window.innerHeight - window.visualViewport.height > 150;
        bar.toggleAttribute("data-mobile-keyboard", Boolean(editing || keyboard));
      };
      form.addEventListener("focusin", syncKeyboard);
      form.addEventListener("focusout", function () { window.requestAnimationFrame(syncKeyboard); });
      if (window.visualViewport) window.visualViewport.addEventListener("resize", syncKeyboard);
      form.setAttribute("data-mobile-entry-form", "");
    }
    anchor.insertAdjacentElement("afterend", bar);

    // Mirror the view's own gating (consumption disables adding until a
    // department is picked, read-only vouchers disable it outright). Grey it
    // out rather than removing it — desktop shows a dimmed `+`, and a button
    // that disappears reads as "this screen has no add", not "not yet".
    var syncDisabled = function () {
      btn.disabled = addBtn.disabled;
    };
    syncDisabled();
    new MutationObserver(syncDisabled).observe(addBtn, {
      attributes: true,
      attributeFilter: ["disabled"],
    });
    return bar;
  };

  // Opt in complex vouchers to one open item at a time. Keep the real table
  // controls in place so row builders, submission and Enter navigation agree.
  var enhanceEntry = function (table) {
    if (!table.hasAttribute("data-mobile-entry")) return;
    var body = table.querySelector("[data-lines-body]");
    if (!body) return;
    var active = 0;
    var previousCount = 0;
    var refresh = function () {
      var rows = Array.prototype.slice.call(body.rows);
      if (rows.length > previousCount) active = rows.length - 1;
      active = Math.max(0, Math.min(active, rows.length - 1));
      previousCount = rows.length;
      rows.forEach(function (row, index) {
        var cell = row.cells[0];
        if (!cell) return;
        var toggle = cell.querySelector("[data-mobile-item-toggle]");
        if (!toggle) {
          toggle = document.createElement("button");
          toggle.type = "button";
          toggle.className = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700";
          toggle.setAttribute("data-mobile-item-toggle", "");
          cell.prepend(toggle);
        }
        var entity = row.querySelector('select[data-row-field="sku_id"], select[data-row-field="sfg_id"], select');
        var selected = entity && entity.options[entity.selectedIndex];
        var parts = ["#" + (index + 1), selected ? text(selected) : I18N_EDIT];
        ["qty", "rate", "amount"].forEach(function (field) {
          var input = row.querySelector('[data-row-field="' + field + '"]');
          if (input) parts.push((input.closest("td").getAttribute("data-mobile-label") || I18N_FIELDS[field]) + ": " + input.value);
        });
        toggle.textContent = parts.join(" · ");
        toggle.setAttribute("aria-label", I18N_EDIT + " " + parts.join(" · "));
        toggle.setAttribute("aria-expanded", String(index === active));
        row.toggleAttribute("data-mobile-item-collapsed", index !== active);
      });
    };
    table.addEventListener("click", function (event) {
      var toggle = event.target.closest("[data-mobile-item-toggle]");
      if (!toggle) return;
      active = toggle.closest("tr").sectionRowIndex;
      refresh();
    });
    // Invalid fields must be visible before the browser attempts to focus them.
    var form = table.closest("form");
    var headerFields = form ? [form.querySelector('[name="remarks"]'), form.querySelector('[data-voucher-no-input]')] : [];
    headerFields.forEach(function (input) {
      var remarksRow = input && input.closest("[data-voucher-grid]");
      if (!remarksRow) return;
      var isVoucherHeader = input.hasAttribute("data-voucher-no-input");
      var details = document.createElement("details");
      details.setAttribute("data-mobile-remarks", "");
      if (isVoucherHeader) details.setAttribute("data-mobile-voucher-header", "");
      var summary = document.createElement("summary");
      summary.className = "text-sm font-semibold text-slate-700";
      var label = text(remarksRow.querySelector("label"));
      summary.textContent = label + (isVoucherHeader ? ": " + input.value : "");
      if (isVoucherHeader) {
        input.setAttribute("aria-label", label);
        input.addEventListener("input", function () { summary.textContent = label + ": " + input.value; });
      }
      remarksRow.before(details);
      details.appendChild(summary);
      details.appendChild(remarksRow);
      var syncRemarks = function () { details.open = !mq.matches || (!isVoucherHeader && Boolean(input.value)); };
      syncRemarks();
      if (mq.addEventListener) mq.addEventListener("change", syncRemarks);
      var remarksWasOpen = false;
      window.addEventListener("beforeprint", function () { remarksWasOpen = details.open; details.open = true; });
      window.addEventListener("afterprint", function () { details.open = remarksWasOpen; });
    });
    if (form) ["input", "change"].forEach(function (name) {
      form.addEventListener(name, function (event) {
        var container = event.target.closest("td") || event.target.parentElement;
        if (!container) return;
        var feedback = container.querySelector("[data-voucher-field-error]");
        if (feedback) feedback.remove();
        Array.prototype.forEach.call(container.querySelectorAll('[aria-invalid="true"]'), function (field) {
          field.removeAttribute("aria-invalid");
        });
      });
    });
    if (form) form.addEventListener("invalid", function (event) {
      var row = event.target.closest("tr");
      if (row && row.parentElement === body) { active = row.sectionRowIndex; refresh(); }
    }, true);
    if (form) form.addEventListener("voucher:reveal-field", function (event) {
      var row = event.target.closest("tr");
      if (row && row.parentElement === body) { active = row.sectionRowIndex; refresh(); }
      var details = event.target.closest("details");
      if (details) details.open = true;
    });
    table.addEventListener("focusin", function (event) {
      if (!mq.matches || event.target.closest("[data-mobile-item-toggle]")) return;
      var row = event.target.closest("tr");
      if (row && row.parentElement === body && row.hasAttribute("data-mobile-item-collapsed")) {
        active = row.sectionRowIndex;
        refresh();
      }
    });
    table.addEventListener("input", function () { window.requestAnimationFrame(refresh); });
    table.addEventListener("change", function () { window.requestAnimationFrame(refresh); });
    if (form) form.addEventListener("voucher:totals", function () { window.requestAnimationFrame(refresh); });
    new MutationObserver(refresh).observe(body, { childList: true });
    refresh();
  };

  /* ---------------------------------------------------------------------
   * Wiring
   * ------------------------------------------------------------------ */

  var enhance = function (table) {
    if (table.hasAttribute("data-mobile-observed")) return;
    table.setAttribute("data-mobile-observed", "");

    // The wrapper's overflow-x-auto must not clip the cards.
    var wrap = table.parentElement;
    if (wrap && /overflow-x-auto/.test(String(wrap.className || ""))) {
      wrap.setAttribute("data-mobile-lines-wrap", "");
    }

    var body = table.querySelector("[data-lines-body]") || table.tBodies[0];
    if (body) {
      // Row builders replace the whole tbody, so re-stamp after every render.
      var observer = new MutationObserver(function () {
        if (mq.matches) stampTable(table);
      });
      observer.observe(body, { childList: true, subtree: false });
    }

    buildAddBar(table);
    enhanceEntry(table);
  };

  var apply = function () {
    var tables = document.querySelectorAll("[data-lines-table], [data-wip-lines-table]");
    if (!tables.length) return;
    Array.prototype.forEach.call(tables, function (table) {
      enhance(table);
      if (mq.matches) {
        stampTable(table);
        table.setAttribute("data-mobile-card", "");
      } else {
        table.removeAttribute("data-mobile-card");
      }
    });
    document.body.toggleAttribute("data-mobile-lines", mq.matches);
  };

  var start = function () {
    apply();
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", apply);
    else if (typeof mq.addListener === "function") mq.addListener(apply);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  window.erpVoucherMobileLines = { refresh: apply };
})();
