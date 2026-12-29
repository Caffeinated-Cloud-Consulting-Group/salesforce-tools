const SVG_NS = 'http://www.w3.org/2000/svg';

function mk(paths: readonly string[], cls = 'sfc-ic'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of [
    ['viewBox', '0 0 24 24'],
    ['width', '15'],
    ['height', '15'],
    ['fill', 'none'],
    ['stroke', 'currentColor'],
    ['stroke-width', '2'],
    ['stroke-linecap', 'round'],
    ['stroke-linejoin', 'round'],
    ['aria-hidden', 'true'],
    ['focusable', 'false'],
    ['class', cls],
  ]) {
    svg.setAttribute(k, v);
  }
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

export const icCopy = () =>
  mk([
    'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z',
    'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
  ]);
export const icCheck = () => mk(['M20 6 9 17l-5-5']);
export const icSparkles = () =>
  mk(['M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z']);
export const icRotate = () => mk(['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5']);
export const icShare = () =>
  mk([
    'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7',
    'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7',
  ]);
export const icDownload = () => mk(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3']);
export const icClock = () => mk(['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 6v6l4 2']);
export const icCalendar = () =>
  mk(['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z']);
export const icHash = () => mk(['M4 9h16', 'M4 15h16', 'M10 3 8 21', 'M16 3l-2 18']);
export const icBook = () =>
  mk(['M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z', 'M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z']);
export const icExternal = () =>
  mk(['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6']);
export const icChevron = (cls = 'sfc-ic sfc-chev') => mk(['M6 9l6 6 6-6'], cls);
export const icShield = () => mk(['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z']);
