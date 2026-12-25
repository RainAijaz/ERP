(function () {
  'use strict';
  const branch = String(<%- JSON.stringify(branchId || '') %>);
  if (!/^\d+$/.test(branch)) return;
  const localUrl = (value) => {
    try { const url = new URL(value, location.href); return url.origin === location.origin && /^https?:$/.test(url.protocol) && !url.pathname.startsWith('/auth/') ? url : null; }
    catch (_) { return null; }
  };
  const preferred = String(<%- JSON.stringify(typeof preferredBranchId !== 'undefined' ? preferredBranchId : branchId || '') %>);
  const navigation = performance.getEntriesByType('navigation')[0];
  const reloaded = navigation?.type === 'reload' || (!navigation && performance.navigation?.type === 1);
  // Refresh explicitly adopts the latest authorized shared preference. Until
  // then an existing document's requests/saves keep its displayed branch.
  if (reloaded && /^\d+$/.test(preferred) && preferred !== branch) {
    const next = new URL(location.href);
    next.searchParams.set('branch_id', preferred);
    next.searchParams.delete('branch_switch');
    if (next.searchParams.has('filter_branch_id')) next.searchParams.set('filter_branch_id', preferred);
    if (next.pathname.startsWith('/vouchers/')) {
      next.searchParams.delete('voucher_no');
      next.searchParams.delete('view');
      next.searchParams.delete('open_gate_pass');
      next.searchParams.set('new', '1');
    }
    window.__branchRefreshRedirecting = true;
    location.replace(next.href);
    return;
  }
  const current = new URL(location.href);
  current.searchParams.set('branch_id', branch);
  current.searchParams.delete('branch_switch');
  history.replaceState(history.state, '', current.pathname + current.search + current.hash);

  // Never broadcast a navigation to other tabs. A manual reload may adopt
  // the shared preference, but a background tab retains its current document.
  window.__changeActiveBranch = (value) => {
    if (!/^\d+$/.test(String(value)) || String(value) === branch) return;
    const url = new URL(location.href);
    url.searchParams.set('branch_id', value);
    url.searchParams.set('branch_switch', '1');
    if (url.searchParams.has('filter_branch_id')) url.searchParams.set('filter_branch_id', value);
    location.assign(url.href);
  };
  window.__erpBranchUrl = (value) => {
    const url = localUrl(value);
    if (!url) return value;
    url.searchParams.delete('branch_switch');
    if (!url.searchParams.has('branch_id')) url.searchParams.set('branch_id', branch);
    return url.pathname + url.search + url.hash;
  };
  const pinLink = (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || link.getAttribute('href').startsWith('#')) return;
    const url = localUrl(link.href);
    if (!url) return;
    url.searchParams.delete('branch_switch');
    if (!url.searchParams.has('branch_id')) url.searchParams.set('branch_id', branch);
    link.href = url.href;
  };
  ['click', 'auxclick', 'contextmenu'].forEach(type => document.addEventListener(type, pinLink, true));
  const pinForm = (form) => {
    if (!(form instanceof HTMLFormElement)) return;
    // Named controls such as Activity Log's "action" select shadow form.action.
    const action = localUrl(form.getAttribute('action') || location.href);
    if (!action) return;
    action.searchParams.delete('branch_switch');
    form.setAttribute('action', action.href);
    if (!form.querySelector('[name="branch_id"]')) {
      const input = document.createElement('input');
      input.type = 'hidden'; input.name = 'branch_id'; input.value = branch;
      form.append(input);
    }
  };
  document.addEventListener('submit', (event) => pinForm(event.target), true);
  // Also covers programmatic form.submit() calls, which do not emit submit.
  const nativeSubmit = HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit = function () { pinForm(this); return nativeSubmit.call(this); };
  const explicitBodyBranch = (body) => {
    if (body instanceof FormData || body instanceof URLSearchParams) return body.has('branch_id');
    if (typeof body === 'string') {
      try { const parsed = JSON.parse(body); if (parsed && Object.hasOwn(parsed, 'branch_id')) return true; } catch (_) { /* May be URL encoded. */ }
      return new URLSearchParams(body).has('branch_id');
    }
    return false;
  };
  const nativeFetch = window.fetch;
  window.fetch = async function (input, options) {
    const url = localUrl(input instanceof Request ? input.url : input);
    if (!url || url.searchParams.has('branch_id') || explicitBodyBranch(options?.body)) return nativeFetch.call(this, input, options);
    if (input instanceof Request && !options?.body && !['GET','HEAD'].includes(input.method)) {
      try {
        const clone = input.clone();
        const body = /multipart\/form-data/i.test(clone.headers.get('Content-Type') || '') ? await clone.formData() : await clone.text();
        if (explicitBodyBranch(body)) return nativeFetch.call(this, input, options);
      } catch (_) { /* Preserve the original fetch validation and abort behavior. */ }
    }
    const headers = new Headers(options?.headers || (input instanceof Request ? input.headers : undefined));
    if (!headers.has('x-branch-id')) headers.set('x-branch-id', branch);
    return nativeFetch.call(this, input, { ...options, headers });
  };
  const nativeOpen = XMLHttpRequest.prototype.open;
  const nativeHeader = XMLHttpRequest.prototype.setRequestHeader;
  const nativeSend = XMLHttpRequest.prototype.send;
  const requests = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url, ...args) {
    const resolved = localUrl(url);
    requests.set(this, { pin: Boolean(resolved && !resolved.searchParams.has('branch_id')), explicit: false });
    return nativeOpen.call(this, method, url, ...args);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (String(name).toLowerCase() === 'x-branch-id' && requests.has(this)) requests.get(this).explicit = true;
    return nativeHeader.call(this, name, value);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const context = requests.get(this);
    if (context?.pin && !context.explicit && !explicitBodyBranch(body)) nativeHeader.call(this, 'x-branch-id', branch);
    return nativeSend.call(this, body);
  };
})();
