/**
 * Script de captura para sites externos (via Favorito/Console) ou modo embutido (proxy iframe).
 */

export function getRecorderScript(serverUrl, proxyMode = false) {
  const origin = serverUrl || (typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5173')

  return `(function() {
  if (window.__CY_RECORDER_ACTIVE__) {
    if (!${proxyMode}) alert('O gravador já está ativo nesta página.');
    return;
  }
  window.__CY_RECORDER_ACTIVE__ = true;

  const SERVER = '${origin}';
  const PROXY_MODE = ${proxyMode};
  const steps = [];
  let isPaused = false;
  let isAssertMode = false;
  let lastPath = window.location.pathname + window.location.search;

  const style = document.createElement('style');
  style.textContent = \`
    .cy-rec-hover { outline: 2px solid #10b981 !important; outline-offset: 2px !important; cursor: crosshair !important; }
    .cy-rec-assert { outline: 2px dashed #f59e0b !important; outline-offset: 2px !important; cursor: help !important; }
  \`;
  document.head.appendChild(style);

  const bar = document.createElement('div');
  bar.id = 'cy-recorder-bar';
  bar.style.cssText = \`
    position: fixed; bottom: 14px; right: 14px; z-index: 2147483647;
    background: #090d16; color: #f8fafc; border: 1px solid #10b981;
    border-radius: 10px; padding: 8px 12px;
    box-shadow: 0 10px 25px rgba(0,0,0,0.6);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px; display: flex; align-items: center; gap: 8px;
  \`;

  bar.innerHTML = \`
    <span id="cy-rec-dot" style="width:8px;height:8px;border-radius:50%;background:#ef4444;display:inline-block;"></span>
    <span id="cy-rec-count" style="font-weight:600;color:#10b981;">0</span>
    <button id="cy-rec-pause" style="background:#1e293b;color:#f8fafc;border:1px solid #334155;padding:3px 8px;border-radius:5px;cursor:pointer;font-size:11px;">Pausar</button>
    <button id="cy-rec-assert" style="background:#1e293b;color:#fbbf24;border:1px solid #334155;padding:3px 8px;border-radius:5px;cursor:pointer;font-size:11px;">Validar</button>
    <button id="cy-rec-copy" style="background:#1e293b;color:#94a3b8;border:1px solid #334155;padding:3px 8px;border-radius:5px;cursor:pointer;font-size:11px;display:none;">Copiar</button>
    <button id="cy-rec-close" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:13px;padding:0 2px;">✕</button>
  \`;
  document.body.appendChild(bar);

  const tooltip = document.createElement('div');
  tooltip.style.cssText = \`
    position:fixed;z-index:2147483647;background:#020617;color:#34d399;
    border:1px solid #10b981;padding:2px 6px;border-radius:4px;
    font-size:11px;font-family:monospace;pointer-events:none;display:none;
  \`;
  document.body.appendChild(tooltip);

  if (!PROXY_MODE) {
    fetch(SERVER + '/api/ping', { mode: 'cors' })
      .then(r => { if (!r.ok) showFallbackCopy(); })
      .catch(() => showFallbackCopy());
  }

  function showFallbackCopy() {
    const copyBtn = document.getElementById('cy-rec-copy');
    if (copyBtn) copyBtn.style.display = 'inline-block';
  }

  function getSelector(el) {
    if (!el || el === document.body || el === document.documentElement) {
      return { selector: 'body', name: 'Página' };
    }
    const tag = el.tagName.toLowerCase();
    const dataCy = el.getAttribute('data-cy');
    if (dataCy) return { selector: \`[data-cy="\${dataCy}"]\`, name: \`[\${dataCy}]\` };

    const testId = el.getAttribute('data-testid') || el.getAttribute('data-test');
    if (testId) {
      const attr = el.hasAttribute('data-testid') ? 'data-testid' : 'data-test';
      return { selector: \`[\${attr}="\${testId}"]\`, name: \`[\${testId}]\` };
    }

    if (el.id && !/^[0-9]/.test(el.id) && !el.id.includes(':') && el.id.length < 45) {
      return { selector: \`#\${el.id}\`, name: \`#\${el.id}\` };
    }

    const name = el.getAttribute('name');
    if (name) return { selector: \`\${tag}[name="\${name}"]\`, name: \`Campo "\${name}"\` };

    const placeholder = el.getAttribute('placeholder');
    if (placeholder) return { selector: \`\${tag}[placeholder="\${placeholder}"]\`, name: \`Campo "\${placeholder}"\` };

    const aria = el.getAttribute('aria-label');
    if (aria) return { selector: \`\${tag}[aria-label="\${aria}"]\`, name: \`"\${aria}"\` };

    const text = (el.textContent || '').trim().replace(/\\s+/g, ' ');
    if (['button', 'a', 'label', 'span', 'li'].includes(tag) && text && text.length < 36) {
      const safeText = text.replace(/"/g, '\\\\"');
      return {
        selector: \`contains('\${tag}', "\${safeText}")\`,
        name: \`\${tag === 'button' ? 'Botão' : tag === 'a' ? 'Link' : 'Texto'} "\${text}"\`
      };
    }

    if (el.className && typeof el.className === 'string') {
      const cls = el.className.split(/\\s+/).find(c => c && !c.includes(':') && !c.includes('/') && !c.includes('[') && c.length < 28);
      if (cls) return { selector: \`\${tag}.\${cls}\`, name: \`\${tag}.\${cls}\` };
    }

    return { selector: tag, name: \`<\${tag}>\` };
  }

  function sendStep(step) {
    steps.push(step);
    document.getElementById('cy-rec-count').textContent = String(steps.length);

    if (PROXY_MODE && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'CY_PROXY_STEP', step }, SERVER);
      return;
    }

    fetch(SERVER + '/api/step', {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step })
    }).then(r => { if (!r.ok) showFallbackCopy(); }).catch(() => showFallbackCopy());
  }

  function checkRouteChange() {
    const current = window.location.pathname + window.location.search;
    if (current !== lastPath) {
      lastPath = current;
      sendStep({
        id: 'step_' + Date.now() + '_url',
        type: 'ASSERT_URL',
        selector: 'url',
        componentName: 'URL atual',
        value: current,
        expected: current
      });
    }
  }

  let hovered = null;
  function onMouseOver(e) {
    if (bar.contains(e.target) || tooltip.contains(e.target) || isPaused) return;
    if (hovered) hovered.classList.remove('cy-rec-hover', 'cy-rec-assert');
    hovered = e.target;
    hovered.classList.add(isAssertMode ? 'cy-rec-assert' : 'cy-rec-hover');
    const { selector } = getSelector(hovered);
    tooltip.textContent = (isAssertMode ? 'Validar: ' : '') + selector;
    tooltip.style.display = 'block';
    tooltip.style.left = Math.min(e.clientX + 12, window.innerWidth - 220) + 'px';
    tooltip.style.top = Math.min(e.clientY + 16, window.innerHeight - 30) + 'px';
  }

  function onMouseOut() {
    if (hovered) hovered.classList.remove('cy-rec-hover', 'cy-rec-assert');
    tooltip.style.display = 'none';
  }

  function onClick(e) {
    if (bar.contains(e.target) || tooltip.contains(e.target) || isPaused) return;
    const el = e.target;
    const { selector, name } = getSelector(el);

    if (isAssertMode) {
      e.preventDefault();
      e.stopPropagation();
      const txt = (el.textContent || '').trim().replace(/\\s+/g, ' ');
      sendStep({
        id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: txt && txt.length < 120 ? 'ASSERT_TEXT' : 'ASSERT_VISIBLE',
        selector,
        componentName: name,
        value: txt || '',
        expected: txt || ''
      });
      isAssertMode = false;
      const btn = document.getElementById('cy-rec-assert');
      btn.style.background = '#1e293b';
      btn.textContent = 'Validar';
      return;
    }

    const tag = el.tagName.toLowerCase();
    const inputType = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'input' && !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(inputType)) return;
    if (tag === 'textarea' || tag === 'select') return;
    if (tag === 'input' && ['checkbox', 'radio'].includes(inputType)) {
      sendStep({
        id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: el.checked ? 'CHECK' : 'UNCHECK',
        selector,
        componentName: name,
        value: el.value || ''
      });
      return;
    }

    sendStep({
      id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: 'CLICK',
      selector,
      componentName: name,
      value: ''
    });

    // Mantém cliques em links dentro do proxy quando aberto no app
    const link = el.closest ? el.closest('a[href]') : null;
    if (PROXY_MODE && link && link.href && /^https?:/i.test(link.href) && link.target !== '_blank') {
      e.preventDefault();
      window.location.href = SERVER + '/proxy?url=' + encodeURIComponent(link.href);
      return;
    }

    setTimeout(checkRouteChange, 350);
  }

  const inputTimers = new WeakMap();
  function onInput(e) {
    const el = e.target;
    if (bar.contains(el) || isPaused) return;
    const tag = el.tagName.toLowerCase();
    const inputType = (el.getAttribute('type') || '').toLowerCase();
    if (tag === 'select' || (tag === 'input' && ['checkbox', 'radio', 'button', 'submit'].includes(inputType))) return;

    clearTimeout(inputTimers.get(el));
    inputTimers.set(el, setTimeout(() => {
      const { selector, name } = getSelector(el);
      sendStep({
        id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: 'TYPE',
        selector,
        componentName: name,
        value: el.value || ''
      });
    }, 650));
  }

  function onChange(e) {
    const el = e.target;
    if (bar.contains(el) || isPaused) return;
    if (el.tagName.toLowerCase() === 'select') {
      const { selector, name } = getSelector(el);
      const selectedText = el.options?.[el.selectedIndex]?.text || el.value;
      sendStep({
        id: 'step_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        type: 'SELECT',
        selector,
        componentName: name,
        value: selectedText
      });
    }
  }

  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('mouseout', onMouseOut, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onChange, true);

  document.getElementById('cy-rec-pause').addEventListener('click', function() {
    isPaused = !isPaused;
    this.textContent = isPaused ? 'Retomar' : 'Pausar';
    document.getElementById('cy-rec-dot').style.background = isPaused ? '#64748b' : '#ef4444';
  });

  document.getElementById('cy-rec-assert').addEventListener('click', function() {
    isAssertMode = !isAssertMode;
    this.style.background = isAssertMode ? '#b45309' : '#1e293b';
    this.textContent = isAssertMode ? 'Clique no item' : 'Validar';
  });

  document.getElementById('cy-rec-copy').addEventListener('click', function() {
    navigator.clipboard.writeText(JSON.stringify(steps, null, 2));
    this.textContent = 'Copiado!';
    setTimeout(() => { this.textContent = 'Copiar'; }, 1500);
  });

  document.getElementById('cy-rec-close').addEventListener('click', function() {
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('mouseout', onMouseOut, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('input', onInput, true);
    document.removeEventListener('change', onChange, true);
    bar.remove();
    tooltip.remove();
    style.remove();
    window.__CY_RECORDER_ACTIVE__ = false;
  });

  const currentHref = PROXY_MODE ? (new URLSearchParams(window.location.search).get('url') || window.location.href) : window.location.href;
  sendStep({
    id: 'step_' + Date.now() + '_visit',
    type: 'VISIT',
    selector: 'url',
    componentName: 'Página',
    value: currentHref
  });
})();`
}

export function getBookmarkletHref(serverUrl) {
  return `javascript:${encodeURIComponent(getRecorderScript(serverUrl, false))}`
}
