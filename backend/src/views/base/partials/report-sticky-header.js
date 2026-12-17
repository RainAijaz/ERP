(function () {
  'use strict';
  const entries = new Map();
  let frame = 0;
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  const headerOffset = () => Math.max(0, document.querySelector('[data-workspace-header]')?.getBoundingClientRect().bottom || 0);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  function update() {
    frame = 0;
    document.querySelectorAll('[data-report-scroll-pane] table').forEach(table => {
      if (!table.tHead || entries.has(table) || table.closest('[role="dialog"],dialog,[data-report-sticky-header]')) return;
      const wrapper = table.closest('[data-report-scroll-pane]');
      const overlay = document.createElement('div');
      overlay.setAttribute('data-report-sticky-header', '');
      overlay.setAttribute('aria-hidden', 'true');
      Object.assign(overlay.style, { position:'fixed', overflow:'hidden', zIndex:'25', display:'none' });
      document.body.append(overlay);
      const entry = {wrapper, overlay, signature:''}; entries.set(table, entry);
      observer?.observe(table);
      overlay.addEventListener('click', event => {
        const cell = event.target.closest('th,td');
        if (!cell) return;
        const row = cell.parentElement;
        const original = table.tHead?.rows[row.sectionRowIndex]?.cells[cell.cellIndex];
        if (!original) return;
        const clickable = event.target.closest('button,a,input');
        const index = clickable ? [...cell.querySelectorAll('button,a,input')].indexOf(clickable) : -1;
        const target = index >= 0 ? original.querySelectorAll('button,a,input')[index] : original;
        target?.click();
        schedule();
      });
    });
    const top = headerOffset();
    entries.forEach((entry, table) => {
      const {wrapper, overlay} = entry;
      if (!table.isConnected) { observer?.unobserve(table); overlay.remove(); entries.delete(table); return; }
      const rect = table.getBoundingClientRect();
      const head = table.tHead;
      const headRect = head?.getBoundingClientRect();
      if (!headRect || table.hasAttribute('data-mobile-report-card') || headRect.height === 0 || headRect.top >= top || rect.bottom <= top + headRect.height || rect.width === 0) {
        overlay.style.display = 'none'; return;
      }
      const bounds = wrapper.getBoundingClientRect();
      const left = Math.max(0, bounds.left), right = Math.min(innerWidth, bounds.right);
      if (right <= left) { overlay.style.display = 'none'; return; }
      const cells = [...head.querySelectorAll('th,td')];
      const widths = cells.map(cell => cell.getBoundingClientRect().width);
      const signature = head.outerHTML + widths.join(',') + table.className + document.documentElement.className;
      if (signature !== entry.signature) {
        entry.signature = signature;
        const copy = document.createElement('table');
        copy.className = table.className;
        copy.style.borderCollapse = getComputedStyle(table).borderCollapse;
        copy.style.tableLayout = 'fixed';
        Object.assign(copy.style, {position:'absolute',left:'0',top:'0',margin:'0'});
        const copyHead = head.cloneNode(true);
        copy.append(copyHead);
        copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
        copy.querySelectorAll('a,button,input,select,[tabindex]').forEach(node => node.setAttribute('tabindex','-1'));
        [...copyHead.querySelectorAll('th,td')].forEach((cell,i) => {
          const style = getComputedStyle(cells[i]);
          for (const property of ['padding','font','line-height','letter-spacing','color','background-color','border','text-align','vertical-align','white-space']) cell.style.setProperty(property, style.getPropertyValue(property));
          Object.assign(cell.style, {boxSizing:'border-box',width:widths[i]+'px',minWidth:widths[i]+'px',maxWidth:widths[i]+'px',position:'static'});
        });
        overlay.replaceChildren(copy);
      }
      Object.assign(overlay.style, {display:'block',top:top+'px',left:left+'px',width:(right-left)+'px',height:headRect.height+'px',background:document.documentElement.classList.contains('dark')?'#1e293b':'#f1f5f9'});
      const copy = overlay.firstElementChild;
      copy.style.width = rect.width+'px';
      copy.style.transform = `translateX(${rect.left-left}px)`;
    });
  }
  function start() {
    observer?.observe(document.querySelector('[data-workspace-header]') || document.body);
    const mutationObserver = new MutationObserver(records => {
      if (records.some(record => !(record.target instanceof Element ? record.target : record.target.parentElement)?.closest('[data-report-sticky-header]'))) schedule();
    });
    mutationObserver.observe(document.body, {childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','aria-sort','hidden','data-mobile-report-card','data-report-scroll-pane']});
    schedule();
  }
  window.addEventListener('scroll', schedule, {passive:true,capture:true});
  window.addEventListener('resize', schedule, {passive:true});
  window.addEventListener('beforeprint', () => entries.forEach(entry => { entry.overlay.style.display='none'; }));
  window.addEventListener('afterprint', schedule);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});
  else start();
})();
