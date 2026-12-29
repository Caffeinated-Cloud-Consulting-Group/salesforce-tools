import { afterEach, describe, expect, it } from 'vitest';
import '../../src/all';

describe('coexistence and mount lifecycle', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    history.replaceState(null, '', '/');
  });

  it('mounts all three tools together, isolates state, prevents double-mounting, and cleans up on destroy', () => {
    const wrap = document.createElement('div');
    const cronEl = document.createElement('div');
    cronEl.setAttribute('data-sfc-tool', 'cron');
    const idEl = document.createElement('div');
    idEl.setAttribute('data-sfc-tool', 'id');
    const datesEl = document.createElement('div');
    datesEl.setAttribute('data-sfc-tool', 'dates');

    wrap.append(cronEl, idEl, datesEl);
    document.body.appendChild(wrap);

    window.C3GTools!.mountAll(wrap);
    // Calling mountAll a second time must be idempotent
    window.C3GTools!.mountAll(wrap);

    expect(cronEl.querySelectorAll('.sfc-root')).toHaveLength(1);
    expect(idEl.querySelectorAll('.sfc-root')).toHaveLength(1);
    expect(datesEl.querySelectorAll('.sfc-root')).toHaveLength(1);
    expect(document.querySelectorAll('#sfc-styles-core')).toHaveLength(1);

    // Manual mount on an already-mounted element returns the existing instance rather than duplicating DOM
    const cronInst = window.C3GTools!.cron!.mount(cronEl);
    const datesInst = window.C3GTools!.dates!.mount(datesEl);
    const idInst = window.C3GTools!.id!.mount(idEl);

    expect(cronEl.querySelectorAll('.sfc-root')).toHaveLength(1);

    cronInst.setValue('0 0 13 * * ?');
    datesInst.setValue('THIS_QUARTER');
    idInst.setValue('001Ab00000XyZ12');

    expect(cronInst.getValue()).toBe('0 0 13 * * ?');
    expect(datesInst.getValue()).toBe('THIS_QUARTER');
    expect(idInst.getValue()).toBe('001Ab00000XyZ12');

    const qs = new URLSearchParams(window.location.search);
    expect(qs.get('cron.expr')).toBe('0 0 13 * * ?');
    expect(qs.get('dates.literal')).toBe('THIS_QUARTER');
    expect(window.location.search).not.toContain('001Ab00000XyZ12');

    cronInst.destroy();
    datesInst.destroy();
    idInst.destroy();

    expect(cronEl.querySelectorAll('.sfc-root')).toHaveLength(0);
    expect(datesEl.querySelectorAll('.sfc-root')).toHaveLength(0);
    expect(idEl.querySelectorAll('.sfc-root')).toHaveLength(0);
  });
});
