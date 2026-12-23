// Lo que la app recuerda en este navegador: el último formulario, las cajas
// guardadas y los valores del último cupón. Todo lo que se lee se trata como
// dato ajeno: se valida campo por campo y lo que no cuadra se ignora.

const KEYS = {
  form: 'boxmaker.form', designs: 'boxmaker.designs', coupons: 'boxmaker.coupons',
};
const MAX_DESIGNS = 50;
const MAX_NAME = 60;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// localStorage puede faltar, estar bloqueado o lleno: nada de eso debe tumbar la app.
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

// { nombre del campo: texto o booleano } de todos los campos con nombre.
export function captureForm(form) {
  const state = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') state[el.name] = el.checked;
    else if (el.type !== 'radio' || el.checked) state[el.name] = el.value;
  }
  return state;
}

export function applyForm(form, state) {
  if (!isObject(state)) return;
  for (const el of form.elements) {
    if (!el.name || !Object.hasOwn(state, el.name)) continue;
    const value = state[el.name];
    if (el.type === 'checkbox') {
      if (typeof value === 'boolean') el.checked = value;
    } else if (el.type === 'radio') {
      if (el.value === value) el.checked = true;
    } else if (el.tagName === 'SELECT') {
      if ([...el.options].some((o) => o.value === value)) el.value = value;
    } else if (el.type === 'number' && typeof value === 'string' && value.trim() !== '') {
      const number = Number(value);
      // Un número fuera de rango se restaura igual: la validación lo explica en
      // pantalla, que es mejor que cambiarlo por otro sin avisar.
      if (Number.isFinite(number)) el.value = String(number);
    }
  }
}

export const loadForm = () => read(KEYS.form);
export const saveForm = (state) => write(KEYS.form, state);

export function loadDesigns() {
  const list = read(KEYS.designs);
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => isObject(d) && typeof d.name === 'string' && d.name.trim() !== '' && isObject(d.state))
    .map((d) => ({ name: d.name.slice(0, MAX_NAME), state: d.state }))
    .slice(0, MAX_DESIGNS);
}

// Devuelve un mensaje de error, o null si se guardó.
export function saveDesign(name, state) {
  const designs = loadDesigns();
  const at = designs.findIndex((d) => d.name === name);
  if (at >= 0) designs[at] = { name, state };
  else if (designs.length >= MAX_DESIGNS) return `Ya hay ${MAX_DESIGNS} cajas guardadas: borra alguna primero.`;
  else designs.push({ name, state });
  return write(KEYS.designs, designs) ? null : 'El navegador no dejó guardar la caja.';
}

export const deleteDesign = (name) => (
  write(KEYS.designs, loadDesigns().filter((d) => d.name !== name))
);

// El cupón que se DESCARGÓ, no el que saldría ahora: el ya cortado no cambia
// aunque cambie el formulario. Guarda su grosor porque sólo vale para ese material.
export function loadCoupon(kind) {
  const all = read(KEYS.coupons);
  const saved = isObject(all) && Object.hasOwn(all, kind) ? all[kind] : null;
  const isValue = (v) => Number.isFinite(v) && v >= 0;
  if (!isObject(saved) || !isValue(saved.thickness) || !Array.isArray(saved.values)) return null;
  if (saved.values.length === 0 || saved.values.length > 8 || !saved.values.every(isValue)) return null;
  return { thickness: saved.thickness, values: saved.values };
}
export function saveCoupon(kind, coupon) {
  const all = read(KEYS.coupons);
  write(KEYS.coupons, { ...(isObject(all) ? all : {}), [kind]: coupon });
}
