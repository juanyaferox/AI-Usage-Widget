// Plantillas HTML del widget, la píldora compacta y el panel de la bandeja,
// portadas del configurador aprobado. Funciones puras: (vista, ajustes, contexto) -> HTML.
import { THEMES, FONTS, ICONS, colorFor, fmtRel, fmtAbs, fmtAgo, hasCritical } from './core.js';

const SVGI = {
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
  pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
  shrink: '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/>',
  expand: '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  win: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 8h20"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

export const ic = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${SVGI[name]}</svg>`;

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s || '').replace(/[&<>"']/g, c => ESC[c]);

export const theme = S => THEMES[S.theme];

/** SVG interior del icono elegido, con primer plano legible en el tema actual. */
export function iconMarkup(S, light = S.theme === 'claro') {
  const fg = light ? '#1b1b22' : '#f2f2f5';
  const track = light ? 'rgba(0,0,0,.15)' : 'rgba(255,255,255,.18)';
  return ICONS[S.icon].svg(S.colors, fg, track);
}

/** Radio que pide el diseño para cada ventana. */
export function designedRadius(S, kind) {
  if (kind === 'compact') return Math.max(S.radius, S.compactSize / 2 + 8);
  if (kind === 'tray') return Math.min(S.radius, 12);
  return S.radius;
}

/** Radios que sabe recortar Windows 11 (sin redondeo, pequeño o normal). */
export const dwmRadius = r => (r === 0 ? 0 : r <= 6 ? 4 : 8);

/** Radio de esquina de la ventana nativa para un panel. */
export const windowRadius = (S, kind) => dwmRadius(designedRadius(S, kind));

/* Con acrílico nativo, Windows recorta la ventana y su desenfoque: el panel debe coincidir. */
const cssRadius = (S, ctx, kind) => (ctx.native && S.blur ? dwmRadius(designedRadius(S, kind)) : designedRadius(S, kind));

const fmtPct = (p, S) => Math.round(p) + (S.pctSymbol ? '%' : '');

/* Giro del arco (círculo desde arriba o 270° abierto abajo) y espejo para el sentido antihorario. */
function ringTransform(size, S) {
  const cx = size / 2, rot = Number(S.arc) === 360 ? -90 : 135;
  const mirror = S.dir === 'antihorario' ? `translate(${size} 0) scale(-1 1) ` : '';
  return `${mirror}rotate(${rot} ${cx} ${cx})`;
}

/* Texto del centro: porcentaje, porcentaje + "libre", o nada. */
function ringLabel(p, size, S, o) {
  const center = o.center || S.center;
  if (center === 'none') return '';
  const t = theme(S);
  const fs = o.fs || size * S.pctScale / 100, fw = o.fw || S.pctWeight;
  const font = S.monoNums ? FONTS.mono : 'inherit';
  const num = y => `<text x="50%" y="${y}" text-anchor="middle" dominant-baseline="central" fill="${t.text}" font-size="${fs}" font-weight="${fw}" style="font-family:${font}">${fmtPct(p, S)}</text>`;
  if (center === 'pct') return num('50%');
  return num(Number(S.arc) === 270 ? '46%' : '44%') +
    `<text x="50%" y="64%" text-anchor="middle" dominant-baseline="central" fill="${t.muted}" font-size="${Math.max(8, size * 0.12)}">libre</text>`;
}

/** Donut: lleno al 100 % de cuota disponible, se vacía a medida que baja. */
export function ring(p, base, size, sw, S, o = {}) {
  const t = theme(S), r = (size - sw) / 2, C = 2 * Math.PI * r;
  const arcLen = C * Number(S.arc) / 360, fill = arcLen * p / 100;
  const col = colorFor(p, base, S), cx = size / 2, tr = ringTransform(size, S);
  const glow = S.glow ? `filter:drop-shadow(0 0 ${Math.max(2, sw * 0.6)}px ${col});` : '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;overflow:visible" role="img" aria-label="${Math.round(p)} % disponible">
    <circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="rgba(${t.trackBase},${S.trackOp / 100})" stroke-width="${sw}" stroke-linecap="${S.cap}" stroke-dasharray="${arcLen} ${C}" transform="${tr}"/>
    ${Math.round(p) > 0 ? `<circle cx="${cx}" cy="${cx}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="${S.cap}" stroke-dasharray="${fill} ${C}" transform="${tr}" class="ring" style="${glow}"/>` : ''}
    ${ringLabel(p, size, S, o)}</svg>`;
}

/**
 * Estilo del panel. En las ventanas reales (`native`) la sombra y el desenfoque
 * los pone Windows (DWM); en la vista previa de Ajustes se simulan con CSS.
 */
export function panelStyle(S, radius = S.radius, native = false) {
  const t = theme(S), [r, g, b] = t.bg;
  const blur = !native && S.blur ? 'backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);' : '';
  const shadow = !native && S.shadow ? 'box-shadow:0 12px 40px rgba(0,0,0,.35);' : '';
  return `background:rgba(${r},${g},${b},${S.opacity / 100});${blur}border:1px solid ${t.border};border-radius:${radius}px;color:${t.text};font-family:${FONTS[S.font]};${shadow}`;
}

function cellStyle(S) {
  const t = theme(S), rad = Math.max(4, S.radius - 4);
  if (S.cellStyle === 'relleno') return `background:${t.cell};border-radius:${rad}px;`;
  if (S.cellStyle === 'borde') return `border:1px solid ${t.border};border-radius:${rad}px;`;
  return '';
}

function resetHTML(i, S, now, align = 'center') {
  if (S.reset === 'none' || !i.resetsAt) return '';
  const t = theme(S), clk = S.clockIcon ? ic('clock', 'ico ico-sm') : '';
  const j = align === 'center' ? 'justify-center' : 'justify-start';
  const rel = fmtRel(i.resetsAt, now), abs = fmtAbs(i.resetsAt, now);
  const line = txt => `<div class="w-full flex items-center ${j} gap-1 min-w-0" style="color:${t.muted};font-size:${S.labelSize - 1}px">${clk}<span class="truncate">${esc(txt)}</span></div>`;
  if (S.reset === 'rel') return line(rel);
  if (S.reset === 'abs') return line(abs);
  return line(rel) + `<div class="w-full truncate ${align === 'center' ? 'text-center' : ''}" style="color:${t.muted};font-size:${S.labelSize - 2}px;opacity:.8">${esc(abs)}</div>`;
}

function cell(i, s, S, now, sizeOverride) {
  const base = S.colors[s.colorKey], size = sizeOverride || S.ringSize;
  const label = S.layout === 'mosaic3' ? `${i.short} · ${i.label}` : i.label;
  if (S.cellOrient === 'horizontal') {
    return `<div class="flex items-center gap-2 min-w-0 p-2" style="${cellStyle(S)}">${ring(i.pct, base, size, S.ringStroke, S)}
      <div class="min-w-0 flex-1"><div class="truncate font-medium" style="font-size:${S.labelSize}px">${esc(label)}</div>${resetHTML(i, S, now, 'left')}</div></div>`;
  }
  return `<div class="flex flex-col items-center text-center min-w-0 px-2 py-3" style="${cellStyle(S)}">${ring(i.pct, base, size, S.ringStroke, S)}
    <div class="w-full truncate font-medium mt-2" style="font-size:${S.labelSize}px">${esc(label)}</div>
    <div class="w-full mt-0.5">${resetHTML(i, S, now)}</div></div>`;
}

/** Aviso de error de un proveedor: icono + texto que se ajusta dentro de la tarjeta. */
function errorRow(s, S) {
  if (!s.error) return '';
  const t = theme(S);
  const text = s.stale ? `Sin actualizar: ${s.error}` : s.error;
  return `<div class="flex items-start gap-1.5 min-w-0 msg" style="color:${s.stale ? t.muted : S.warnColor};font-size:${S.labelSize - 1}px" title="${esc(s.error)}">${ic('alert', 'ico ico-sm mt-px')}<span class="clamp2">${esc(text)}</span></div>`;
}

const btn = (S, name, action, title, active = false, extra = '') => {
  const t = theme(S);
  const style = active ? `color:${t.text};background:${t.btnHover}` : `color:${t.muted}`;
  return `<button class="wbtn ${extra}" data-action="${action}" title="${title}" style="${style}">${ic(name)}</button>`;
};

function header(S, ctx) {
  const t = theme(S);
  const ago = ctx.fetchedAt ? fmtAgo(ctx.fetchedAt, ctx.now) : '';
  const warn = ctx.error ? `<span class="wbtn" title="${esc(ctx.error)}" style="color:${S.warnColor}">${ic('alert')}</span>` : '';
  const buttons = S.showButtons
    ? btn(S, 'refresh', 'refresh', 'Actualizar ahora', false, ctx.fetching ? 'spin' : '') +
      btn(S, 'pin', 'pin', S.pinned ? 'Dejar de fijar' : 'Fijar siempre visible', S.pinned) +
      btn(S, 'shrink', 'compact', 'Modo compacto') +
      btn(S, 'gear', 'settings', 'Ajustes')
    : '';
  return `<div class="flex items-center justify-between mb-3 gap-2">
      <div class="flex items-center gap-2 min-w-0">${S.showLogo ? `<svg width="18" height="18" viewBox="0 0 24 24" style="flex-shrink:0">${iconMarkup(S)}</svg>` : ''}<span class="font-semibold truncate" style="font-size:${S.titleSize}px">${esc(S.title)}</span></div>
      <div class="flex items-center gap-1 shrink-0">${warn}${S.showUpdated && ago ? `<span class="mr-1 whitespace-nowrap" style="color:${t.muted};font-size:11px">${ago}</span>` : ''}${buttons}</div>
    </div>`;
}

function emptyState(S, ctx) {
  const t = theme(S);
  const msg = ctx.error ? esc(ctx.error) : 'Consultando cuotas…';
  return `<div class="py-6 text-center msg" style="color:${ctx.error ? S.warnColor : t.muted};font-size:${S.labelSize}px">${msg}</div>`;
}

/* Al cambiar de suscripción: su nombre o, sin nombres, una línea separadora. */
function groupDivider(s, lastG, S) {
  const t = theme(S);
  if (s.g === lastG) return '';
  if (S.groupHeaders) {
    return `<div class="${lastG ? 'pt-3' : ''}" style="${lastG ? `border-top:1px solid ${t.border};` : ''}"><span class="font-semibold" style="font-size:${S.titleSize}px">${esc(s.g)}</span></div>`;
  }
  return lastG ? `<div style="border-top:1px solid ${t.border}"></div>` : '';
}

function grid2Section(s, S, now) {
  const t = theme(S);
  const sub = S.groupHeaders && s.sub ? `<div class="mb-1.5 truncate" style="color:${t.muted};font-size:${S.labelSize}px">${esc(s.sub)}</div>` : '';
  const items = s.items.length ? `<div class="grid grid-cols-2" style="gap:${S.gap}px">${s.items.map(i => cell(i, s, S, now)).join('')}</div>` : '';
  return `<div class="space-y-1.5">${sub}${errorRow(s, S)}${items}</div>`;
}

function bodyGrid2(view, S, now) {
  return view.map((s, i) => groupDivider(s, i ? view[i - 1].g : '', S) + grid2Section(s, S, now)).join('');
}

function bodyMosaic3(view, S, now) {
  const sz = Math.min(S.ringSize, Math.floor((S.width - 32 - S.gap * 2) / 3) - 16);
  const cells = view.flatMap(s => s.items.map(i => cell(i, s, S, now, sz))).join('');
  const errors = view.map(s => errorRow(s, S)).join('');
  return `${errors}<div class="grid grid-cols-3" style="gap:${S.gap}px">${cells}</div>`;
}

function bodyRows(view, S, now) {
  const t = theme(S), sz = Math.min(S.ringSize, 52);
  return view.map((s, idx) => `<div class="${idx ? 'pt-3' : ''}" style="${idx ? `border-top:1px solid ${t.border};` : ''}">
    <div class="flex items-center gap-3 min-w-0">
      <div class="min-w-0 flex-1">${S.groupHeaders ? `<div class="font-semibold truncate" style="font-size:${S.titleSize}px">${esc(s.g)}</div>${s.sub ? `<div class="truncate" style="color:${t.muted};font-size:${S.labelSize}px">${esc(s.sub)}</div>` : ''}` : ''}</div>
      ${s.items.map(i => `<div class="flex flex-col items-center shrink-0 text-center py-2" style="width:84px;${cellStyle(S)}">${ring(i.pct, S.colors[s.colorKey], sz, Math.min(S.ringStroke, 8), S)}
        <div class="w-full truncate mt-1 px-1" style="font-size:${S.labelSize - 1}px">${esc(i.label)}</div><div class="w-full px-1">${S.reset === 'none' || !i.resetsAt ? '' : `<div class="truncate" style="color:${t.muted};font-size:${S.labelSize - 2}px">${esc(S.reset === 'abs' ? fmtAbs(i.resetsAt, now) : fmtRel(i.resetsAt, now))}</div>`}</div></div>`).join('')}
    </div>${errorRow(s, S)}</div>`).join('');
}

const BODIES = { grid2: bodyGrid2, mosaic3: bodyMosaic3, rows: bodyRows };

/** Widget de escritorio completo. */
export function widgetHTML(view, S, ctx) {
  const body = view.length ? BODIES[S.layout](view, S, ctx.now) : emptyState(S, ctx);
  return `<div class="panel p-4 overflow-hidden" data-drag style="${panelStyle(S, cssRadius(S, ctx, 'widget'), ctx.native)};width:${S.width}px">
    ${header(S, ctx)}
    <div class="space-y-3">${body}</div></div>`;
}

/** Nombre visible de un grupo de cuotas: el proveedor y, si lo tiene, su grupo. */
const sourceLabel = s => (s.sub ? `${s.g} · ${s.sub}` : s.g);

/** Píldora compacta: por grupo, sus anillos y debajo una leyenda con el origen y su punto de color. */
export function compactHTML(view, S, ctx) {
  const t = theme(S), cs = S.compactSize;
  const groups = view.filter(s => s.items.length);
  const column = (s, i) => `<div class="flex flex-col items-center shrink-0" style="width:${cs + 8}px" title="${esc(`${sourceLabel(s)} · ${i.label}: ${Math.round(i.pct)} %`)}">${ring(i.pct, S.colors[s.colorKey], cs, Math.max(2, Math.round(cs / 9)), S, { center: 'pct', fs: S.compactFont, fw: S.compactWeight })}
        ${S.compactLabels ? `<span class="mt-1 leading-none whitespace-nowrap" style="color:${t.muted};font-size:10px">${esc(i.mini)}</span>` : ''}</div>`;
  const caption = s => `<span class="mt-1 flex items-center gap-1 leading-none whitespace-nowrap font-medium" style="color:${t.muted};font-size:10px"><i class="shrink-0" style="width:5px;height:5px;border-radius:50%;background:${S.colors[s.colorKey]}"></i>${esc(sourceLabel(s))}</span>`;
  const group = s => `<div class="flex flex-col items-center shrink-0">
      <div class="flex items-center gap-2">${s.items.map(i => column(s, i)).join('')}</div>
      ${caption(s)}
    </div>`;
  const rings = groups.map((s, gi) =>
    (gi && S.compactSeparators ? `<span class="shrink-0" style="align-self:flex-start;width:1px;height:${cs}px;background:${t.border}"></span>` : '') +
    group(s)).join('');
  const content = rings || `<span class="px-2 whitespace-nowrap" style="color:${t.muted};font-size:12px">${ctx.error ? 'Sin datos' : 'Consultando…'}</span>`;
  return `<div class="panel inline-flex items-center gap-2 px-3 py-2" data-drag style="${panelStyle(S, cssRadius(S, ctx, 'compact'), ctx.native)}">${content}
    <button class="wbtn ml-1 shrink-0" data-action="expand" title="Expandir" style="color:${t.muted}">${ic('expand')}</button></div>`;
}

/** Panel desplegable de la bandeja del sistema. */
export function trayHTML(view, S, ctx) {
  const t = theme(S), trs = S.trayRingSize;
  const ago = ctx.fetchedAt ? fmtAgo(ctx.fetchedAt, ctx.now) : '';
  const sections = view.length ? view.map(s => `<div><div class="mb-1 font-semibold truncate" style="font-size:${S.labelSize}px">${esc(s.g)}${s.sub ? ` <span style="color:${t.muted};font-weight:400">· ${esc(s.sub)}</span>` : ''}</div>${errorRow(s, S)}` +
    s.items.map(i => `<div class="flex items-center gap-3 py-1 min-w-0">${ring(i.pct, S.colors[s.colorKey], trs, Math.max(3, Math.round(trs / 7)), S, { center: 'none' })}
        <div class="flex-1 min-w-0"><div class="flex justify-between items-baseline gap-2" style="font-size:${S.labelSize}px"><span class="truncate">${esc(i.label)}</span><b class="tabular-nums shrink-0" style="${S.monoNums ? `font-family:${FONTS.mono}` : ''}">${Math.round(i.pct)} %</b></div>${resetHTML(i, S, ctx.now, 'left')}</div></div>`).join('') + '</div>').join('')
    : emptyState(S, ctx);
  const actions = [['refresh', 'refresh', 'Actualizar'], ['win', 'widget', 'Widget'], ['gear', 'settings', 'Ajustes'], ['power', 'quit', 'Salir']];
  return `<div class="panel overflow-hidden" style="${panelStyle(S, cssRadius(S, ctx, 'tray'), ctx.native)};width:320px">
    <div class="flex items-center justify-between gap-2 px-4 pt-4 pb-2"><span class="font-semibold truncate" style="font-size:${S.titleSize}px">Cuotas disponibles</span>${S.showUpdated && ago ? `<span class="shrink-0" style="color:${t.muted};font-size:11px">${ago}</span>` : ''}</div>
    <div class="px-4 pb-2 space-y-3">${sections}</div>
    <div class="grid grid-cols-4" style="border-top:1px solid ${t.border};color:${t.muted};font-size:11px">${actions.map(([n, a, l]) => `<button class="tray-act flex flex-col items-center gap-1 py-2 ${a === 'refresh' && ctx.fetching ? 'spin' : ''}" data-action="${a}" style="color:inherit">${ic(n)}${l}</button>`).join('')}</div></div>`;
}

/** Icono de la bandeja: el icono elegido, legible sobre la barra, y un punto rojo si hay cuota crítica. */
export function trayIconSvg(S, view, light, size) {
  const badge = S.trayBadge && hasCritical(view, S)
    ? `<circle cx="19" cy="5" r="4.2" fill="#EF4444" stroke="${light ? '#f3f3f3' : '#202020'}" stroke-width="1.4"/>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${iconMarkup(S, light)}${badge}</svg>`;
}
