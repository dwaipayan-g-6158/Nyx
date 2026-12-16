'use strict';
(() => {
  const el = id => document.getElementById(`nyx-${id}`);
  const select = el('model');
  const status = el('results');
  async function run(action) {
    if (select.disabled) return;
    select.disabled = el('switch').disabled = el('bench').disabled = true;
    status.textContent = action === 'inspect' ? 'Reading device…' : action === 'benchmark' ? 'Timing current model…' : 'Switching…';
    try {
      const data = await window.minicpm.runtime(action);
      if (action === 'inspect') {
        const { cpu, threads, gpu, ram, models } = data;
        el('machine').textContent = `${cpu} · ${threads} threads · ${ram} GB RAM\nGraphics: ${gpu || 'Unavailable'}\n${ram < 12 ? 'Prefer a small quantized model.' : 'Compare response times before choosing a larger model.'}`;
        select.replaceChildren();
        for (const item of models?.items || []) {
          if (![...select.options].some(o => o.value === item.path)) select.add(new Option(item.name, item.path, false, item.path === models.current));
        }
        status.textContent = models?.current_name ? `Active: ${models.current_name}` : 'Start a model in Settings first.';
      } else if (action === 'benchmark') {
        status.textContent = `${data.model} · ${data.device}\n${data.tokens} tokens in ${data.ms} ms · ${data.rate} tokens/s including prompt time`;
      } else status.textContent = `Active: ${data}`;
    } catch (err) {
      status.textContent = err.message;
    } finally {
      select.disabled = el('bench').disabled = false;
      el('switch').disabled = !select.value;
    }
  }
  el('local').ontoggle = () => { if (el('local').open) run('inspect'); };
  el('switch').onclick = () => run(select.value);
  el('bench').onclick = () => run('benchmark');
})();
