import { buildBox, autoTabWidth as simpleTabWidth } from '../boxes/simple-box.js';
import { buildSlidingBox, autoTabWidth as slidingTabWidth } from '../boxes/sliding-box.js';
import {
  buildSlidingSupportBox, autoTabWidth as slidingSupportTabWidth, windowFrameFor,
} from '../boxes/sliding-support-box.js';
import { buildHingedBox, autoTabWidth as hingedTabWidth } from '../boxes/hinged-box.js';
import { buildHingedDoubleBox, autoTabWidth as hingedDoubleTabWidth } from '../boxes/hinged-double-box.js';
import { gripDiameterFor, gripStemSpanFor } from '../boxes/lid-grip.js';
import { buildKerfCoupon, buildHingeCoupon } from '../boxes/coupons.js';
import { renderSheet } from '../render/svg-render.js';
import { svgToString, downloadBlob } from '../render/export.js';
import { sheetToDxf } from '../render/dxf.js';
import { zipFiles } from '../render/zip.js';
import { boundingBox, round } from '../core/geometry.js';
import { limitErrors } from '../core/limits.js';
import { nestPanels } from '../core/nesting.js';
import { occupied, sheetStats } from '../core/sheet-stats.js';
import * as store from './store.js';

const form = document.getElementById('params');
const preview = document.getElementById('preview');
const warningsEl = document.getElementById('warnings');
const summaryEl = document.getElementById('summary');
const downloadBtn = document.getElementById('downloadBtn');
const tabAutoEl = document.getElementById('tabAuto');
const tabWidthEl = document.getElementById('tabWidth');
const slidingFields = document.getElementById('slidingFields');
const lidThicknessEl = document.getElementById('lidThickness');
const lidThicknessAutoEl = document.getElementById('lidThicknessAuto');
const grooveDepthEl = document.getElementById('grooveDepth');
const grooveAutoEl = document.getElementById('grooveAuto');
const grooveField = document.getElementById('grooveField');
const windowFrameField = document.getElementById('windowFrameField');
const windowFrameEl = document.getElementById('windowFrame');
const verticalClearanceField = document.getElementById('verticalClearanceField');
const windowFrameAutoEl = document.getElementById('windowFrameAuto');
const engraveNote = document.getElementById('engraveNote');
const hingedFields = document.getElementById('hingedFields');
const handleFields = document.getElementById('handleFields');
const pegSizeEl = document.getElementById('pegSize');
const pegSizeAutoEl = document.getElementById('pegSizeAuto');
const hingeClearanceEl = document.getElementById('hingeClearance');
const handleWidthEl = document.getElementById('handleWidth');
const handleDepthEl = document.getElementById('handleDepth');
const handleDepthAutoEl = document.getElementById('handleDepthAuto');
const flatFields = document.getElementById('flatFields');
const gripEl = document.getElementById('grip');
const gripFields = document.getElementById('gripFields');
const gripDiameterEl = document.getElementById('gripDiameter');
const gripStemSpanEl = document.getElementById('gripStemSpan');
const gripAutoEl = document.getElementById('gripAuto');
const dividerModeField = document.getElementById('dividerModeField');
const tabPieces = document.getElementById('tabPieces');
const tab3d = document.getElementById('tab3d');
const preview3d = document.getElementById('preview3d');
const reframeBtn = document.getElementById('reframeBtn');
const openControl = document.getElementById('openControl');
const openSlider = document.getElementById('openSlider');
const pngBtn = document.getElementById('pngBtn');
const pieceLabel = document.getElementById('pieceLabel');
const dimsPanel = document.getElementById('dimsPanel');
const bedPresetEl = document.getElementById('bedPreset');
const bedCustom = document.getElementById('bedCustom');
const exportFormatEl = document.getElementById('exportFormat');
const exportLabelsEl = document.getElementById('exportLabels');
const exportError = document.getElementById('exportError');
const pieceList = document.getElementById('pieceList');
const pieceRows = document.getElementById('pieceRows');
const designNameEl = document.getElementById('designName');
const designStatus = document.getElementById('designStatus');
const designList = document.getElementById('designList');

// Cada tipo de tapa trae su generador y su cálculo de espiga automática: el
// tramo de junta más corto no es el mismo en una caja cerrada que en una con
// el frente rebajado. La tapa deslizante tiene dos generadores, uno por
// método de riel.
const BUILDERS = {
  sliding: { build: buildSlidingBox, autoTab: slidingTabWidth },
  slidingSupports: { build: buildSlidingSupportBox, autoTab: slidingSupportTabWidth },
  hinged: { build: buildHingedBox, autoTab: hingedTabWidth },
  hingedDouble: { build: buildHingedDoubleBox, autoTab: hingedDoubleTabWidth },
  default: { build: buildBox, autoTab: simpleTabWidth },
};
const builderKey = ({ lidType, slideMethod }) => (
  lidType === 'sliding' && slideMethod === 'supports' ? 'slidingSupports' : lidType
);
const builderFor = (params) => BUILDERS[builderKey(params)] ?? BUILDERS.default;

// Cupones de calibración: botón para bajarlos y un botón por valor cortado.
const COUPONS = {
  kerf: { build: buildKerfCoupon, target: 'kerf' },
  hinge: { build: buildHingeCoupon, target: 'hingeClearance' },
};

let currentSheets = []; // planchas listas para descargar; vacío si hay errores
// Vista 3D: three.js se carga sólo la primera vez que se abre la pestaña.
let viewer = null;
let viewerLoading = null;
let lastBox = null; // la última caja calculada, también si trae errores
let view3dOpen = false;

function readParams() {
  const number = (id) => parseFloat(document.getElementById(id).value);
  const lidType = form.elements.lidType.value;
  const sliding = lidType === 'sliding';

  // Sólo se ve la explicación de la tapa elegida: las cinco juntas saturaban
  // el formulario.
  for (const help of document.querySelectorAll('[data-lid-help]')) {
    help.hidden = help.dataset.lidHelp !== lidType;
  }
  for (const help of document.querySelectorAll('[data-dim-help]')) {
    help.hidden = help.dataset.dimHelp !== form.elements.dimensionMode.value;
  }

  const params = {
    length: number('length'),
    width: number('width'),
    height: number('height'),
    thickness: number('thickness'),
    kerf: number('kerf'),
    dimensionMode: form.elements.dimensionMode.value,
    lidType,
    tabWidth: number('tabWidth'),
    lengthDividers: number('lengthDividers'),
    widthDividers: number('widthDividers'),
    dividerMode: form.elements.dividerMode.value,
  };

  // El tipo de divisor sólo importa si hay al menos uno.
  const anyDivider = (params.lengthDividers || 0) > 0 || (params.widthDividers || 0) > 0;
  dividerModeField.hidden = !anyDivider;

  slidingFields.hidden = !sliding;

  if (sliding) {
    lidThicknessEl.disabled = lidThicknessAutoEl.checked;
    if (lidThicknessAutoEl.checked) lidThicknessEl.value = params.thickness;
    params.lidThickness = parseFloat(lidThicknessEl.value);
    params.slideClearance = number('slideClearance');

    params.slideMethod = form.elements.slideMethod.value;
    const supports = params.slideMethod === 'supports';
    grooveField.hidden = supports;
    windowFrameField.hidden = !supports;
    // La holgura vertical sólo existe en el método de soportes: con canal
    // grabado, el alto del canal ya lo fija la holgura lateral.
    verticalClearanceField.hidden = !supports;
    if (supports) params.verticalClearance = number('verticalClearance');

    if (supports) {
      params.windowFrameAuto = windowFrameAutoEl.checked;
      windowFrameEl.disabled = windowFrameAutoEl.checked;
      if (windowFrameAutoEl.checked) {
        windowFrameEl.value = round(windowFrameFor({ thickness: params.thickness }), 2);
      }
      params.windowFrame = parseFloat(windowFrameEl.value);
    } else {
      params.grooveDepthAuto = grooveAutoEl.checked;
      grooveDepthEl.disabled = grooveAutoEl.checked;
      if (grooveAutoEl.checked) {
        grooveDepthEl.value = round(Math.min(params.thickness / 2, 6), 2);
      }
      params.grooveDepth = parseFloat(grooveDepthEl.value);
    }
  }

  // La bisagra simple y la doble comparten exactamente los mismos campos
  // (tamaño de espiga, holgura, ancho/profundidad de manija) y las mismas
  // fórmulas por defecto — mismo bloque de campos para las dos.
  const hinged = lidType === 'hinged' || lidType === 'hingedDouble';
  hingedFields.hidden = !hinged;

  if (hinged) {
    pegSizeEl.disabled = pegSizeAutoEl.checked;
    if (pegSizeAutoEl.checked) pegSizeEl.value = round(params.thickness, 2);
    params.pegSize = parseFloat(pegSizeEl.value);
    params.hingeClearance = number('hingeClearance');
  }

  // La manija la llevan la tapa con bisagra (entra en una muesca del frente)
  // y la deslizante (sobresale al aire para poder tirar de ella). Mismos
  // campos y mismos valores por defecto en las dos.
  const handled = hinged || sliding;
  handleFields.hidden = !handled;

  if (handled) {
    params.handleWidth = number('handleWidth');
    handleDepthEl.disabled = handleDepthAutoEl.checked;
    if (handleDepthAutoEl.checked) handleDepthEl.value = round(params.thickness + 5, 1);
    params.handleDepth = parseFloat(handleDepthEl.value);
  }

  const flat = lidType === 'flat';
  flatFields.hidden = !flat;
  if (flat) {
    params.grip = gripEl.checked;
    gripFields.hidden = !params.grip;
    if (params.grip) {
      params.gripAuto = gripAutoEl.checked;
      gripDiameterEl.disabled = gripAutoEl.checked;
      gripStemSpanEl.disabled = gripAutoEl.checked;
      if (gripAutoEl.checked) {
        gripDiameterEl.value = round(gripDiameterFor(params), 2);
        gripStemSpanEl.value = round(gripStemSpanFor(params), 2);
      }
      params.gripDiameter = parseFloat(gripDiameterEl.value);
      params.gripStemSpan = parseFloat(gripStemSpanEl.value);
    }
  }

  tabWidthEl.disabled = tabAutoEl.checked;
  if (tabAutoEl.checked) {
    params.tabWidth = round(builderFor(params).autoTab(params), 1);
    tabWidthEl.value = params.tabWidth;
  }
  return params;
}

// Cómo se reparten las piezas: medida de la cama, separación y giro.
function readSheetOptions() {
  const preset = bedPresetEl.value;
  bedCustom.hidden = preset !== 'custom';
  let bed = null;
  if (preset === 'custom') {
    bed = {
      width: parseFloat(document.getElementById('bedWidth').value),
      height: parseFloat(document.getElementById('bedHeight').value),
    };
  } else if (preset !== 'none') {
    const [width, height] = preset.split('x').map(Number);
    bed = { width, height };
  }
  return {
    bed,
    gap: parseFloat(document.getElementById('sheetGap').value),
    margin: parseFloat(document.getElementById('sheetMargin').value),
    allowRotate: document.getElementById('allowRotate').checked,
  };
}

// Nombre de la pieza elegida en la vista 3D (null = clic en el vacío).
function showPieceName(label) {
  pieceLabel.textContent = label ?? '';
  pieceLabel.hidden = !label;
}

// Medidas interiores y volumen, en la vista 3D. Se oculta si la caja tiene errores.
function showDims(box) {
  if (!box || box.errors.length > 0) {
    dimsPanel.hidden = true;
    return;
  }
  const { length, width, height } = box.inner;
  const liters = round((length * width * height) / 1e6, 2);
  dimsPanel.textContent =
    `Interior ${round(length, 1)} × ${round(width, 1)} × ${round(height, 1)} mm · ${liters} L`;
  dimsPanel.hidden = false;
}

// Nombre del archivo descargado, sin extensión: medidas exteriores, grosor y tipo de tapa.
function exportFileName(box) {
  const { length, width, height } = box.outer;
  const thickness = document.getElementById('thickness').value;
  const SUFFIXES = {
    flat: '-tapaplana',
    sliding: '-deslizante',
    slidingSupports: '-deslizante-soportes',
    hinged: '-bisagra',
    hingedDouble: '-bisagra-doble',
    none: '-sin-tapa',
  };
  const lid = SUFFIXES[builderKey({
    lidType: form.elements.lidType.value,
    slideMethod: form.elements.slideMethod.value,
  })] ?? '';
  return `boxmaker-${round(length, 1)}x${round(width, 1)}x${round(height, 1)}-t${thickness}${lid}`;
}

// Descarga las planchas en el formato elegido. Una sale suelta; varias, en un
// ZIP, porque los navegadores bloquean las descargas en ráfaga.
function downloadSheets(sheets, name, showLabels = exportLabelsEl.checked) {
  const format = exportFormatEl.value;
  const files = sheets.map((sheet, i) => ({
    name: `${name}${sheets.length > 1 ? `-plancha-${i + 1}` : ''}.${format}`,
    data: format === 'dxf'
      ? sheetToDxf(sheet, { showLabels })
      : svgToString(renderSheet(sheet, { showLabels })),
  }));
  if (files.length === 1) {
    const type = format === 'dxf' ? 'application/dxf' : 'image/svg+xml;charset=utf-8';
    downloadBlob(new Blob([files[0].data], { type }), files[0].name);
  } else {
    downloadBlob(new Blob([zipFiles(files)], { type: 'application/zip' }), `${name}.zip`);
  }
}

// Avisos arriba de la vista previa. Sólo se reescriben si cambiaron, para que
// un lector de pantalla no los repita con cada tecla.
let shownMessages = '';
function showMessages(errors, warnings) {
  const key = JSON.stringify([errors, warnings]);
  if (key === shownMessages) return;
  shownMessages = key;
  const lines = (messages, className) => messages.map((message) => {
    const el = document.createElement('div');
    el.className = className;
    el.textContent = message;
    return el;
  });
  // El primer error también va junto al botón: en el teléfono, los avisos de
  // arriba quedan fuera de la vista mientras se llena el formulario.
  exportError.textContent = errors[0] ?? '';
  exportError.hidden = errors.length === 0;
  warningsEl.replaceChildren(...lines(errors, 'error'), ...lines(warnings, 'warning'));
}

const size = ({ width, height }) => `${round(width)} × ${round(height)} mm`;

// En una cama grande, una caja chica se ve diminuta: se muestra sólo la parte
// ocupada, con un botón para ver la plancha completa. El archivo no cambia.
let zoomSheets = true;
function showSheets(sheets) {
  preview.replaceChildren(...sheets.map((sheet, i) => {
    const used = occupied(sheet);
    const caption = document.createElement('figcaption');
    const text = document.createElement('span');
    text.textContent = `Plancha ${i + 1} de ${sheets.length}: ${size(sheet)}. `
      + `Las piezas ocupan ${size({ width: Math.ceil(used.width), height: Math.ceil(used.height) })}.`;
    caption.append(text);

    const svg = renderSheet(sheet);
    let view = sheet;
    if (used.width * used.height < 0.6 * sheet.width * sheet.height) {
      const margin = Math.min(sheet.width - used.width, sheet.height - used.height, 10);
      if (zoomSheets) view = { width: used.width + margin, height: used.height + margin };
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'btn';
      toggle.textContent = zoomSheets ? 'Ver plancha completa' : 'Acercar a las piezas';
      toggle.addEventListener('click', () => {
        zoomSheets = !zoomSheets;
        showSheets(currentSheets);
        preview.querySelectorAll('figure')[i]?.querySelector('button')?.focus();
      });
      caption.append(toggle);
    }
    svg.setAttribute('viewBox', `0 0 ${round(view.width)} ${round(view.height)}`);
    svg.setAttribute('width', `${round(view.width)}mm`);
    svg.setAttribute('height', `${round(view.height)}mm`);
    // Que quepa en pantalla sin perder su proporción.
    svg.style.maxWidth = `min(100%, ${round((70 * view.width) / view.height, 2)}vh)`;
    const figure = document.createElement('figure');
    figure.append(caption, svg);
    return figure;
  }));
}

function showPieceList(sheets) {
  pieceRows.replaceChildren(...sheets.flatMap((sheet, i) => sheet.items.map((item) => {
    const row = document.createElement('tr');
    // Las medidas del dibujo sin girar, para que coincidan con la pieza armada.
    const { width, height } = boundingBox(item.panel.points);
    for (const text of [
      item.panel.label,
      `${round(width, 1)} × ${round(height, 1)}`,
      `${i + 1}${item.rotated ? ' (girada)' : ''}`,
    ]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.appendChild(cell);
    }
    return row;
  })));
}

function showStats(box, params, sheets) {
  const dims = (d) => `${round(d.length, 1)} × ${round(d.width, 1)} × ${round(d.height, 1)} mm`;
  const stats = sheetStats(sheets);
  const rows = [
    ['Exterior', dims(box.outer)
      + (box.realOuterHeight ? ` (alto real con reborde: ${round(box.realOuterHeight, 1)})` : '')],
    ['Interior', dims(box.inner)],
  ];
  const columns = (params.lengthDividers || 0) + 1;
  const lines = (params.widthDividers || 0) + 1;
  if (columns * lines > 1) rows.push(['Compartimentos', `${columns} × ${lines}`]);
  if (sheets.length > 0) {
    const last = occupied(sheets[sheets.length - 1]);
    rows.push(
      ['Planchas', `${sheets.length} (${stats.pieces} piezas)`],
      [sheets.length > 1 ? 'Material en la última plancha' : 'Material necesario', size({
        width: Math.ceil(last.width), height: Math.ceil(last.height),
      })],
      ['Recorrido de corte', `${round(stats.cutLength / 1000, 2)} m`],
    );
  }
  rows.push(['Espigas por junta', `${box.joints.x.tabs} largo · ${box.joints.y.tabs} ancho · ${box.joints.z.tabs} alto`]);
  summaryEl.replaceChildren(...rows.map(([name, value]) => {
    const wrap = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = name;
    dd.textContent = value;
    wrap.append(dt, dd);
    return wrap;
  }));
}

function updateDownloadButton() {
  const format = exportFormatEl.value.toUpperCase();
  const count = currentSheets.length;
  downloadBtn.disabled = count === 0;
  downloadBtn.textContent = count > 1 ? `Descargar ${count} planchas (ZIP con ${format})` : `Descargar ${format}`;
}

function recompute() {
  const params = readParams();
  const sheetOptions = readSheetOptions();

  // Los topes van antes de construir: una caja absurda congelaría la pestaña.
  const limits = limitErrors(params);
  const box = limits.length > 0
    ? { errors: limits, warnings: [], panels: [] }
    : builderFor(params).build(params);
  const valid = box.errors.length === 0;
  lastBox = box;
  // El visor 3D nunca debe congelar la vista de piezas si algo inesperado falla.
  try {
    if (view3dOpen && viewer) viewer.show(box);
  } catch (e) {
    console.error(e);
  }
  showPieceName(null);
  showDims(box);
  pngBtn.disabled = !viewer || !valid;

  // Que una pieza no quepa en la plancha impide cortar, no ver la caja en 3D.
  const nested = valid ? nestPanels(box.panels, sheetOptions) : { sheets: [], errors: [] };
  currentSheets = nested.sheets;
  updateDownloadButton();
  showMessages([...box.errors, ...nested.errors], box.warnings);
  showSheets(currentSheets);
  if (currentSheets.length === 0) preview.textContent = 'Corrige los errores para ver las piezas.';
  showPieceList(currentSheets);
  pieceList.hidden = currentSheets.length === 0;

  // Se guarda al final: un formulario que trabara la página no debe volver al recargar.
  store.saveForm(store.captureForm(form));
  markCouponValues();

  if (!valid) {
    summaryEl.replaceChildren();
    engraveNote.hidden = true;
    return;
  }
  showStats(box, params, currentSheets);

  // Las notas de armado se suman: una caja con soportes y divisores fijos
  // necesita las dos.
  const notes = [];
  if (box.groove) {
    notes.push(
      `Los rectángulos rojos se vacían a ${round(box.groove.depth, 2)} mm de profundidad: ` +
      'no son cortes pasantes. En LightBurn entran en su propia capa por color.',
    );
  } else if (box.supports) {
    notes.push('Pega SUPPORT 1 y 2 por dentro de LEFT y RIGHT, apoyados sobre BOTTOM, antes de cerrar la caja con TOP.');
  }
  if (box.dividerTabs) {
    notes.push('Arma los divisores junto con las paredes: mete sus cejillas en las ranuras y pega sólo paredes y tapas.');
    const key = builderKey(params);
    if (key === 'hinged') notes.push('Monta la tapa al poner LEFT y RIGHT.');
    if (key === 'slidingSupports') notes.push('Pega cada SUPPORT a su lateral usando un divisor de ancho en su ranura como guía.');
  }
  engraveNote.textContent = notes.join(' ');
  engraveNote.hidden = notes.length === 0;
}

// Pestañas "Piezas | 3D".
function selectTab(open3d) {
  view3dOpen = open3d;
  tabPieces.setAttribute('aria-selected', String(!open3d));
  tab3d.setAttribute('aria-selected', String(open3d));
  tabPieces.tabIndex = open3d ? -1 : 0;
  tab3d.tabIndex = open3d ? 0 : -1;
  preview.hidden = open3d;
  preview3d.hidden = !open3d;
  reframeBtn.hidden = !open3d;
  pngBtn.hidden = !open3d;
  openControl.hidden = !open3d;
  if (open3d) open3dView();
}

let loadErrorEl = null;
async function open3dView() {
  loadErrorEl?.remove();
  loadErrorEl = null;
  try {
    if (!viewerLoading) {
      viewerLoading = import('../preview3d/viewer.js').then(({ createViewer }) => {
        viewer = createViewer(preview3d);
        viewer.onPick(showPieceName);
      });
    }
    await viewerLoading;
  } catch (e) {
    viewerLoading = null;
    // El error va en su propio elemento: no se borran las etiquetas del contenedor.
    loadErrorEl = document.createElement('p');
    loadErrorEl.className = 'viewer3d-message';
    loadErrorEl.textContent = 'No se pudo cargar la vista 3D. Recarga la página para intentarlo de nuevo.';
    preview3d.appendChild(loadErrorEl);
    console.error(e);
    return;
  }
  // El visor nuevo arranca cerrado: se le pasa lo que marca el deslizador.
  viewer.setOpen(openSlider.value / 100);
  pngBtn.disabled = !lastBox || lastBox.errors.length > 0;
  if (view3dOpen && lastBox) viewer.show(lastBox);
}

tabPieces.addEventListener('click', () => selectTab(false));
tab3d.addEventListener('click', () => selectTab(true));
// Flechas izquierda/derecha para moverse entre pestañas (patrón ARIA de tabs).
for (const tab of [tabPieces, tab3d]) {
  tab.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const other = tab === tabPieces ? tab3d : tabPieces;
    other.focus();
    selectTab(other === tab3d);
  });
}
reframeBtn.addEventListener('click', () => viewer?.reframe());
pngBtn.addEventListener('click', async () => {
  if (!viewer || !lastBox || lastBox.errors.length > 0) return;
  try {
    const blob = await viewer.toPNG();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exportFileName(lastBox)}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (e) {
    console.error(e);
  }
});
openSlider.addEventListener('input', () => viewer?.setOpen(openSlider.value / 100));

function debounce(fn, delay) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, delay);
  };
}

form.addEventListener('input', debounce(recompute, 150));
form.addEventListener('change', recompute);

form.addEventListener('submit', (e) => e.preventDefault());

downloadBtn.addEventListener('click', () => {
  if (currentSheets.length > 0) downloadSheets(currentSheets, exportFileName(lastBox));
});
// Estos dos viven fuera del formulario: no cambian la caja, sólo el archivo.
for (const el of [exportFormatEl, exportLabelsEl]) {
  el.addEventListener('change', () => {
    updateDownloadButton();
    store.saveForm(store.captureForm(form));
  });
}

function showCouponValues(kind) {
  const coupon = store.loadCoupon(kind);
  const holder = document.getElementById(`${kind}CouponValues`);
  holder.hidden = !coupon;
  if (!coupon) return;
  const title = document.createElement('p');
  title.className = 'help';
  title.textContent = `Último cupón descargado, para material de ${coupon.thickness} mm. ¿Cuántas muescas tiene el que calzó?`;
  holder.replaceChildren(title, ...coupon.values.map((value, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn';
    button.dataset.value = value;
    button.textContent = `${i + 1} → ${value}`;
    button.setAttribute('aria-label', `${i + 1} ${i === 0 ? 'muesca' : 'muescas'}: usar ${value} mm`);
    button.addEventListener('click', () => {
      document.getElementById(COUPONS[kind].target).value = value;
      recompute();
    });
    return button;
  }));
  markCouponValues();
}
// Marca el valor que está puesto en el campo.
function markCouponValues() {
  for (const kind of Object.keys(COUPONS)) {
    const current = parseFloat(document.getElementById(COUPONS[kind].target).value);
    for (const button of document.querySelectorAll(`#${kind}CouponValues button`)) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.value) === current));
    }
  }
}
for (const kind of Object.keys(COUPONS)) {
  document.getElementById(`${kind}CouponBtn`).addEventListener('click', () => {
    const params = readParams();
    const limits = limitErrors(params);
    const coupon = limits.length > 0 ? { errors: limits } : COUPONS[kind].build(params);
    const nested = coupon.errors.length > 0 ? coupon : nestPanels(coupon.panels, readSheetOptions());
    if (nested.errors.length > 0) {
      showMessages(nested.errors, []);
      return;
    }
    const name = { kerf: 'kerf', hinge: 'bisagra' }[kind];
    // Sin nombres: caerían encima de un agujero, y las piezas ya llevan muescas.
    downloadSheets(nested.sheets, `boxmaker-cupon-${name}-t${params.thickness}`, false);
    store.saveCoupon(kind, { thickness: params.thickness, values: coupon.legend.map((entry) => entry.value) });
    showCouponValues(kind);
  });
  showCouponValues(kind);
}

// Cajas guardadas en este navegador.
function showDesigns() {
  designList.replaceChildren(...store.loadDesigns().map(({ name, state }) => {
    const item = document.createElement('li');
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'design-open';
    open.textContent = name;
    open.addEventListener('click', () => {
      // Se parte de los valores iniciales: lo que la caja guardada no traiga
      // no debe heredarse de la que estaba en pantalla.
      form.reset();
      store.applyForm(form, state);
      designNameEl.value = name;
      designStatus.textContent = `Abriste "${name}".`;
      recompute();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-quiet';
    remove.textContent = 'Borrar';
    remove.setAttribute('aria-label', `Borrar ${name}`);
    remove.addEventListener('click', () => {
      if (!window.confirm(`¿Borrar "${name}"? No se puede deshacer.`)) return;
      designStatus.textContent = store.deleteDesign(name)
        ? `Borraste "${name}".`
        : 'El navegador no dejó borrar la caja.';
      showDesigns();
    });
    item.append(open, remove);
    return item;
  }));
}
function saveCurrentDesign() {
  const name = designNameEl.value.trim();
  if (!name) {
    designStatus.textContent = 'Escribe un nombre para guardarla.';
    designNameEl.focus();
    return;
  }
  const exists = store.loadDesigns().some((d) => d.name === name);
  if (exists && !window.confirm(`Ya existe "${name}". ¿Reemplazarla?`)) return;
  designStatus.textContent = store.saveDesign(name, store.captureForm(form)) ?? `Guardaste "${name}".`;
  showDesigns();
}
document.getElementById('saveDesignBtn').addEventListener('click', saveCurrentDesign);
designNameEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  saveCurrentDesign();
});

document.getElementById('resetBtn').addEventListener('click', () => {
  if (!window.confirm('¿Volver todos los campos a sus valores iniciales? Tus cajas guardadas no se borran.')) return;
  form.reset();
  recompute();
});

store.applyForm(form, store.loadForm());
showDesigns();
recompute();
// La vista 3D es la que se abre al entrar.
selectTab(true);
