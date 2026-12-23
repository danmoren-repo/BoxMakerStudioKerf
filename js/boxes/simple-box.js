import { panelOutline } from '../core/panel.js';
import { makePose, rectOrigin, slide } from '../core/pose.js';
import {
  gripDiameterFor, gripStemSpanFor, gripGeometry,
  buildTopHole, buildInsertPanel, buildHandlePanels,
  validateGrip, gripWarnings,
} from './lid-grip.js';
import {
  autoTabWidthFromSpans,
  commonWarnings,
  jointSegments,
  KERF_TOO_BIG,
  outerDimensions,
  validateBasics,
  validateTabsVsKerf,
} from './shared.js';
import {
  buildDividerPanels, validateDividers, dividerWarnings, evenPositions,
  planDividerTabs, buildSlotFeatures,
} from './dividers.js';

// Suggested finger width: ~3x material thickness, never under 6 mm, and always
// small enough that the shortest joint still gets at least three segments.
// Grosores que se apilan en el alto y no son espacio útil: fondo y tapa, más
// TOP-INSERT cuando la tapa plana lleva agarradera. Sin tapa, sólo el fondo.
function heightLayers({ lidType, grip }) {
  if (lidType === 'none') return 1;
  return lidType === 'flat' && grip === true ? 3 : 2;
}

function boxDimensions(params) {
  return outerDimensions(params, heightLayers(params) * params.thickness);
}

export function autoTabWidth(params) {
  const { thickness } = params;
  const { Lo, Wo, Ho } = boxDimensions(params);
  const wallHeight = wallHeightFor(Ho, thickness, params.lidType);
  return autoTabWidthFromSpans(
    [wallHeight - 2 * thickness, Lo - 2 * thickness, Wo - 2 * thickness],
    thickness,
  );
}

// Con tapa plana las paredes pierden un grosor: la tapa se apoya encima de su
// canto, así que pared + tapa vuelve a dar el alto exterior pedido.
function wallHeightFor(Ho, thickness, lidType) {
  return lidType === 'flat' ? Ho - thickness : Ho;
}

// A closed six-panel box. The panel spanning a full outer dimension along an
// axis is female on those edges (slots cut inward); the panel that sits inset by
// one thickness on each side is male (tabs reach out into the other's plane).
// Front/Back span X and Z fully, Left/Right are inset in Y, Top/Bottom in both.
export function buildBox(params) {
  const { thickness: t, kerf, tabWidth, lidType = 'finger' } = params;
  const { Lo, Wo, Ho } = boxDimensions(params);
  const flatLid = lidType === 'flat';
  const openTop = lidType === 'none';
  const gripEnabled = flatLid && params.grip === true;
  const gd = gripEnabled ? gripDiameterFor(params) : null;
  const gs = gripEnabled ? gripStemSpanFor(params) : null;
  const lengthDividers = Number.isFinite(params.lengthDividers) ? params.lengthDividers : 0;
  const widthDividers = Number.isFinite(params.widthDividers) ? params.widthDividers : 0;
  const wallHeight = wallHeightFor(Ho, t, lidType);

  const spanX = Lo - 2 * t; // Front/Back <-> Top/Bottom joints
  const spanY = Wo - 2 * t; // Left/Right <-> Top/Bottom joints
  // El dentado vertical arranca por debajo de la tapa y termina por encima de la
  // base, para que las esquinas de Front/Back queden macizas: si llegara hasta el
  // borde, dos escotaduras perpendiculares se tocarían en la esquina y dejarían
  // ahí una lengüeta más fina que el kerf.
  const spanZ = wallHeight - 2 * t; //  Front/Back <-> Left/Right joints
  // Alto de los divisores: del piso a la cara interior de la tapa, o a la de
  // TOP-INSERT cuando hay agarradera (va pegado bajo TOP y ocupa otro grosor).
  // spanZ NO sirve aquí: trae un -t extra que solo existe para dejar
  // maciza la esquina del dentado vertical de la tapa de dedos (ver arriba);
  // con tapa plana el canto superior es liso y ese inset no aplica.
  const innerHeight = Ho - heightLayers(params) * t;
  const dividerHeight = innerHeight;

  const errors = validate({ Lo, Wo, Ho, spanX, spanY, spanZ, t, kerf, tabWidth, flatLid, openTop });
  if (gripEnabled && errors.length === 0) {
    errors.push(...validateGrip({
      t, gd, gs, spanX, spanY,
    }));
  }
  if (errors.length === 0) {
    errors.push(...validateDividers({
      lengthDividers, widthDividers, dividerHeight, t,
    }));
  }
  if (errors.length > 0) return { errors, warnings: [], panels: [] };

  const joints = {
    x: jointSegments(spanX, tabWidth),
    y: jointSegments(spanY, tabWidth),
    z: jointSegments(spanZ, tabWidth),
  };

  const tabPlan = planDividerTabs({
    dividerMode: params.dividerMode, lengthDividers, widthDividers,
    spanX, spanY, dividerHeight, t,
    lengthTabWidth: joints.z.width, widthTabWidth: joints.y.width,
  });
  errors.push(...tabPlan.errors);
  if (errors.length > 0) return { errors, warnings: [], panels: [] };
  const dividerTabs = tabPlan.tabs;

  // Las ranuras se calculan en las coordenadas de cada pared. Validarlas antes
  // de dibujar evita dejar una cejilla debilitando un dedo del contorno.
  const tabFeatures = (id, width, height, lengthSlots, widthSlots) => buildSlotFeatures({
    label: id, bounds: { x0: 0, y0: 0, x1: width, y1: height },
    slots: [...lengthSlots, ...widthSlots], t, kerf, errors,
  });
  let endFeatures;
  let sideFeatures;
  if (dividerTabs) {
    const lengthSlots = dividerTabs.length ? evenPositions(spanX, lengthDividers).map((x, i) => ({
      id: `divider-slot-l${i + 1}`,
      x0: t + x - t / 2, x1: t + x + t / 2,
      y0: wallHeight - t - dividerTabs.length.center - joints.z.width / 2,
      y1: wallHeight - t - dividerTabs.length.center + joints.z.width / 2,
    })) : [];
    const widthSlots = dividerTabs.width ? evenPositions(spanY, widthDividers).map((y, i) => ({
      id: `divider-slot-w${i + 1}`,
      x0: y - t / 2, x1: y + t / 2,
      y0: wallHeight - t - dividerTabs.width.center - joints.y.width / 2,
      y1: wallHeight - t - dividerTabs.width.center + joints.y.width / 2,
    })) : [];
    endFeatures = tabFeatures('FRONT/BACK', Lo, wallHeight, lengthSlots, []);
    sideFeatures = tabFeatures('LEFT/RIGHT', spanY, wallHeight, [], widthSlots);
    if (errors.length > 0) return { errors, warnings: [], panels: [] };
  }

  // Toda junta arranca y termina con material en la pieza hembra. Si arrancara
  // con ranura, las dos ranuras que concurren en una esquina dejarían el bloque
  // de la esquina sujeto solo por medio kerf: una isla que se cae al cortar.
  const SOLID = { startsSolid: true };

  // Con tapa plana el canto superior de las paredes queda liso: no hay nada que
  // encaje ahí, la tapa solo se apoya encima. Sin tapa, igual.
  const lidEdge = (spec) => (flatLid || openTop ? { gender: 'plain' } : spec);

  const endWall = {
    width: Lo,
    height: wallHeight,
    edges: {
      top: lidEdge({ gender: 'female', jointStart: t, jointSpan: spanX, ...SOLID }),
      bottom: { gender: 'female', jointStart: t, jointSpan: spanX, ...SOLID },
      left: { gender: 'female', jointStart: t, jointSpan: spanZ, ...SOLID },
      right: { gender: 'female', jointStart: t, jointSpan: spanZ, ...SOLID },
    },
    ...(endFeatures?.length ? { features: endFeatures } : {}),
  };

  const sideWall = {
    width: spanY,
    height: wallHeight,
    edges: {
      top: lidEdge({ gender: 'female', ...SOLID }),
      bottom: { gender: 'female', ...SOLID },
      left: { gender: 'male', jointStart: t, jointSpan: spanZ, ...SOLID },
      right: { gender: 'male', jointStart: t, jointSpan: spanZ, ...SOLID },
    },
    ...(sideFeatures?.length ? { features: sideFeatures } : {}),
  };

  const cap = {
    width: spanX,
    height: spanY,
    edges: {
      top: { gender: 'male', ...SOLID },
      bottom: { gender: 'male', ...SOLID },
      left: { gender: 'male', ...SOLID },
      right: { gender: 'male', ...SOLID },
    },
  };

  const flatPanel = {
    width: Lo,
    height: Wo,
    edges: {
      top: { gender: 'plain' },
      bottom: { gender: 'plain' },
      left: { gender: 'plain' },
      right: { gender: 'plain' },
    },
  };

  const topSpec = { id: 'top', label: 'TOP', ...(flatLid ? flatPanel : cap) };
  if (gripEnabled) {
    topSpec.features = [buildTopHole({
      Lo, Wo, gs, t,
    })];
  }

  const specs = [
    { id: 'bottom', label: 'BOTTOM', ...cap },
    { id: 'front', label: 'FRONT', ...endWall },
    { id: 'left', label: 'LEFT', ...sideWall },
    ...(openTop ? [] : [topSpec]),
    { id: 'back', label: 'BACK', ...endWall },
    { id: 'right', label: 'RIGHT', ...sideWall },
  ];

  const material = { thickness: t, kerf, tabWidth };
  const panels = specs.map((spec) => ({ ...spec, points: panelOutline(spec, material) }));

  if (gripEnabled) {
    const geo = gripGeometry({ t, gd, gs });
    panels.push(buildInsertPanel({
      spanX, spanY, gs, t, material,
    }));
    const { handleA, handleB } = buildHandlePanels(geo);
    panels.push(handleA, handleB);
  }

  panels.push(...buildDividerPanels({
    spanX, spanY, dividerHeight, t, kerf, lengthDividers, widthDividers, tabs: dividerTabs,
    frame: { xStart: -Lo / 2 + t, yStart: -Wo / 2 + t, zBottom: t },
  }));

  // Dónde queda cada pieza en la caja armada (z = 0 es el piso).
  const V = (x, y, z) => ({ x, y, z });
  const lift = Ho / 2;
  const out = Math.max(Lo, Wo, Ho) / 2;
  const place = (panel, { center, normal, up, group, open, w = panel.width, h = panel.height }) => {
    panel.pose = makePose({
      origin: rectOrigin({ center, width: w, height: h, normal, up }),
      normal, up, group, thickness: t, open,
    });
  };
  const neg = (n) => V(-n.x, -n.y, -n.z);
  const byId = (id) => panels.find((p) => p.id === id);
  const wall = (id, center, normal) => place(byId(id), {
    center, normal, up: V(0, 0, 1), group: 'cuerpo', open: slide(neg(normal), out),
  });
  place(byId('bottom'), {
    center: V(0, 0, t / 2), normal: V(0, 0, 1), up: V(0, 1, 0), group: 'cuerpo', open: slide(V(0, 0, -1), out),
  });
  wall('front', V(0, -Wo / 2 + t / 2, wallHeight / 2), V(0, 1, 0));
  wall('back', V(0, Wo / 2 - t / 2, wallHeight / 2), V(0, -1, 0));
  wall('left', V(-Lo / 2 + t / 2, 0, wallHeight / 2), V(1, 0, 0));
  wall('right', V(Lo / 2 - t / 2, 0, wallHeight / 2), V(-1, 0, 0));
  if (!openTop) {
    place(byId('top'), {
      center: V(0, 0, Ho - t / 2), normal: V(0, 0, -1), up: V(0, 1, 0), group: 'tapa', open: slide(V(0, 0, 1), lift),
    });
  }
  if (gripEnabled) {
    place(byId('top-insert'), {
      center: V(0, 0, Ho - 1.5 * t), normal: V(0, 0, -1), up: V(0, 1, 0), group: 'tapa', open: slide(V(0, 0, 1), lift),
    });
    // El (0,0) de las mitades de la manija es el centro de la base del domo.
    const handleOpen = slide(V(0, 0, 1), lift + gd / 2 + 2 * t + 10);
    place(byId('handle-a'), {
      center: V(0, 0, Ho), normal: V(0, 1, 0), up: V(0, 0, 1), group: 'saliente', open: handleOpen, w: 0, h: 0,
    });
    place(byId('handle-b'), {
      center: V(0, 0, Ho), normal: V(1, 0, 0), up: V(0, 0, 1), group: 'saliente', open: handleOpen, w: 0, h: 0,
    });
  }

  return {
    panels,
    joints,
    errors,
    warnings: [
      ...commonWarnings({
        jointWidths: [joints.x.width, joints.y.width, joints.z.width],
        t, kerf, tabWidth,
      }),
      ...(gripEnabled ? gripWarnings({ gd, gs }) : []),
      ...dividerWarnings({
        lengthDividers, widthDividers, spanX, spanY, t,
      }),
    ],
    outer: { length: Lo, width: Wo, height: Ho },
    inner: { length: Lo - 2 * t, width: Wo - 2 * t, height: innerHeight },
    dividerTabs,
    ...(gripEnabled ? { grip: { diameter: gd, stemSpan: gs } } : {}),
  };
}

function validate({
  Lo, Wo, Ho, spanX, spanY, spanZ, t, kerf, tabWidth, flatLid, openTop,
}) {
  const errors = validateBasics({ t, kerf, tabWidth, Lo, Wo, Ho });
  if (errors.length > 0) return errors;

  if (kerf >= t) errors.push(KERF_TOO_BIG);
  if (spanX <= 0 || spanY <= 0) {
    errors.push(
      `El material de ${t} mm es demasiado grueso para una caja de ${Lo} × ${Wo} mm: no queda espacio para ${openTop ? 'el fondo' : 'la tapa'}.`,
    );
  }
  if (spanZ <= 0) {
    if (openTop) errors.push(`Con ${t} mm de material, una caja sin tapa de ${Ho} mm de alto no deja pared suficiente para las espigas.`);
    else errors.push(flatLid
      ? `Con ${t} mm de material y tapa plana, una caja de ${Ho} mm de alto no deja pared suficiente para las espigas.`
      : `Con ${t} mm de material, una caja de ${Ho} mm de alto no deja pared entre la base y la tapa.`);
  }
  if (errors.length > 0) return errors;

  errors.push(...validateTabsVsKerf(
    [['largo', spanX], ['ancho', spanY], ['alto', spanZ]],
    tabWidth,
    kerf,
  ));
  return errors;
}
