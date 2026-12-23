// Topes de los parámetros. Pasado cierto tamaño el dibujo tiene millones de
// puntos y congela la pestaña, así que se revisa ANTES de construir la caja.
// Los topes quedan muy por encima de lo que se corta en una láser.

export const MAX_SIZE = 3000; // mm
export const MAX_THICKNESS = 50; // mm
export const MAX_DIVIDERS = 40; // por dirección
export const MIN_TAB = 0.5; // mm
export const MAX_SEGMENTS = 1000; // tramos de espiga en el lado más largo

export function limitErrors({
  length, width, height, thickness, lidThickness, tabWidth, lengthDividers, widthDividers,
}) {
  const errors = [];
  for (const [name, value] of [['largo', length], ['ancho', width], ['alto', height]]) {
    if (value > MAX_SIZE) errors.push(`El ${name} no puede pasar de ${MAX_SIZE} mm.`);
  }
  if (thickness > MAX_THICKNESS || lidThickness > MAX_THICKNESS) {
    errors.push(`El grosor no puede pasar de ${MAX_THICKNESS} mm.`);
  }
  if (tabWidth > 0 && tabWidth < MIN_TAB) {
    errors.push(`El ancho de espiga no puede bajar de ${MIN_TAB} mm: la caja es demasiado chica para ese grosor.`);
  }
  const longest = Math.max(length, width, height);
  if (tabWidth >= MIN_TAB && longest <= MAX_SIZE && longest / tabWidth > MAX_SEGMENTS) {
    errors.push(`Con espigas de ${tabWidth} mm, un lado de ${longest} mm lleva demasiadas: sube el ancho de espiga.`);
  }
  if (lengthDividers > MAX_DIVIDERS || widthDividers > MAX_DIVIDERS) {
    errors.push(`El máximo es ${MAX_DIVIDERS} divisores en cada dirección.`);
  }
  return errors;
}
