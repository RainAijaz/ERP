(() => {
  const i18nSearch = '<%= t("search") %>';
  const i18nRequiredFields = '<%= t("error_required_fields") %>';
  const i18nSelect = '<%= t("select") %>';
  const i18nSelected = '<%= t("selected")  %>';
  const i18nSearchResultsLimited = '<%= t("search_results_limited") %>';
  const i18nRemove = '<%= t("remove") %>';

  if (typeof window !== "undefined") {
    const existing = window.VoucherValidation || {};
    window.VoucherValidation = {
      ...existing,
      requiredMessage(fieldLabel) {
        const label = String(fieldLabel || "").trim();
        return label ? `${i18nRequiredFields}: ${label}` : i18nRequiredFields;
      },
    };
  }

  const isWithinModal = (select) => !!select.closest("[data-modal-form]");
  const isSearchableOptIn = (select) =>
    String(select?.dataset?.searchableSelect || "").toLowerCase() === "true";
  const isSearchableOptOut = (select) =>
    String(select?.dataset?.searchableSelect || "").toLowerCase() === "false" ||
    String(select?.dataset?.searchableSkip || "").toLowerCase() === "true";
  const isMasterDataPage =
    typeof window !== "undefined" &&
    /^\/master-data(\/|$)/.test(String(window.location?.pathname || ""));
  const isMultiSelectWrapper = (select) =>
    !!select.closest("[data-multi-select]");
  const unifiedVariantClass =
    "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 transition focus:border-black focus:outline-none focus:ring-2 focus:ring-black/20";
  const navbarVariantClass =
    "h-auto w-24 max-w-36 overflow-hidden text-ellipsis whitespace-nowrap rounded-none border-0 bg-transparent px-1 pr-6 py-0 text-sm font-semibold text-slate-700 transition focus:border-transparent focus:outline-none focus:ring-0 shadow-none sm:w-36";
  const escapeAttributeValue = (value) => {
    const text = String(value || "");
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(text);
    }
    return text.replace(/["\\]/g, "\\$&");
  };

  const makePlaceholder = (select) => {
    const label = select.closest("label")?.querySelector("span");
    const labelText = label ? label.textContent.trim() : "";
    return labelText ? `${i18nSearch} ${labelText}` : i18nSearch;
  };
  const searchableRegistry = new Set();
  // Re-render hooks per initialised select. The edit modal writes option.selected
  // directly (see basic-info-utils.ejs), which fires no change event, so without
  // this the chips of a multi-select stay empty and the control looks unset.
  const searchableValueSyncers = new WeakMap();
  const forEachSearchableEntry = (callback) => {
    searchableRegistry.forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const wrapper = entry.wrapper;
      if (wrapper instanceof HTMLElement && !wrapper.isConnected) {
        searchableRegistry.delete(entry);
        return;
      }
      callback(entry);
    });
  };
  const closeSearchableMenus = ({ exceptWrapper = null } = {}) => {
    forEachSearchableEntry((entry) => {
      if (exceptWrapper && entry.wrapper === exceptWrapper) return;
      if (typeof entry.close === "function") entry.close();
    });
  };
  const repositionOpenSearchableMenus = () => {
    forEachSearchableEntry((entry) => {
      if (typeof entry.isOpen === "function" && !entry.isOpen()) return;
      if (typeof entry.reposition === "function") entry.reposition();
    });
  };

  const syncSearchableInputLockedState = ({ select, input }) => {
    if (!(input instanceof HTMLInputElement) || !select) return;

    if (select.disabled) {
      input.readOnly = true;
      input.classList.add(
        "bg-slate-50",
        "text-slate-600",
        "cursor-not-allowed",
      );
      input.classList.remove("cursor-text");
      input.style.backgroundColor = "rgb(248 250 252)";
      input.style.color = "rgb(71 85 105)";
      input.style.caretColor = "transparent";
      return;
    }

    input.readOnly = false;
    input.classList.remove(
      "bg-slate-50",
      "text-slate-600",
      "cursor-not-allowed",
    );
    if (!input.classList.contains("cursor-pointer")) {
      input.classList.add("cursor-text");
    }
    input.style.backgroundColor = "";
    input.style.color = "";
    input.style.caretColor = "";
  };

  const syncExistingSearchableSelectState = (select) => {
    if (!select || select.dataset.searchableReady !== "true") return;
    const wrapper =
      select.closest("[data-searchable-wrapper]") ||
      (select.parentElement?.matches("[data-searchable-wrapper]")
        ? select.parentElement
        : null);
    if (!(wrapper instanceof HTMLElement)) return;

    const input = wrapper.querySelector('input[type="text"]');
    if (!(input instanceof HTMLInputElement)) return;

    syncSearchableInputLockedState({ select, input });
    const syncValue = searchableValueSyncers.get(select);
    if (typeof syncValue === "function") syncValue();
  };

  const createSearchableSelect = (select) => {
    if (!select) return;
    if (isSearchableOptOut(select) || isMultiSelectWrapper(select)) return;
    if (
      select.classList.contains("hidden") ||
      select.hidden ||
      select.getAttribute("aria-hidden") === "true"
    )
      return;
    const shouldEnhance =
      isWithinModal(select) || isSearchableOptIn(select) || isMasterDataPage;
    if (!shouldEnhance) return;
    if (select.dataset.searchableReady === "true") return;

    const isMulti = select.multiple;
    const multiSearchMode = String(select.dataset.searchableMultiSearch || "")
      .trim()
      .toLowerCase();
    const useInlineMultiSearch =
      isMulti && (multiSearchMode === "inline" || multiSearchMode === "field");
    const isVoucherContext = Boolean(
      select.closest(
        "[data-voucher-form], [data-purchase-voucher-form], [data-sales-voucher-form]",
      ),
    );

    const getFocusableFields = () => {
      const scope =
        select.closest("form") ||
        select.closest("[data-modal-form]") ||
        document.body;
      return Array.from(
        scope.querySelectorAll(
          "input, select, textarea, button, [tabindex]:not([tabindex='-1'])",
        ),
      ).filter((el) => {
        if (!(el instanceof HTMLElement)) return false;
        if (el === select) return false;
        if (el.hasAttribute("disabled")) return false;
        if (el.getAttribute("aria-hidden") === "true") return false;
        if (el instanceof HTMLInputElement && el.type === "hidden")
          return false;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden")
          return false;
        if (el.offsetParent === null && style.position !== "fixed")
          return false;
        return true;
      });
    };

    const resolveTarget = (el) => {
      if (!el) return null;
      if (
        el instanceof HTMLSelectElement &&
        el.dataset.searchableReady === "true"
      ) {
        const wrapper =
          el.closest("[data-searchable-wrapper]") ||
          (el.parentElement?.matches("[data-searchable-wrapper]")
            ? el.parentElement
            : null);
        const searchableInput = wrapper?.querySelector(
          'input[type="text"]:not([readonly])',
        );
        return searchableInput || el;
      }
      return el;
    };

    const advanceFocusToNextField = () => {
      if (!isVoucherContext) return;
      const fields = getFocusableFields();
      const current = input;
      const idx = fields.indexOf(current);
      if (idx < 0) return;
      for (let i = idx + 1; i < fields.length; i += 1) {
        const nextField = fields[i];
        if (nextField === select) continue;
        const target = resolveTarget(nextField);
        if (!target || !(target instanceof HTMLElement)) continue;
        if (target === current) continue;
        target.focus();
        if (target instanceof HTMLInputElement) {
          const wrapper = target.closest("[data-searchable-wrapper]");
          if (wrapper) {
            target.dataset.searchableSuppressOpenOnce = "0";
            target.dataset.searchableProgrammaticOpen = "1";
            target.click();
          }
        }
        break;
      }
    };
    const isFocusableControl = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      if (
        !(
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        )
      ) {
        return false;
      }
      if (el.hasAttribute("disabled")) return false;
      if (el instanceof HTMLInputElement && el.type === "hidden") return false;
      if (el instanceof HTMLInputElement && el.readOnly) return false;
      if (el instanceof HTMLTextAreaElement && el.readOnly) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden")
        return false;
      return el.offsetParent !== null || style.position === "fixed";
    };
    const focusControl = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      if (!el.isConnected) return false;
      if (el instanceof HTMLSelectElement) {
        const selectWrapper =
          el.closest("[data-searchable-wrapper]") ||
          (el.parentElement?.matches("[data-searchable-wrapper]")
            ? el.parentElement
            : null);
        const searchableInput = selectWrapper?.querySelector(
          'input[type="text"]:not([readonly])',
        );
        if (
          searchableInput instanceof HTMLInputElement &&
          searchableInput.isConnected
        ) {
          searchableInput.focus();
          searchableInput.dataset.searchableProgrammaticOpen = "1";
          searchableInput.click();
          return true;
        }
      }
      if (!isFocusableControl(el)) return false;
      el.focus();
      if (el instanceof HTMLInputElement && typeof el.select === "function") {
        el.select();
      }
      return true;
    };
    const resolveRowFieldAttrName = () => {
      const candidates = [
        "data-col",
        "data-sku-rule-col",
        "data-labour-rule-col",
        "data-row-field",
      ];
      for (let index = 0; index < candidates.length; index += 1) {
        const attrName = candidates[index];
        if (select.hasAttribute(attrName)) return attrName;
      }
      return "data-col";
    };
    const rowFieldAttrName = resolveRowFieldAttrName();
    const advanceFocusWithinRow = () => {
      const fieldKey = String(
        select.getAttribute(rowFieldAttrName) || "",
      ).trim();
      if (!fieldKey) return false;
      const row = select.closest("tr");
      if (!(row instanceof HTMLElement)) return false;
      const rowFields = Array.from(
        row.querySelectorAll(`[${rowFieldAttrName}]`),
      );
      if (!rowFields.length) return false;
      const currentIndex = rowFields.findIndex((field) => {
        if (!(field instanceof HTMLElement)) return false;
        const key = String(field.getAttribute(rowFieldAttrName) || "").trim();
        return key === fieldKey;
      });
      if (currentIndex < 0) return false;
      for (let idx = currentIndex + 1; idx < rowFields.length; idx += 1) {
        const candidate = rowFields[idx];
        if (!(candidate instanceof HTMLElement)) continue;
        if (focusControl(candidate)) return true;
      }
      return false;
    };
    const getNextRowFieldMeta = () => {
      const fieldKey = String(
        select.getAttribute(rowFieldAttrName) || "",
      ).trim();
      if (!fieldKey) return null;
      const row = select.closest("tr[data-row-index]");
      if (!(row instanceof HTMLElement)) return null;
      const rowIndexRaw = row.getAttribute("data-row-index");
      if (rowIndexRaw === null) return null;
      const rowIndex = String(rowIndexRaw).trim();
      if (rowIndex.length === 0) return null;
      const linesBody = row.closest("[data-lines-body]");
      if (!(linesBody instanceof HTMLElement)) return null;
      const linesType = String(
        linesBody.getAttribute("data-lines-body") || "",
      ).trim();

      const rowFields = Array.from(
        row.querySelectorAll(`[${rowFieldAttrName}]`),
      );
      if (!rowFields.length) return null;
      const currentIndex = rowFields.findIndex((field) => field === select);
      if (currentIndex < 0) return null;
      for (let idx = currentIndex + 1; idx < rowFields.length; idx += 1) {
        const candidate = rowFields[idx];
        if (!(candidate instanceof HTMLElement)) continue;
        const nextKey = String(
          candidate.getAttribute(rowFieldAttrName) || "",
        ).trim();
        if (!nextKey) continue;
        if (
          candidate instanceof HTMLSelectElement ||
          isFocusableControl(candidate)
        ) {
          return {
            linesType,
            linesBody,
            rowIndex,
            nextKey,
          };
        }
      }
      return null;
    };
    const focusNextRowFieldByMeta = (meta) => {
      if (!meta || typeof meta !== "object") return false;
      const linesType = String(meta.linesType || "").trim();
      const linesBodyFromMeta =
        meta.linesBody instanceof HTMLElement && meta.linesBody.isConnected
          ? meta.linesBody
          : null;
      const rowIndex = String(meta.rowIndex ?? "").trim();
      const nextKey = String(meta.nextKey || "").trim();
      if (rowIndex.length === 0 || !nextKey) return false;
      const linesBody =
        linesBodyFromMeta ||
        (linesType
          ? document.querySelector(
              `[data-lines-body="${escapeAttributeValue(linesType)}"]`,
            )
          : null);
      if (!(linesBody instanceof HTMLElement)) return false;
      const row = linesBody.querySelector(
        `tr[data-row-index="${escapeAttributeValue(rowIndex)}"]`,
      );
      if (!(row instanceof HTMLElement)) return false;
      const nextField = row.querySelector(
        `[${rowFieldAttrName}="${escapeAttributeValue(nextKey)}"]`,
      );
      return focusControl(nextField);
    };
    let placeholderText = makePlaceholder(select);
    const emptyOption = Array.from(select.options).find((opt) => !opt.value);
    if (emptyOption && emptyOption.textContent.trim()) {
      placeholderText = emptyOption.textContent.trim();
    }

    const variant = String(select.dataset.searchableVariant || "")
      .trim()
      .toLowerCase();
    const isNavbar = variant === "navbar";
    const phoneLayout = isNavbar
      ? window.matchMedia(document.querySelector("[data-erp-phone-layout]")?.media || "(max-width: 767px)")
      : null;
    const touchPointer = isNavbar ? window.matchMedia("(pointer: coarse)") : null;
    const usesTouchNavbar = () => phoneLayout?.matches && touchPointer.matches;
    const baseClassName = select.className
      .replace("appearance-none", "")
      .trim();
    const isUnifiedVariant =
      variant === "unified" ||
      (baseClassName.includes("rounded-xl") &&
        baseClassName.includes("border-slate-200"));
    const unifiedFallbackClass =
      "h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700 transition focus:border-black focus:outline-none focus:ring-2 focus:ring-black/20";
    const buildUnifiedMultiShellClass = () => {
      // Drop the caller's fixed height and horizontal padding. This shell
      // wraps chips onto extra rows, so a hard h-* pins it to one line and
      // every extra row renders outside the border; the inline min-height
      // set further down keeps it flush with sibling single-line inputs
      // instead. Chips carry their own inset too, so a full px-3 gutter
      // pushes their labels out of line with the plain inputs stacked
      // above them in the same column.
      const droppedPrefixes = ["h-", "px-", "pl-", "pr-"];
      const base = (baseClassName || unifiedFallbackClass)
        .split(" ")
        .filter(
          (cls) =>
            cls && !droppedPrefixes.some((prefix) => cls.startsWith(prefix)),
        )
        .join(" ");
      let className = `${base} flex w-full flex-wrap items-center gap-1`;
      if (!/\b(px-|pl-|pr-)\b/.test(base)) {
        className += " px-2";
      }
      if (!/\bpy-[^\s]+\b/.test(base)) {
        className += " py-1";
      }
      if (!/\btext-(xs|sm|base|lg|xl|\[[^\]]+\])\b/.test(base)) {
        className += " text-sm";
      }
      if (base.includes("focus:ring-2")) {
        className += " focus-within:ring-2";
      }
      if (base.includes("focus:ring-accent/30")) {
        className += " focus-within:ring-accent/30";
      }
      if (base.includes("focus:ring-black/20")) {
        className += " focus-within:ring-black/20";
      }
      if (base.includes("focus:ring-slate-100")) {
        className += " focus-within:ring-slate-100";
      }
      if (base.includes("focus:outline-none")) {
        className += " focus-within:outline-none";
      }
      if (base.includes("focus:border-black")) {
        className += " focus-within:border-black";
      }
      if (base.includes("focus:border-slate-400")) {
        className += " focus-within:border-slate-400";
      }
      if (base.includes("focus:bg-white")) {
        className += " focus-within:bg-white";
      }
      return className;
    };
    const hasExplicitWidthClass =
      /\b(w-(?!full\b)[^\s]+|min-w-[^\s]+|max-w-[^\s]+)\b/.test(
        baseClassName,
      ) || /\bbasis-[^\s]+\b/.test(baseClassName);
    const hasFlexGrowClass = /\bflex-1\b/.test(baseClassName);
    const isTransparentInlineControl = /\bbg-transparent\b/.test(baseClassName);
    const shouldUseCompactShell =
      variant === "compact" ||
      select.matches("[data-page-size], [data-status-filter]") ||
      Boolean(select.closest("[data-table-controls]"));

    const wrapper = document.createElement("div");
    if (variant === "navbar") {
      wrapper.className = "relative group";
    } else if (variant === "unified") {
      wrapper.className = "relative w-full group";
    } else if (hasFlexGrowClass) {
      wrapper.className = "relative flex-1 group";
    } else if (shouldUseCompactShell || hasExplicitWidthClass) {
      wrapper.className = "relative group";
    } else {
      wrapper.className = "relative w-full group";
    }
    wrapper.setAttribute("data-searchable-wrapper", "true");

    const input = document.createElement("input");
    input.type = "text";
    let multiChipShell = null;
    let multiChipsWrap = null;
    if (isMulti) {
      input.className =
        "min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-0 text-sm text-slate-700 focus:outline-none focus:ring-0";
    } else if (variant === "navbar") {
      input.className = navbarVariantClass;
    } else if (variant === "unified") {
      input.className = `${baseClassName || unifiedFallbackClass} pr-10`;
      if (!input.className.includes("border") && !isTransparentInlineControl) {
        input.className +=
          " rounded-xl border border-slate-300 bg-white text-slate-700 transition focus:border-black focus:outline-none focus:ring-2 focus:ring-black/20";
        if (!/\b(w-|min-w-|max-w-|flex-1|basis-)\b/.test(input.className)) {
          input.className += " w-full";
        }
        if (!/\b(px-|pl-|pr-)\b/.test(input.className)) {
          input.className += " px-3";
        }
        if (!/\bpy-[^\s]+\b/.test(input.className)) {
          input.className += " py-2.5";
        }
        if (!/\btext-(xs|sm|base|lg|xl|\[[^\]]+\])\b/.test(input.className)) {
          input.className += " text-sm";
        }
      }
    } else if (shouldUseCompactShell) {
      input.className = `${baseClassName} pr-7`;
      if (!/\b(w-|min-w-|max-w-|flex-1|basis-)\b/.test(input.className)) {
        input.className += " w-24";
      }
      if (!/\b(px-|pl-|pr-)\b/.test(input.className)) {
        input.className += " px-0";
      }
      if (!/\bpy-[^\s]+\b/.test(input.className)) {
        input.className += " py-0.5";
      }
      if (!/\bfocus:ring-[^\s]+\b/.test(input.className)) {
        input.className += " focus:ring-0";
      }
    } else {
      input.className = `${baseClassName} pr-10`;
      if (!input.className.includes("border") && !isTransparentInlineControl) {
        input.className +=
          " rounded-lg border border-slate-200 bg-slate-50/50 text-slate-800 transition focus:border-black focus:bg-white focus:outline-none focus:ring-2 focus:ring-black/20";
        if (!/\b(w-|min-w-|max-w-|flex-1|basis-)\b/.test(input.className)) {
          input.className += " w-full";
        }
        if (!/\b(px-|pl-|pr-)\b/.test(input.className)) {
          input.className += " px-3";
        }
        if (!/\bpy-[^\s]+\b/.test(input.className)) {
          input.className += " py-2.5";
        }
        if (!/\btext-(xs|sm|base|lg|xl|\[[^\]]+\])\b/.test(input.className)) {
          input.className += " text-sm";
        }
      }
    }
    if (!isMulti) {
      input.setAttribute("data-searchable-control", "true");
    }
    input.placeholder = placeholderText;
    input.autocomplete = "off";
    if (isNavbar) {
      input.id = `${select.id}-control`;
      for (const label of Array.from(select.labels)) label.htmlFor = input.id;
      if (usesTouchNavbar()) input.inputMode = "none";
    }

    if (select.hasAttribute("required") && !isMulti) {
      input.required = true;
      // Keep browser validation on the visible control, not the hidden original <select>.
      select.removeAttribute("required");
    } else if (select.hasAttribute("required") && isMulti) {
      // Multi-select required validation is handled by selected options, not text input.
      select.removeAttribute("required");
    }
    syncSearchableInputLockedState({ select, input });

    const icon = document.createElement("div");
    icon.className =
      "pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition-transform duration-200 group-focus-within:rotate-180";
    icon.innerHTML =
      '<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" /></svg>';

    const menu = document.createElement("div");
    menu.className =
      "fixed z-50 hidden overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl ring-1 ring-black/5";
    const customMenuZIndex = Number.parseInt(
      select.dataset.searchableMenuZIndex || "",
      10,
    );
    menu.style.zIndex = Number.isFinite(customMenuZIndex)
      ? String(customMenuZIndex)
      : "2400";

    const getBoundaryRect = () => {
      const modalForm = select.closest("[data-modal-form]");
      const modalContent = modalForm
        ? modalForm.querySelector("#modal-content")
        : null;
      if (modalContent) {
        return modalContent.getBoundingClientRect();
      }
      return {
        top: 8,
        bottom: window.innerHeight - 8,
      };
    };

    let lastRenderedOptionLabels = [];

    const measureCanvas = document.createElement("canvas");
    const measureCtx = measureCanvas.getContext("2d");
    let cachedContextFont = null;

    const measureLabelWidth = (labels = []) => {
      const normalizedLabels = Array.isArray(labels)
        ? labels.map((label) => String(label || "").trim()).filter(Boolean)
        : [];
      if (!normalizedLabels.length) return 0;
      if (normalizedLabels.length > 80) return 0;
      if (!measureCtx) return 0;

      if (!cachedContextFont) {
        const styles = window.getComputedStyle(input);
        cachedContextFont = `${styles.fontWeight || "400"} ${styles.fontSize || "14px"} ${styles.fontFamily || "sans-serif"}`;
      }
      measureCtx.font = cachedContextFont;

      return normalizedLabels.reduce((maxWidth, label) => {
        const measured = Math.ceil(measureCtx.measureText(label).width);
        return Math.max(maxWidth, measured);
      }, 0);
    };

    const positionMenu = ({ optionLabels = null } = {}) => {
      const effectiveOptionLabels = Array.isArray(optionLabels)
        ? optionLabels
        : lastRenderedOptionLabels;
      const menuAnchor = isMulti && multiChipShell ? multiChipShell : input;
      const inputRect = menuAnchor.getBoundingClientRect();
      const boundaryRect = getBoundaryRect();
      const safeEdge = 8;
      const safeGap = 4;
      const minimumPreferredHeight = 160;
      const minimumFallbackHeight = 96;
      const visualViewport = window.visualViewport;
      const viewportWidth = window.innerWidth;
      const viewportHeight = visualViewport ? visualViewport.height : window.innerHeight;
      const viewportTop = isNavbar ? visualViewport?.offsetTop || 0 : 0;
      const viewportBottom = viewportTop + viewportHeight;
      const boundaryTop = isNavbar
        ? Math.max(boundaryRect.top, viewportTop + safeEdge)
        : boundaryRect.top;
      const boundaryBottom = isNavbar
        ? Math.min(boundaryRect.bottom, viewportBottom - safeEdge)
        : boundaryRect.bottom;
      const configuredMenuMaxHeight = Number.parseInt(
        select.dataset.searchableMaxHeight || "",
        10,
      );
      const hardMenuMaxHeight =
        Number.isFinite(configuredMenuMaxHeight) && configuredMenuMaxHeight > 0
          ? configuredMenuMaxHeight
          : 320;
      const preferredMaxHeight = Math.min(
        hardMenuMaxHeight,
        Math.max(
          minimumPreferredHeight,
          Math.floor(viewportHeight - safeEdge * 2),
        ),
      );

      const availableBelow = Math.floor(
        boundaryBottom - inputRect.bottom - safeGap,
      );
      const availableAbove = Math.floor(
        inputRect.top - boundaryTop - safeGap,
      );
      let openUpward =
        availableBelow < minimumPreferredHeight &&
        availableAbove > availableBelow;

      let availableSpace = openUpward ? availableAbove : availableBelow;
      if (availableSpace < minimumFallbackHeight) {
        const alternateSpace = openUpward ? availableBelow : availableAbove;
        if (alternateSpace > availableSpace) {
          openUpward = !openUpward;
          availableSpace = alternateSpace;
        }
      }

      const normalizedSpace = Math.max(0, availableSpace);
      const maxHeight =
        normalizedSpace >= minimumFallbackHeight
          ? Math.min(preferredMaxHeight, normalizedSpace)
          : Math.max(56, normalizedSpace);
      const targetWidth = Math.max(140, Math.floor(inputRect.width));
      const maxAllowedWidth = Math.max(140, viewportWidth - safeEdge * 2);
      const measuredLabelWidth = measureLabelWidth(effectiveOptionLabels);
      const horizontalChromeWidth = 84;
      const preferredWidth =
        measuredLabelWidth > 0
          ? Math.ceil(measuredLabelWidth + horizontalChromeWidth)
          : targetWidth;
      const menuWidth = Math.min(
        Math.max(targetWidth, preferredWidth),
        maxAllowedWidth,
      );
      let menuLeft = Math.floor(inputRect.left);
      if (menuLeft + menuWidth > viewportWidth - safeEdge) {
        menuLeft = Math.floor(viewportWidth - safeEdge - menuWidth);
      }
      if (menuLeft < safeEdge) menuLeft = safeEdge;

      menu.style.maxHeight = `${maxHeight}px`;
      menu.style.width = `${menuWidth}px`;
      menu.style.left = `${menuLeft}px`;
      if (openUpward) {
        // Anchor to the input's top edge to avoid visible gaps when menu content
        // is shorter than available upward space.
        const bottom = Math.floor((isNavbar ? window.innerHeight : viewportHeight) - inputRect.top + safeGap);
        menu.style.top = "auto";
        menu.style.bottom = `${Math.max(safeEdge, bottom)}px`;
      } else {
        let menuTop = Math.floor(inputRect.bottom + safeGap);
        const maxTop = Math.floor(viewportBottom - safeEdge - maxHeight);
        if (menuTop > maxTop) menuTop = maxTop;
        if (menuTop < viewportTop + safeEdge) menuTop = viewportTop + safeEdge;
        menu.style.top = `${menuTop}px`;
        menu.style.bottom = "auto";
      }
    };

    let activeIndex = -1;
    let keyboardNavigatedMenu = false;
    let multiSearchValue = "";
    const remote = { timer: null, controller: null, seq: 0, query: null, offset: 0, more: false, loading: false, error: "",cache:new Map() };
    const loadRemoteOptions = async ({ term = "", offset = 0, ids = null } = {}) => {
      if (!select.dataset.searchableUrl || select.disabled) return;
      const url = new URL(select.dataset.searchableUrl, window.location.href);
      url.searchParams.set("q", term);
      url.searchParams.set("offset", String(offset));
      if (ids?.length) url.searchParams.set("ids", ids.join(","));
      const key = url.toString();
      if (!ids && remote.query === key && !remote.error) return;
      remote.controller?.abort();
      const controller = new AbortController();
      remote.controller = controller;
      const seq = ++remote.seq;
      remote.query = key; remote.loading = true; remote.error = "";
      if (!menu.classList.contains("hidden")) renderMenu({ showAll: true });
      try {
        const cached=remote.cache.get(key);
        let payload=cached && cached.expires>Date.now() ? cached.payload : null;
        if (!payload) {
          const response = await fetch(url, { credentials: "same-origin", headers: { Accept: "application/json" }, signal: controller.signal });
          payload = await response.json();
          if (!response.ok) throw new Error(payload.message || "<%= t('generic_error') %>");
          remote.cache.set(key,{payload,expires:Date.now()+30000});
          if(remote.cache.size>16)remote.cache.delete(remote.cache.keys().next().value);
        }
        if (seq !== remote.seq) return;
        const selected = new Map(Array.from(select.selectedOptions).map(o => [String(o.value), o.textContent]));
        // Retain selected values while bounding unselected search results.
        if (!ids) Array.from(select.options).forEach(o => {
          if (o.value && o.value !== "__all__" && !o.selected) o.remove();
        });
        const existing = new Map(Array.from(select.options).map(o => [String(o.value),o]));
        (payload.options || []).forEach(row => {
          const value = String(row.value);
          let option = existing.get(value);
          if (!option) { option = new Option(String(row.label),value); select.add(option); }
          else option.textContent = String(row.label);
          if (selected.has(value)) option.selected = true;
        });
        if (!ids) { remote.offset = offset; remote.more = Boolean(payload.has_more); }
        if (ids) syncToInput();
      } catch (err) {
        if (seq !== remote.seq || err.name === "AbortError") return;
        remote.error = "<%= t('generic_error') %>";
      } finally {
        if (seq === remote.seq) {
          remote.loading = false;
          if (!menu.classList.contains("hidden")) renderMenu({ showAll: true });
        }
      }
    };
    select.addEventListener("searchable:invalidate", () => {
      remote.controller?.abort(); ++remote.seq;
      window.clearTimeout(remote.timer);
      remote.query = null; remote.more = false; remote.loading = false; remote.error = "";
      remote.cache.clear();
    });
    select.addEventListener("searchable:resolve", event => {
      const ids = event.detail?.ids || [];
      if (ids.length) loadRemoteOptions({ ids });
    });
    const scheduleRemoteOptions = () => {
      if (!select.dataset.searchableUrl) return;
      const term = isMulti ? multiSearchValue : input.value;
      window.clearTimeout(remote.timer);
      // Invalidate before the debounce, so an old response cannot paint while
      // the user is already entering the next search.
      remote.controller?.abort(); ++remote.seq; remote.query = null;
      remote.timer = window.setTimeout(() => loadRemoteOptions({ term }), 250);
    };
    const closeMenu = () => {
      menu.classList.add("hidden");
      keyboardNavigatedMenu = false;
      if (usesTouchNavbar()) input.inputMode = "none";
      if (isMulti || isNavbar) syncToInput();
    };
    const primeSingleSelectSearchState = () => {
      if (isMulti) return;
      const selectedOption = select.options[select.selectedIndex] || null;
      openedWithSelectionLabel = String(
        selectedOption?.textContent || "",
      ).trim();
      openedWithSelectionValue = String(select.value || "").trim();
      input.placeholder = openedWithSelectionLabel || placeholderText;
      input.value = "";
      didSelectFromMenu = false;
    };
    const openMenu = ({ showAll = false, preserveActive = false } = {}) => {
      if (select.disabled) return;
      closeSearchableMenus({ exceptWrapper: wrapper });
      scheduleRemoteOptions();
      renderMenu({ showAll, preserveActive });
      menu.classList.remove("hidden");
    };

    const hasAllMultiSelect =
      isMulti &&
      String(select.dataset.allMultiSelect || "").toLowerCase() === "true";
    const configuredMaxOptions = Number.parseInt(
      select.dataset.searchableMaxOptions || "",
      10,
    );
    const maxRenderedOptions =
      Number.isInteger(configuredMaxOptions) && configuredMaxOptions > 0
        ? configuredMaxOptions
        : 250;
    const getAllOption = () => {
      if (!hasAllMultiSelect) return null;
      return (
        Array.from(select.options).find((opt) => {
          const value = String(opt.value || "")
            .trim()
            .toLowerCase();
          return value === "__all__" || value === "all";
        }) || null
      );
    };
    const normalizeMultiSelectAll = (changedOption = null) => {
      if (!hasAllMultiSelect) return;
      const allOption = getAllOption();
      if (!allOption) return;
      const options = Array.from(select.options);
      const nonAllOptions = options.filter((opt) => opt !== allOption);

      if (changedOption === allOption && allOption.selected) {
        nonAllOptions.forEach((opt) => {
          opt.selected = false;
        });
        return;
      }

      if (
        changedOption &&
        changedOption !== allOption &&
        changedOption.selected
      ) {
        allOption.selected = false;
      }

      const hasNonAllSelected = nonAllOptions.some((opt) => opt.selected);
      if (!hasNonAllSelected) {
        allOption.selected = true;
      } else if (allOption.selected) {
        allOption.selected = false;
      }
    };

    const syncToInput = () => {
      if (isMulti) {
        normalizeMultiSelectAll(null);
        if (!multiChipsWrap) return;
        Array.from(
          multiChipsWrap.querySelectorAll("[data-searchable-chip]"),
        ).forEach((chip) => chip.remove());
        const selected = Array.from(select.selectedOptions).filter((opt) =>
          String(opt.value || "").trim(),
        );
        const allOption = getAllOption();
        selected.forEach((opt) => {
          // The "All" option is the unset state rather than a real
          // selection: clearing it only makes normalizeMultiSelectAll
          // re-select it on the next sync, so a remove button on it is a
          // dead control. Render it as quiet placeholder-style text.
          const isAllSentinel = Boolean(allOption) && opt === allOption;
          const chip = document.createElement("span");
          chip.className = isAllSentinel
            ? "inline-flex items-center px-1 text-sm text-slate-500"
            : "inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700";
          chip.setAttribute("data-searchable-chip", "true");
          chip.setAttribute("data-chip-value", String(opt.value || ""));
          const chipLabel = document.createElement("span");
          chipLabel.className = "max-w-[12rem] truncate";
          chipLabel.textContent = opt.textContent.trim();
          chip.appendChild(chipLabel);
          if (isAllSentinel) {
            multiChipsWrap.insertBefore(chip, input);
            return;
          }
          const chipRemove = document.createElement("button");
          chipRemove.type = "button";
          chipRemove.className =
            "inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-base leading-none text-slate-500 hover:bg-slate-200 hover:text-slate-700";
          chipRemove.textContent = "×";
          chipRemove.setAttribute("aria-label", i18nRemove);
          chipRemove.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            opt.selected = false;
            normalizeMultiSelectAll(opt);
            select.dispatchEvent(new Event("change", { bubbles: true }));
            multiSearchValue = String(input.value || "");
            renderMenu({ showAll: false, preserveActive: true });
            input.focus();
          });
          chip.appendChild(chipRemove);
          multiChipsWrap.insertBefore(chip, input);
        });
        input.placeholder = selected.length ? "" : placeholderText;
      } else {
        const selected = select.options[select.selectedIndex];
        const selectedLabel = selected ? selected.textContent.trim() : "";
        const selectedValue = String(selected?.value || "").trim();
        committedSelectionLabel = selectedLabel;
        committedSelectionValue = selectedValue;
        if (!selectedValue) {
          if (input.required) {
            input.value = selectedLabel;
            input.placeholder = placeholderText;
          } else {
            input.value = "";
            input.placeholder = selectedLabel || placeholderText;
          }
        } else {
          input.value = selectedLabel;
          input.placeholder = placeholderText;
        }
      }
    };

    const getFilteredOptions = ({ showAll = false } = {}) => {
      const rawFilterSource = isMulti ? multiSearchValue : input.value;
      let filter = showAll
        ? ""
        : String(rawFilterSource || "")
            .trim()
            .toLowerCase();
      if (isMulti) {
        const currentString = Array.from(select.selectedOptions)
          .map((opt) => opt.textContent.trim())
          .join(", ")
          .toLowerCase();
        if (filter === currentString) filter = "";
      } else {
        const selected = select.options[select.selectedIndex];
        const selectedLabel = String(selected?.textContent || "")
          .trim()
          .toLowerCase();
        const selectedValue = String(selected?.value || "").trim();
        if (!selectedValue && selectedLabel && filter === selectedLabel) {
          filter = "";
        }
      }

      return Array.from(select.options).filter((opt) => {
        if (opt.hidden) return false;
        const isEmptyOption = !opt.value;
        if (isEmptyOption && isMulti) return false;
        const label = opt.textContent.trim();
        const isMatch = !filter || label.toLowerCase().includes(filter);
        const isExactMatch = !isMulti && input.value.trim() === label;
        return isMatch || isExactMatch;
      });
    };

    const getDefaultActiveIndex = (filteredOptions) => {
      if (filteredOptions.length === 0) return -1;
      if (isMulti) return -1;
      const selectedIndex = filteredOptions.findIndex(
        (opt) => opt.selected && !!opt.value,
      );
      if (selectedIndex >= 0) return selectedIndex;
      return filteredOptions.findIndex((opt) => !!opt.value);
    };

    const renderMenu = ({ showAll = false, preserveActive = false } = {}) => {
      menu.innerHTML = "";
      if (usesTouchNavbar() && input.inputMode === "none") {
        const searchButton = document.createElement("button");
        searchButton.type = "button";
        searchButton.className = "w-full border-b border-slate-200 px-4 py-2.5 text-start text-sm font-semibold text-slate-700 hover:bg-slate-50";
        searchButton.textContent = i18nSearch;
        searchButton.addEventListener("click", () => {
          input.inputMode = "search";
          input.blur();
          input.focus({ preventScroll: true });
          searchButton.remove();
        });
        menu.appendChild(searchButton);
      }
      const filteredOptions = getFilteredOptions({ showAll });
      const shouldLimitOptions = filteredOptions.length > maxRenderedOptions;
      const visibleOptions = shouldLimitOptions
        ? filteredOptions.slice(0, maxRenderedOptions)
        : filteredOptions;

      if (!preserveActive) {
        activeIndex = getDefaultActiveIndex(visibleOptions);
      } else if (activeIndex >= visibleOptions.length) {
        activeIndex = visibleOptions.length - 1;
      }

      visibleOptions.forEach((opt, index) => {
        const label = opt.textContent.trim();
        const isActive = !isMulti && index === activeIndex;
        const stateClass = isActive
          ? "bg-slate-100 text-slate-900 font-semibold"
          : opt.selected
            ? "bg-slate-50 text-slate-900 font-medium"
            : "text-slate-600";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `flex w-full min-w-0 items-start justify-between gap-2 px-4 py-2.5 text-left text-sm transition hover:bg-slate-50 ${stateClass}`;
        btn.setAttribute("data-searchable-option", "true");
        btn.setAttribute("data-active", isActive ? "true" : "false");
        btn.title = label;

        let iconHtml = "";
        if (isMulti) {
          iconHtml = opt.selected
            ? '<svg class="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg>'
            : '<span class="h-4 w-4 block border border-slate-300 rounded-sm"></span>';
        } else if (opt.selected) {
          iconHtml =
            '<svg class="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" /></svg>';
        }
        const labelNode = document.createElement("span");
        labelNode.className = "block min-w-0 flex-1 whitespace-normal wrap-break-word leading-5";
        labelNode.textContent = label;
        const iconNode = document.createElement("span");
        iconNode.className = "mt-0.5 flex-none";
        iconNode.innerHTML = iconHtml;
        btn.append(labelNode, iconNode);

        // The branch picker waits for a completed tap so swipes can scroll.
        btn.addEventListener(isNavbar ? "click" : "pointerdown", (e) => {
          if (isNavbar) {
            const changed = !opt.selected;
            opt.selected = true;
            if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
            closeMenu();
            if (changed) window.__changeActiveBranch?.(opt.value);
            else input.focus({ preventScroll: true });
            return;
          }
          e.preventDefault();
          activeIndex = index;
          if (isMulti) {
            opt.selected = !opt.selected;
            normalizeMultiSelectAll(opt);
            select.dispatchEvent(new Event("change", { bubbles: true }));
            syncToInput();
            renderMenu({ preserveActive: true });
            input.focus();
          } else {
            didSelectFromMenu = true;
            // Commit the exact option the user picked. `select.value = ...` selects
            // the FIRST option carrying that value, which silently picks the wrong
            // one when values repeat across optgroups.
            opt.selected = true;
            select.dispatchEvent(new Event("change", { bubbles: true }));
            syncToInput();
            menu.classList.add("hidden");
            input.dataset.searchableSuppressOpenOnce = "1";
            window.setTimeout(() => {
              if (!input.isConnected) return;
              input.focus();
              input.select();
            }, 0);
          }
        });
        menu.appendChild(btn);
      });

      if (shouldLimitOptions) {
        const limitedHint = document.createElement("div");
        limitedHint.className =
          "border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500";
        limitedHint.textContent = i18nSearchResultsLimited
          .replace("{shown}", String(visibleOptions.length))
          .replace("{total}", String(filteredOptions.length));
        menu.appendChild(limitedHint);
      }

      if (filteredOptions.length === 0) {
        const empty = document.createElement("div");
        empty.className =
          "px-4 py-3 text-xs text-slate-400 text-center italic select-none";
        empty.textContent = "<%= t('no_records_found') %>";
        menu.appendChild(empty);
      }

      if (select.dataset.searchableUrl && (remote.loading || remote.error || remote.more)) {
        const control = document.createElement("button");
        control.type = "button";
        control.className = "w-full border-t border-slate-100 px-4 py-2 text-xs text-slate-600";
        control.disabled = remote.loading;
        control.textContent = remote.loading ? "<%= t('loading') %>" : remote.error ? "<%= t('commission_retry_options') %>" : "<%= t('commission_more_options') %>";
        control.addEventListener("click", event => {
          event.preventDefault(); event.stopPropagation();
          loadRemoteOptions({ term: isMulti ? multiSearchValue : input.value, offset: remote.error ? 0 : remote.offset + 50 });
        });
        menu.appendChild(control);
      }
      lastRenderedOptionLabels = visibleOptions.map((opt) =>
        opt.textContent.trim(),
      );
      positionMenu();
    };

    let pointerFocusIntent = false;
    let directPointerDownOnInput = false;
    let openedWithSelectionLabel = "";
    let openedWithSelectionValue = "";
    let committedSelectionLabel = "";
    let committedSelectionValue = "";
    let didSelectFromMenu = false;

    input.addEventListener("pointerdown", () => {
      if (isNavbar && menu.classList.contains("hidden")) {
        input.inputMode = usesTouchNavbar() ? "none" : "";
      }
      pointerFocusIntent = true;
      directPointerDownOnInput = true;
    });

    input.addEventListener("focus", () => {
      if (select.disabled) return;
      if (pointerFocusIntent) {
        // Click-based open/close is handled in the click handler to avoid
        // focus/click double toggles that make the menu feel glitchy.
        return;
      }
      keyboardNavigatedMenu = false;
      if (input.dataset.searchableSuppressOpenOnce === "1") {
        input.dataset.searchableSuppressOpenOnce = "0";
        return;
      }
      input.select();
    });
    input.addEventListener("click", () => {
      if (select.disabled) return;
      if (
        !isNavbar && directPointerDownOnInput !== true &&
        input.dataset.searchableProgrammaticOpen !== "1"
      ) {
        return;
      }
      pointerFocusIntent = false;
      directPointerDownOnInput = false;
      keyboardNavigatedMenu = false;
      if (input.dataset.searchableSuppressOpenOnce === "1") {
        input.dataset.searchableSuppressOpenOnce = "0";
      }
      if (input.dataset.searchableProgrammaticOpen === "1") {
        input.dataset.searchableProgrammaticOpen = "0";
      }
      const isMenuOpen = !menu.classList.contains("hidden");
      if (isMenuOpen) {
        if (isNavbar && input.inputMode === "search") return;
        // Toggle-close when clicking the control again.
        closeMenu();
        if (!isMulti) {
          syncToInput();
          input.select();
        }
        return;
      }
      primeSingleSelectSearchState();
      if (useInlineMultiSearch) {
        multiSearchValue = "";
        input.value = "";
      }
      openMenu({ showAll: true });
      if (isMulti) input.focus();
    });
    input.addEventListener("input", () => {
      if (select.disabled) return;
      pointerFocusIntent = false;
      if (isMulti) {
        multiSearchValue = input.value || "";
      }
      keyboardNavigatedMenu = false;
      openMenu({ showAll: false });
    });
    input.addEventListener("keydown", (e) => {
      if (select.disabled) return;
      if (isMulti) {
        if (e.key === "Backspace" && String(input.value || "").trim() === "") {
          const selected = Array.from(select.selectedOptions).filter((opt) =>
            String(opt.value || "").trim(),
          );
          const last = selected[selected.length - 1];
          if (last) {
            e.preventDefault();
            last.selected = false;
            normalizeMultiSelectAll(last);
            select.dispatchEvent(new Event("change", { bubbles: true }));
            renderMenu({ showAll: false, preserveActive: true });
          }
          return;
        }
        if (e.key === "Escape") {
          closeMenu();
          return;
        }
        if (e.key === "ArrowDown" && menu.classList.contains("hidden")) {
          e.preventDefault();
          openMenu({ showAll: true });
          return;
        }
        if (e.key === "Enter" && !menu.classList.contains("hidden")) {
          e.preventDefault();
          const filteredOptions = getFilteredOptions({ showAll: false });
          const match =
            filteredOptions.find((opt) => !!opt.value && !opt.selected) || null;
          if (!match) return;
          match.selected = true;
          normalizeMultiSelectAll(match);
          select.dispatchEvent(new Event("change", { bubbles: true }));
          multiSearchValue = "";
          input.value = "";
          renderMenu({ showAll: false, preserveActive: true });
          return;
        }
        return;
      }
      const isGridArrowNavContext = Boolean(
        input.closest('[data-grid-arrow-nav="true"]'),
      );
      const isVoucherEnterNavContext = Boolean(
        input.closest('[data-voucher-enter-nav="true"]'),
      );

      if (e.key === "Enter" && menu.classList.contains("hidden")) {
        if (isGridArrowNavContext) {
          // In row-grid contexts, let voucher-row-enter-navigation own Enter.
          return;
        }
        if (input.dataset.searchableAdvanceNext === "1") {
          input.dataset.searchableAdvanceNext = "0";
          return;
        }
        const selected = select.options[select.selectedIndex];
        const selectedValue = String(selected?.value || "").trim();
        if (isNavbar || !selectedValue) {
          e.preventDefault();
          e.stopPropagation();
          primeSingleSelectSearchState();
          renderMenu({ showAll: true });
          menu.classList.remove("hidden");
          return;
        }
        e.preventDefault();
        if (advanceFocusWithinRow()) {
          e.stopPropagation();
          return;
        }
        advanceFocusToNextField();
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (menu.classList.contains("hidden") && isGridArrowNavContext) {
          // Let voucher-row-enter-navigation handle row/column arrow movement.
          return;
        }
        e.preventDefault();

        if (menu.classList.contains("hidden")) {
          keyboardNavigatedMenu = false;
          primeSingleSelectSearchState();
          openMenu({ showAll: true });
          return;
        }

        const filteredOptions = getFilteredOptions({ showAll: false });
        if (filteredOptions.length === 0) return;

        if (activeIndex < 0 || activeIndex >= filteredOptions.length) {
          activeIndex = getDefaultActiveIndex(filteredOptions);
        } else if (e.key === "ArrowDown") {
          activeIndex = (activeIndex + 1) % filteredOptions.length;
        } else {
          activeIndex =
            (activeIndex - 1 + filteredOptions.length) % filteredOptions.length;
        }

        const current = filteredOptions[activeIndex];
        if (current && !current.value) {
          const direction = e.key === "ArrowDown" ? 1 : -1;
          let idx = activeIndex;
          for (let step = 0; step < filteredOptions.length; step += 1) {
            idx =
              (idx + direction + filteredOptions.length) %
              filteredOptions.length;
            if (filteredOptions[idx]?.value) {
              activeIndex = idx;
              break;
            }
          }
        }
        keyboardNavigatedMenu = true;

        renderMenu({ showAll: false, preserveActive: true });
        const activeButton = menu.querySelector(
          '[data-searchable-option][data-active="true"]',
        );
        if (activeButton) {
          activeButton.scrollIntoView({ block: "nearest" });
        }
        return;
      }

      if (e.key === "Escape") {
        closeMenu();
        return;
      }

      if (e.key !== "Enter") return;
      if (menu.classList.contains("hidden")) return;

      const filteredOptions = getFilteredOptions({ showAll: false });
      if (filteredOptions.length === 0) return;

      if (!keyboardNavigatedMenu) {
        activeIndex = getDefaultActiveIndex(filteredOptions);
      } else if (activeIndex < 0 || activeIndex >= filteredOptions.length) {
        activeIndex = getDefaultActiveIndex(filteredOptions);
      }

      const match =
        filteredOptions[activeIndex] && filteredOptions[activeIndex].value
          ? filteredOptions[activeIndex]
          : filteredOptions.find((opt) => !!opt.value);
      if (!match) return;

      e.preventDefault();
      const nextRowFieldMeta = getNextRowFieldMeta();
      const previousOption = select.options[select.selectedIndex] || null;
      const nextValue = String(match.value || "");
      // Identity, not value: duplicate values across optgroups otherwise commit the
      // first matching option instead of the highlighted one.
      match.selected = true;
      const valueChanged = previousOption !== match;
      if (valueChanged) {
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      if (isNavbar) {
        closeMenu();
        if (valueChanged) window.__changeActiveBranch?.(nextValue);
        return;
      }
      syncToInput();
      menu.classList.add("hidden");
      keyboardNavigatedMenu = false;
      if (isGridArrowNavContext) {
        // The shared voucher navigator tracks fields across dependent re-renders.
        // Let it advance exactly once, including for non-table header rows.
        if (isVoucherEnterNavContext) return;
        e.stopPropagation();
        if (nextRowFieldMeta) {
          window.setTimeout(() => {
            if (focusNextRowFieldByMeta(nextRowFieldMeta)) return;
            if (advanceFocusWithinRow()) return;
            advanceFocusToNextField();
          }, 0);
          return;
        }
        if (advanceFocusWithinRow()) return;
        advanceFocusToNextField();
        return;
      }
      if (valueChanged && nextRowFieldMeta) {
        window.setTimeout(() => {
          if (focusNextRowFieldByMeta(nextRowFieldMeta)) return;
          advanceFocusToNextField();
        }, 0);
        return;
      }
      if (advanceFocusWithinRow()) return;
      advanceFocusToNextField();
    });
    input.addEventListener("blur", () => {
      pointerFocusIntent = false;
      directPointerDownOnInput = false;
      setTimeout(() => {
        const activeEl = document.activeElement;
        if (activeEl && wrapper.contains(activeEl)) return;
        closeMenu();
        if (isNavbar) return;
        if (isMulti) {
          syncToInput();
        } else {
          const val = input.value.trim().toLowerCase();
          const match = Array.from(select.options).find(
            (opt) => opt.value && opt.textContent.trim().toLowerCase() === val,
          );
          if (match) {
            if (select.options[select.selectedIndex] !== match) {
              match.selected = true;
              select.dispatchEvent(new Event("change", { bubbles: true }));
            }
          } else if (val === "") {
            // Preserve prior selected value when user only opens/clicks and does not pick a new option.
            const selectedValue = String(select.value || "").trim();
            const restoreValue =
              committedSelectionValue || openedWithSelectionValue;
            const restoreLabel =
              committedSelectionLabel || openedWithSelectionLabel;
            if (!selectedValue && restoreValue && !didSelectFromMenu) {
              select.value = restoreValue;
              select.dispatchEvent(new Event("change", { bubbles: true }));
              syncToInput();
            } else if (selectedValue || restoreLabel || didSelectFromMenu) {
              syncToInput();
            } else {
              select.value = "";
              select.dispatchEvent(new Event("change", { bubbles: true }));
            }
          } else {
            syncToInput();
          }
        }
        openedWithSelectionLabel = "";
        openedWithSelectionValue = "";
        didSelectFromMenu = false;
      }, 150);
    });

    const handleViewportReposition = () => {
      if (menu.classList.contains("hidden")) return;
      positionMenu();
    };

    select.addEventListener("change", syncToInput);
    select.classList.add("sr-only");
    if (isNavbar) {
      select.tabIndex = -1;
      select.setAttribute("aria-hidden", "true");
    }
    select.dataset.searchableReady = "true";
    select.parentNode.insertBefore(wrapper, select);
    if (isMulti) {
      multiChipShell = document.createElement("div");
      multiChipShell.setAttribute("data-searchable-control", "true");
      multiChipShell.className = isUnifiedVariant
        ? buildUnifiedMultiShellClass()
        : "flex min-h-10 w-full flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/50 px-2 py-1 text-sm text-slate-800 transition focus-within:border-black focus-within:bg-white focus-within:outline-none focus-within:ring-2 focus-within:ring-black/20";
      const selectStyles = window.getComputedStyle(select);
      const paddingTop = Number.parseFloat(selectStyles.paddingTop || "0");
      const paddingBottom = Number.parseFloat(
        selectStyles.paddingBottom || "0",
      );
      const rawLineHeight = Number.parseFloat(selectStyles.lineHeight || "0");
      const fontSize = Number.parseFloat(selectStyles.fontSize || "0");
      const lineHeight =
        Number.isFinite(rawLineHeight) && rawLineHeight > 0
          ? rawLineHeight
          : fontSize > 0
            ? fontSize * 1.25
            : 0;
      const borderTop = Number.parseFloat(selectStyles.borderTopWidth || "0");
      const borderBottom = Number.parseFloat(
        selectStyles.borderBottomWidth || "0",
      );
      const derivedHeight =
        paddingTop + paddingBottom + lineHeight + borderTop + borderBottom;
      let measuredHeight = 0;
      try {
        const probe = document.createElement("input");
        probe.type = "text";
        probe.className = baseClassName || unifiedFallbackClass;
        probe.style.position = "absolute";
        probe.style.visibility = "hidden";
        probe.style.pointerEvents = "none";
        probe.style.top = "-9999px";
        document.body.appendChild(probe);
        measuredHeight = probe.getBoundingClientRect().height;
        probe.remove();
      } catch (err) {
        measuredHeight = 0;
      }
      const resolvedHeight =
        Number.isFinite(measuredHeight) && measuredHeight > 0
          ? measuredHeight
          : Number.isFinite(derivedHeight) && derivedHeight > 0
            ? derivedHeight
            : Number.parseFloat(selectStyles.height || "0");
      if (Number.isFinite(resolvedHeight) && resolvedHeight > 0) {
        multiChipShell.style.minHeight = `${Math.ceil(resolvedHeight)}px`;
      }
      multiChipsWrap = document.createElement("div");
      multiChipsWrap.className =
        "flex w-full flex-wrap items-center gap-1 pr-8";
      multiChipShell.addEventListener("mousedown", (event) => {
        if (
          event.target instanceof HTMLElement &&
          event.target.tagName === "BUTTON"
        )
          return;
        event.preventDefault();
        input.focus();
      });
      multiChipsWrap.appendChild(input);
      multiChipShell.appendChild(multiChipsWrap);
      wrapper.appendChild(multiChipShell);
    } else {
      wrapper.appendChild(input);
    }
    wrapper.appendChild(icon);
    wrapper.appendChild(menu);
    wrapper.appendChild(select);
    searchableRegistry.add({
      wrapper,
      close: closeMenu,
      reposition: handleViewportReposition,
      isOpen: () => !menu.classList.contains("hidden"),
    });
    searchableValueSyncers.set(select, syncToInput);
    syncToInput();
  };

  // Redraws the visible state (chips / input text) of every already-initialised
  // searchable select under `root` from its underlying <select>. Call it after
  // setting option.selected programmatically.
  const refreshSearchableSelects = (root = document) => {
    const scope =
      root && typeof root.querySelectorAll === "function" ? root : document;
    scope
      .querySelectorAll('select[data-searchable-ready="true"]')
      .forEach((select) => {
        syncExistingSearchableSelectState(select);
      });
  };

  const initSearchableSelects = (root = document) => {
    const scope =
      root && typeof root.querySelectorAll === "function" ? root : document;
    scope.querySelectorAll("select").forEach((select) => {
      if (!select) return;
      if (select.dataset.searchableSkip === "true") return;
      if (select.dataset.searchableReady === "true") {
        syncExistingSearchableSelectState(select);
        return;
      }
      createSearchableSelect(select);
    });
  };

  const initDataMultiSelects = (root = document) => {
    const scope =
      root && typeof root.querySelectorAll === "function" ? root : document;
    const wraps = Array.from(scope.querySelectorAll("[data-multi-select]"));
    let openRoot = null;

    const closeAll = () => {
      wraps.forEach((wrap) => {
        wrap.querySelector("[data-multi-panel]")?.classList.add("hidden");
      });
      openRoot = null;
    };

    wraps.forEach((wrap) => {
      if (wrap.dataset.dataMultiReady === "true") return;
      const trigger = wrap.querySelector("[data-multi-trigger]");
      const panel = wrap.querySelector("[data-multi-panel]");
      const hidden = wrap.querySelector("[data-multi-hidden]");
      const checkboxes = Array.from(
        wrap.querySelectorAll('[data-multi-panel] input[type="checkbox"]'),
      );
      if (!trigger || !panel || !hidden) return;

      wrap.dataset.dataMultiReady = "true";
      const allValue = String(wrap.dataset.multiAllValue || "").trim();
      const autoAll = String(wrap.dataset.multiAutoAll || "").trim() === "1";
      const optionsContainer =
        panel.querySelector("[data-multi-options]") || panel;
      const optionRows = checkboxes
        .map((cb) => cb.closest("label"))
        .filter((label) => label && optionsContainer.contains(label));

      const searchInput = document.createElement("input");
      searchInput.type = "search";
      searchInput.className =
        "mb-2 h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 focus:border-black focus:bg-white focus:outline-none focus:ring-2 focus:ring-black/20";
      searchInput.placeholder = i18nSearch;
      searchInput.autocomplete = "off";
      searchInput.setAttribute("data-multi-search", "true");

      const noResults = document.createElement("div");
      noResults.className =
        "hidden px-2 py-2 text-center text-xs italic text-slate-400";
      noResults.textContent = "<%= t('no_records_found') %>";

      if (!panel.querySelector("[data-multi-search]")) {
        panel.insertBefore(searchInput, panel.firstChild);
      }
      if (!panel.querySelector("[data-multi-no-results]")) {
        noResults.setAttribute("data-multi-no-results", "true");
        panel.appendChild(noResults);
      }

      const searchField = panel.querySelector("[data-multi-search]");
      const noResultsNode = panel.querySelector("[data-multi-no-results]");

      const applyFilter = () => {
        const query = String(searchField?.value || "")
          .trim()
          .toLowerCase();
        let visibleCount = 0;
        optionRows.forEach((row) => {
          const label = String(row.textContent || "")
            .trim()
            .toLowerCase();
          const matched = !query || label.includes(query);
          row.classList.toggle("hidden", !matched);
          if (matched) visibleCount += 1;
        });
        if (noResultsNode) {
          noResultsNode.classList.toggle("hidden", visibleCount > 0);
        }
      };

      const getAllCheckbox = () => {
        if (!allValue) return null;
        return (
          checkboxes.find((cb) => String(cb.value || "").trim() === allValue) ||
          null
        );
      };

      const normalizeSelection = (changedCheckbox) => {
        const allCheckbox = getAllCheckbox();
        if (!allCheckbox) return;

        const nonAllCheckboxes = checkboxes.filter((cb) => cb !== allCheckbox);
        if (changedCheckbox === allCheckbox && allCheckbox.checked) {
          nonAllCheckboxes.forEach((cb) => {
            cb.checked = false;
          });
          return;
        }

        if (
          changedCheckbox &&
          changedCheckbox !== allCheckbox &&
          changedCheckbox.checked
        ) {
          allCheckbox.checked = false;
        }

        const checkedNonAll = nonAllCheckboxes.filter((cb) => cb.checked);
        if (!checkedNonAll.length && autoAll) {
          allCheckbox.checked = true;
          return;
        }

        if (checkedNonAll.length && allCheckbox.checked) {
          allCheckbox.checked = false;
        }
      };

      const refresh = () => {
        const selected = checkboxes.filter((cb) => cb.checked);
        const selectedValues = selected
          .map((cb) => String(cb.value || "").trim())
          .filter((value) => Boolean(value) && value !== allValue);
        hidden.value = selectedValues.join(",");
        hidden.dispatchEvent(new Event("change", { bubbles: true }));

        if (!selectedValues.length) {
          trigger.textContent = String(wrap.dataset.placeholder || i18nSelect);
          return;
        }
        if (selectedValues.length === 1) {
          const selectedCheckbox = selected.find(
            (cb) => String(cb.value || "").trim() === selectedValues[0],
          );
          const label =
            selectedCheckbox?.closest("label")?.querySelector("span")
              ?.textContent || selectedValues[0];
          trigger.textContent = label;
          return;
        }
        trigger.textContent = `${selectedValues.length} ${i18nSelected}`;
      };

      normalizeSelection(null);
      refresh();

      checkboxes.forEach((cb) => {
        cb.addEventListener("change", () => {
          normalizeSelection(cb);
          refresh();
          applyFilter();
        });
      });

      if (searchField) {
        searchField.addEventListener("input", applyFilter);
      }

      trigger.addEventListener("click", (event) => {
        event.preventDefault();
        const wasHidden = panel.classList.contains("hidden");
        closeAll();
        if (wasHidden) {
          panel.classList.remove("hidden");
          applyFilter();
          if (searchField) {
            window.setTimeout(() => searchField.focus(), 0);
          }
          openRoot = wrap;
        }
      });
    });

    if (!window.__dataMultiSelectGlobalListenersAttached) {
      document.addEventListener("click", (event) => {
        if (!openRoot) return;
        if (openRoot.contains(event.target)) return;
        closeAll();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeAll();
      });
      window.__dataMultiSelectGlobalListenersAttached = true;
    }
  };

  if (typeof window !== "undefined") {
    if (!window.__searchableSelectGlobalListenersAttached) {
      let rafScheduled = false;
      const scheduleReposition = () => {
        if (rafScheduled) return;
        rafScheduled = true;
        window.requestAnimationFrame(() => {
          rafScheduled = false;
          repositionOpenSearchableMenus();
        });
      };
      document.addEventListener("pointerdown", (event) => {
        // Read the wrapper off the event path, not off the live target. Picking an
        // option re-renders the menu, so by the time this fires the button is
        // already detached and closest() would report an outside click -- which is
        // what used to slam the menu shut after every single pick.
        const path =
          typeof event.composedPath === "function" ? event.composedPath() : [];
        const insideWrapper = path.length
          ? path.some(
              (node) =>
                node instanceof HTMLElement &&
                node.hasAttribute("data-searchable-wrapper"),
            )
          : event.target instanceof HTMLElement &&
            !!event.target.closest("[data-searchable-wrapper]");
        if (insideWrapper) return;
        closeSearchableMenus();
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") closeSearchableMenus();
      });
      document.addEventListener("ui:error-modal-open", () =>
        closeSearchableMenus(),
      );
      document.addEventListener("ui:error-modal-close", () =>
        closeSearchableMenus(),
      );
      window.addEventListener("resize", scheduleReposition, { passive: true });
      window.addEventListener("scroll", scheduleReposition, {
        passive: true,
        capture: true,
      });
      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", scheduleReposition, { passive: true });
        window.visualViewport.addEventListener("scroll", scheduleReposition, { passive: true });
      }
      window.__searchableSelectGlobalListenersAttached = true;
    }
    window.closeAllSearchableSelectMenus = () => closeSearchableMenus();
    if (!window.initSearchableSelects) {
      document.addEventListener("DOMContentLoaded", () => {
        const selects = Array.from(document.querySelectorAll("select"));
        const BATCH = 20;
        let i = 0;
        const runBatch = () => {
          const end = Math.min(i + BATCH, selects.length);
          for (; i < end; i++) {
            const sel = selects[i];
            if (!sel || sel.dataset.searchableSkip === "true") continue;
            if (sel.dataset.searchableReady === "true") {
              syncExistingSearchableSelectState(sel);
            } else {
              createSearchableSelect(sel);
            }
          }
          if (i < selects.length) requestAnimationFrame(runBatch);
        };
        requestAnimationFrame(runBatch);
      });
    }
    window.initSearchableSelects = initSearchableSelects;
    window.refreshSearchableSelects = refreshSearchableSelects;
    window.__globalSearchableSelectReady = true;
    window.initDataMultiSelects = initDataMultiSelects;
    document.addEventListener("DOMContentLoaded", () => {
      initDataMultiSelects(document);
    });
  }
})();
