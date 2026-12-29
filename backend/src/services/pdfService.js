const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const path = require('path');
const { UPLOAD_ROOT } = require('../middleware/upload');
const { moneyToWords } = require('../utils/numberToWords');

function money(n) {
  return `$ ${Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })}`;
}

function sectionTitle(doc, text) {
  doc.moveDown(0.5);
  doc.fontSize(13).fillColor('#1f2937').font('Helvetica-Bold').text(text);
  doc.moveDown(0.2);
  doc.fontSize(10).fillColor('#000000').font('Helvetica');
}

// Salto de página manual si lo que sigue no cabe en lo que queda de la actual — PDFKit solo
// pagina automático dentro de doc.text(); un doc.image() o un bloque dibujado a mano (barra de
// avance) en una posición fija puede salirse de la página si no se valida antes. Usado por los
// Informes con IA (generateClientReportPdf/generateInternalReportPdf), donde cada ítem/foto se
// posiciona a mano.
function ensureSpace(doc, neededHeight) {
  const bottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + neededHeight > bottom) doc.addPage();
}

// Barra de avance simple (fondo gris + relleno proporcional al %), dibujada con primitivas
// vectoriales de PDFKit — sin librería de gráficos externa, igual criterio que el resto del PDF.
// Deja el cursor (doc.y) justo debajo de la barra para que el llamador pueda seguir escribiendo.
function drawProgressBar(doc, { width = 300, height = 10, percent, color = '#2563eb', label } = {}) {
  const p = Math.max(0, Math.min(100, Number(percent) || 0));
  const x = doc.x;
  const y = doc.y;
  doc.rect(x, y, width, height).fill('#e5e7eb');
  if (p > 0) doc.rect(x, y, width * (p / 100), height).fill(color);
  doc.fillColor('#000000');
  doc.fontSize(9).font('Helvetica-Bold').text(label != null ? label : `${p.toFixed(1)}%`, x + width + 8, y - 2, { width: 60 });
  doc.fontSize(10).font('Helvetica');
  doc.x = x;
  doc.y = y + height + 8;
}

// Cuadrícula de fotos de un avance (Informe para Cliente, sección 8): máximo 2 columnas, cada
// celda cuadrada de al menos 5x5 cm — con el ancho de contenido de una página carta/A4 estándar
// (margin:50 => contentWidth ~495pt) cada celda sale ~9cm, muy por encima del mínimo, así que en
// la práctica esto siempre se cumple solo con el layout de 2 columnas; se deja un aviso en consola
// (no se aborta la generación del PDF: una foto un poco más chica de lo ideal nunca es motivo para
// que el informe entero falle) por si algún día cambian los márgenes de la página. Sin límite de
// filas: con más de 4 fotos simplemente sigue agregando filas de a 2. No dibuja nada si no hay
// fotos válidas (archivo borrado del disco, por ejemplo).
const PHOTO_GRID_MIN_CELL_PT = 5 * 28.3465; // 5 cm en puntos
function drawPhotoGrid(doc, { photos = [], contentWidth } = {}) {
  const fs = require('fs');
  const valid = photos.filter((p) => p && fs.existsSync(path.join(UPLOAD_ROOT, p)));
  if (!valid.length) return;

  const GUTTER = 10;
  const cellWidth = (contentWidth - GUTTER) / 2;
  if (cellWidth < PHOTO_GRID_MIN_CELL_PT) {
    console.warn('[pdfService] drawPhotoGrid: el ancho de celda calculado quedó por debajo de 5x5cm');
  }
  const cellHeight = cellWidth;
  const startX = doc.x;

  for (let i = 0; i < valid.length; i += 2) {
    ensureSpace(doc, cellHeight + 8);
    const rowY = doc.y;
    valid.slice(i, i + 2).forEach((p, col) => {
      const cellX = startX + col * (cellWidth + GUTTER);
      try {
        doc.rect(cellX, rowY, cellWidth, cellHeight).stroke('#e5e7eb');
        doc.image(path.join(UPLOAD_ROOT, p), cellX, rowY, { fit: [cellWidth, cellHeight], align: 'center', valign: 'center' });
      } catch (e) { /* foto ilegible: se omite */ }
    });
    doc.y = rowY + cellHeight + 8;
    doc.x = startX;
  }
}

// Gráfica de líneas simple (ejes + polilíneas + leyenda), dibujada a mano con primitivas
// vectoriales de PDFKit — mismo criterio "sin librería de gráficos externa" que el resto de este
// archivo (ver drawProgressBar). Usada por el Resumen general del Informe para Cliente para
// mostrar evolución en el tiempo (curva S); recharts (ya instalado en el frontend) no sirve acá
// porque el PDF se genera 100% en el servidor. `series`: [{ name, color, values: number[] }],
// todas comparten el mismo eje X (`categories`, ej. meses "YYYY-MM").
function drawLineChart(doc, { categories = [], series = [], width = 460, height = 150, valueFormatter = (v) => String(v) } = {}) {
  if (!categories.length || !series.length || categories.length < 2) {
    doc.font('Helvetica').fontSize(9).fillColor('#888').text('Sin datos suficientes para graficar.');
    doc.fillColor('#000');
    return;
  }
  const x0 = doc.x;
  const y0 = doc.y;

  const allValues = series.flatMap((s) => s.values);
  const maxValue = Math.max(1, ...allValues);
  const minValue = Math.min(0, ...allValues);
  const range = maxValue - minValue || 1;
  const scaleY = (v) => y0 + height - ((v - minValue) / range) * height;

  doc.strokeColor('#d1d5db');
  doc.moveTo(x0, y0).lineTo(x0, y0 + height).stroke();
  doc.moveTo(x0, y0 + height).lineTo(x0 + width, y0 + height).stroke();

  doc.fontSize(7).fillColor('#6b7280');
  doc.text(valueFormatter(maxValue), x0 - 45, y0 - 2, { width: 42, align: 'right' });
  doc.text(valueFormatter(minValue), x0 - 45, y0 + height - 6, { width: 42, align: 'right' });
  doc.fillColor('#000');

  const stepX = width / (categories.length - 1);
  series.forEach((s) => {
    doc.strokeColor(s.color).lineWidth(1.5);
    s.values.forEach((v, i) => {
      const px = x0 + i * stepX;
      const py = scaleY(v);
      if (i === 0) doc.moveTo(px, py);
      else doc.lineTo(px, py);
    });
    doc.stroke();
  });
  doc.lineWidth(1).strokeColor('#000');

  // Con muchos meses, se etiqueta solo 1 de cada N (más la última) para que el texto del eje X no
  // se encime.
  const labelEvery = Math.max(1, Math.ceil(categories.length / 8));
  doc.fontSize(6.5).fillColor('#6b7280');
  categories.forEach((cat, i) => {
    if (i % labelEvery !== 0 && i !== categories.length - 1) return;
    doc.text(cat, x0 + i * stepX - 15, y0 + height + 4, { width: 30, align: 'center' });
  });
  doc.fillColor('#000');

  let legendX = x0;
  const legendY = y0 + height + 20;
  doc.fontSize(8).font('Helvetica');
  series.forEach((s) => {
    doc.rect(legendX, legendY, 8, 8).fill(s.color);
    doc.fillColor('#000').text(s.name, legendX + 12, legendY - 1);
    legendX += 12 + doc.widthOfString(s.name) + 16;
  });
  doc.fillColor('#000');

  doc.x = x0;
  doc.y = legendY + 20;
}

// Encabezado de portada compartido por los dos Informes con IA (Cliente/Interno): logo + datos de
// la empresa (igual patrón que generateProjectReportPdf), título del tipo de informe y nombre del
// proyecto centrados debajo.
function reportCoverHeading(doc, { company, title, project, subtitle }) {
  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(18).font('Helvetica-Bold').text(title, { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(12).font('Helvetica').text(project.name, { align: 'center' });
  if (subtitle) {
    doc.fontSize(9).fillColor('#555').text(subtitle, { align: 'center' });
    doc.fillColor('#000');
  }
  doc.moveDown(1);
}

// Informe para Cliente: las 9 secciones fijas del formato definitivo (ver reportEngineService.js
// #getClientReportDraft) — Portada, Introducción, Descripción del proyecto, Imagen de ubicación,
// Actas, Equipo de trabajo, Presupuesto de ítems, Avance por ítem (físico/económico + registro
// fotográfico agrupado por avance) y Resumen general (curva S). Nunca incluye costos reales de
// gastos, márgenes ni rentabilidad — eso es exclusivo del Informe Interno (generateInternalReportPdf).
// `draft` es el resultado (ya con los textos editables aplicados, ver applyClientReportOverrides)
// de getClientReportDraft; presentationPhotoAbsPath/locationMapAbsPath son las únicas rutas que se
// resuelven a absolutas ANTES de llamar acá (ver reportController.js), igual que el resto de PDFs.
function generateClientReportPdf({ draft, presentationPhotoAbsPath, locationMapAbsPath }) {
  const fs = require('fs');
  const { project, company, portada } = draft;
  const doc = new PDFDocument({ margin: 50 });
  const contentWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const left = doc.page.margins.left;

  // 1. Portada
  reportCoverHeading(doc, { company, title: 'Informe de Avance para Cliente', project });
  const mesAnio = new Date(portada.generatedAt).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  doc.font('Helvetica').fontSize(9).fillColor('#333');
  [
    portada.objeto ? `Objeto del proyecto: ${portada.objeto}` : null,
    portada.contractNumber ? `Número de contrato: ${portada.contractNumber}` : null,
    `Contratista: ${company?.companyName || '-'}`,
    `Cliente: ${portada.cliente || '-'}`,
    `Informe generado en: ${mesAnio}`,
  ].filter(Boolean).forEach((line) => doc.text(line, { align: 'center' }));
  doc.fillColor('#000');
  doc.moveDown(1);

  // 2. Introducción
  sectionTitle(doc, '2. Introducción');
  doc.font('Helvetica').fontSize(10).text(draft.introduccionText, { align: 'justify' });

  // 3. Descripción del proyecto (con foto de portada)
  sectionTitle(doc, '3. Descripción del proyecto');
  doc.font('Helvetica').fontSize(10).text(draft.descripcion || 'Sin descripción registrada.', { align: 'justify' });
  if (presentationPhotoAbsPath && fs.existsSync(presentationPhotoAbsPath)) {
    doc.moveDown(0.3);
    ensureSpace(doc, 160);
    const imgY = doc.y;
    try {
      doc.rect(left, imgY, 240, 150).stroke('#e5e7eb');
      doc.image(presentationPhotoAbsPath, left, imgY, { fit: [240, 150], align: 'center', valign: 'center' });
      doc.y = imgY + 160;
    } catch (e) { /* imagen ilegible: se omite */ }
  }

  // 4. Imagen de ubicación
  sectionTitle(doc, '4. Imagen de ubicación');
  if (locationMapAbsPath && fs.existsSync(locationMapAbsPath)) {
    ensureSpace(doc, 160);
    const imgY = doc.y;
    try {
      doc.rect(left, imgY, 240, 150).stroke('#e5e7eb');
      doc.image(locationMapAbsPath, left, imgY, { fit: [240, 150], align: 'center', valign: 'center' });
      doc.y = imgY + 160;
    } catch (e) { /* imagen ilegible: se omite */ }
  } else {
    doc.font('Helvetica').fontSize(9).fillColor('#888').text('Sin mapa de ubicación cargado.');
    doc.fillColor('#000');
  }

  // 5. Actas del proyecto
  sectionTitle(doc, '5. Actas del proyecto');
  doc.font('Helvetica').fontSize(10).text(draft.descripcionActasText, { align: 'justify' });
  doc.moveDown(0.3);
  draft.actas.forEach((a) => {
    ensureSpace(doc, 14);
    doc.fontSize(9).text(`- ${a.tipo} — ${a.fecha}`);
  });

  // 6. Equipo de trabajo
  sectionTitle(doc, '6. Equipo de trabajo');
  if (!draft.equipo.length) {
    doc.font('Helvetica').fontSize(10).text('Sin personal activo registrado en este proyecto.');
  } else {
    const colX = { nombre: left, cedula: left + 150, eps: left + 220, fp: left + 320, arl: left + 430 };
    ensureSpace(doc, 20);
    const headerY = doc.y;
    doc.font('Helvetica-Bold').fontSize(8);
    doc.text('Nombre', colX.nombre, headerY, { width: 145 });
    doc.text('Cédula', colX.cedula, headerY, { width: 65 });
    doc.text('EPS', colX.eps, headerY, { width: 95 });
    doc.text('Fondo de Pensión', colX.fp, headerY, { width: 105 });
    doc.text('ARL', colX.arl, headerY, { width: 95 });
    doc.moveTo(left, headerY + 12).lineTo(left + 495, headerY + 12).stroke();
    doc.y = headerY + 16;
    doc.font('Helvetica').fontSize(8);
    draft.equipo.forEach((e) => {
      const rowH = Math.max(10, doc.heightOfString(e.nombre, { width: 145 })) + 4;
      ensureSpace(doc, rowH);
      const rowY = doc.y;
      doc.text(e.nombre, colX.nombre, rowY, { width: 145 });
      doc.text(e.cedula, colX.cedula, rowY, { width: 65 });
      doc.text(e.eps, colX.eps, rowY, { width: 95 });
      doc.text(e.fondoPension, colX.fp, rowY, { width: 105 });
      doc.text(e.arl, colX.arl, rowY, { width: 95 });
      doc.y = rowY + rowH;
    });
  }

  // 7. Presupuesto de ítems contratados
  sectionTitle(doc, '7. Presupuesto de ítems contratados');
  if (!draft.items.length) {
    doc.font('Helvetica').fontSize(10).text('Sin ítems de presupuesto.');
  } else {
    const colX = { code: left, desc: left + 55, unit: left + 225, qty: left + 263, unitCost: left + 315, total: left + 410 };
    ensureSpace(doc, 20);
    const headerY = doc.y;
    doc.font('Helvetica-Bold').fontSize(8);
    doc.text('Código', colX.code, headerY, { width: 50 });
    doc.text('Descripción', colX.desc, headerY, { width: 165 });
    doc.text('Unidad', colX.unit, headerY, { width: 35 });
    doc.text('Cant.', colX.qty, headerY, { width: 48 });
    doc.text('Vr. Unit.', colX.unitCost, headerY, { width: 90 });
    doc.text('Vr. Total', colX.total, headerY, { width: 85 });
    doc.moveTo(left, headerY + 12).lineTo(left + 495, headerY + 12).stroke();
    doc.y = headerY + 16;
    doc.font('Helvetica').fontSize(8);
    draft.items.forEach((it) => {
      const rowH = Math.max(10, doc.heightOfString(it.descripcion, { width: 165 })) + 4;
      ensureSpace(doc, rowH);
      const rowY = doc.y;
      doc.text(it.itemCode, colX.code, rowY, { width: 50 });
      doc.text(it.descripcion, colX.desc, rowY, { width: 165 });
      doc.text(it.unidad, colX.unit, rowY, { width: 35 });
      doc.text(String(it.cantidad), colX.qty, rowY, { width: 48 });
      doc.text(money(it.valorUnitario), colX.unitCost, rowY, { width: 90 });
      doc.text(money(it.valorTotal), colX.total, rowY, { width: 85 });
      doc.y = rowY + rowH;
    });
    ensureSpace(doc, 20);
    doc.moveDown(0.3);
    doc.font('Helvetica-Bold').fontSize(10).text(`Valor total del contrato: ${money(draft.valorTotalContrato)}`, { align: 'right' });
  }

  // 8. Avance por ítem: físico/económico + gráfica de barras + registro fotográfico agrupado por
  // avance (fotos primero, descripción de ESE avance siempre al final del bloque de fotos).
  sectionTitle(doc, '8. Avance por ítem');
  if (!draft.itemsAvance.length) doc.font('Helvetica').fontSize(10).text('Sin ítems de presupuesto.');
  draft.itemsAvance.forEach((item) => {
    ensureSpace(doc, 90);
    doc.font('Helvetica-Bold').fontSize(10).text(item.descripcion);
    doc.font('Helvetica').fontSize(9).fillColor('#555')
      .text(`Cantidad presupuestada: ${item.cantidadPresupuestada} ${item.unidad}`);
    doc.fillColor('#000');
    doc.moveDown(0.2);
    doc.fontSize(8).fillColor('#555').text('Avance físico');
    doc.fillColor('#000');
    drawProgressBar(doc, { width: 220, percent: item.porcentajeFisico, color: '#2563eb' });
    doc.fontSize(8).fillColor('#555').text('Avance económico');
    doc.fillColor('#000');
    drawProgressBar(doc, { width: 220, percent: item.porcentajeEconomico, color: '#16a34a' });
    doc.moveDown(0.3);

    item.avances.forEach((av) => {
      ensureSpace(doc, 20);
      doc.font('Helvetica-Bold').fontSize(9).text(`Avance del ${av.fecha} — ${av.cantidadEjecutada} ${item.unidad}`);
      if (av.fotos.length) {
        doc.moveDown(0.2);
        drawPhotoGrid(doc, { photos: av.fotos, contentWidth });
      }
      if (av.descripcionText) {
        doc.moveDown(0.2);
        doc.font('Helvetica').fontSize(9).text(av.descripcionText, { align: 'justify' });
      }
      doc.moveDown(0.4);
    });
    doc.moveDown(0.5);
  });

  // 9. Resumen general del proyecto: curva S de avance físico (%) y avance económico ($),
  // con evolución mensual desde el inicio del proyecto (ver evmService.computeSCurve).
  sectionTitle(doc, '9. Resumen general del proyecto');
  const bac = Number(draft.valorTotalContrato) || 1;
  const categories = draft.sCurve.map((p) => p.month);
  doc.font('Helvetica-Bold').fontSize(9).text('Avance físico consolidado (%)');
  doc.moveDown(0.2);
  ensureSpace(doc, 210);
  drawLineChart(doc, {
    categories,
    series: [
      { name: 'Planeado', color: '#93c5fd', values: draft.sCurve.map((p) => Math.round((Number(p.planned) / bac) * 10000) / 100) },
      { name: 'Real', color: '#2563eb', values: draft.sCurve.map((p) => Math.round((Number(p.actualEV) / bac) * 10000) / 100) },
    ],
    valueFormatter: (v) => `${v.toFixed(0)}%`,
  });
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(9).text('Avance económico consolidado');
  doc.moveDown(0.2);
  ensureSpace(doc, 210);
  drawLineChart(doc, {
    categories,
    series: [
      { name: 'Planeado', color: '#93c5fd', values: draft.sCurve.map((p) => Number(p.planned)) },
      { name: 'Valor ejecutado', color: '#2563eb', values: draft.sCurve.map((p) => Number(p.actualEV)) },
      { name: 'Costo real', color: '#f59e0b', values: draft.sCurve.map((p) => Number(p.actualAC)) },
    ],
    valueFormatter: (v) => money(v),
  });

  doc.end();
  return doc;
}

// Informe Interno (formato gerencial, por rango de fechas): presupuesto del contrato, gastado
// desglosado por ítem/tipo de gasto comparado contra presupuesto, avance físico, y análisis
// gerencial con desviación presupuestal — sí incluye cifras financieras reales, a diferencia del
// Informe para Cliente.
function generateInternalReportPdf({ project, snapshot, from, to, analysisText, company, materialAnalysis }) {
  const doc = new PDFDocument({ margin: 50 });

  reportCoverHeading(doc, {
    company,
    title: 'Informe Interno de Proyecto',
    project,
    subtitle: `Rango: ${from} a ${to}`,
  });

  sectionTitle(doc, 'Presupuesto del contrato');
  doc.font('Helvetica').fontSize(10).text(`Presupuesto total (ítems de presupuesto/APU): ${money(snapshot.totalBudgetedValue)}`);
  doc.text(`Valor ejecutado (valor ganado) en el rango: ${money(snapshot.totalExecutedValue)}`);

  sectionTitle(doc, 'Avance físico del proyecto');
  drawProgressBar(doc, { percent: snapshot.physicalProgressPercent, color: '#16a34a' });

  sectionTitle(doc, 'Gastado vs. presupuestado por tipo de gasto');
  const deviation = snapshot.totalBudgetedValue - snapshot.totalExpenses;
  doc.font('Helvetica').fontSize(10).text(`Total gastado en el rango: ${money(snapshot.totalExpenses)}`);
  doc.fillColor(deviation < 0 ? '#dc2626' : '#000000');
  doc.text(`Desviación (presupuesto - gastado): ${money(deviation)}${deviation < 0 ? ' (sobrecosto)' : ''}`);
  doc.fillColor('#000000');
  doc.moveDown(0.3);
  snapshot.expensesByCategory.forEach((c) => {
    const catDeviation = c.available;
    doc.font('Helvetica-Bold').fontSize(9).text(CATEGORY_LABELS_ES[c.category] || c.category, { continued: false });
    doc.font('Helvetica').fontSize(9).fillColor('#555')
      .text(`  Presupuestado: ${money(c.budgeted)}  |  Gastado: ${money(c.amount)}  |  Disponible: ${money(catDeviation)}`);
    doc.fillColor('#000000');
  });

  sectionTitle(doc, 'Avance por ítem de presupuesto (rango seleccionado)');
  if (!snapshot.items.length) doc.text('Sin ítems de presupuesto.');
  snapshot.items.forEach((item) => {
    ensureSpace(doc, 45);
    doc.font('Helvetica-Bold').fontSize(9).text(item.description);
    doc.font('Helvetica').fontSize(8).fillColor('#555')
      .text(`${item.accumulatedQty} / ${Number(item.quantity)} ${item.unit}  |  Valor ejecutado: ${money(item.executedValue)}`);
    doc.fillColor('#000000');
    drawProgressBar(doc, { width: 220, height: 8, percent: item.percent, color: item.percent >= 100 ? '#16a34a' : '#2563eb' });
    doc.moveDown(0.2);
  });

  // Resumen del Inventario de Materiales (Fase 7) — opcional: un contrato sin ningún movimiento de
  // material firmado, o si el cálculo falla por cualquier motivo, simplemente no agrega esta
  // sección (ver reportController.js#internalReportPdf, que la obtiene por fuera con try/catch para
  // no arriesgar este informe ya en producción). Solo el resumen: el detalle completo por OC vive
  // en la pestaña "Análisis de materiales" del proyecto / su propio PDF-Excel.
  if (materialAnalysis && materialAnalysis.materials.length) {
    sectionTitle(doc, 'Resumen de Inventario de Materiales');
    doc.font('Helvetica').fontSize(10);
    doc.text(`Consumo neto de materiales: ${Number(materialAnalysis.totals.netConsumption).toLocaleString('es-CO')} unidades`);
    doc.text(`Costo real de materiales: ${money(materialAnalysis.totals.totalRealCost)}`);
    doc.text(`Valor de venta registrado: ${money(materialAnalysis.totals.soldValue)}`);
    doc.font('Helvetica-Bold').text(`Margen de materiales: ${money(materialAnalysis.totals.marginAmount)} (${pct(materialAnalysis.totals.marginPercent)})`);
    doc.font('Helvetica').fontSize(9).fillColor('#555').text('Detalle completo por material y por orden de compra en la pestaña "Análisis de materiales" del proyecto.');
    doc.fillColor('#000000').fontSize(10);
  }

  sectionTitle(doc, 'Análisis gerencial');
  doc.font('Helvetica').fontSize(10).text(analysisText, { align: 'justify' });

  doc.end();
  return doc;
}

// Cronograma con IA (Ejecución de Proyecto): un Gantt simple dibujado a mano con primitivas
// vectoriales de PDFKit (sin librería de gráficos externa, igual criterio que el resto de este
// archivo) — una barra de línea de tiempo por ítem, posicionada proporcionalmente dentro del
// rango de fechas del contrato (schedule.timeframe), que es fijo para todas las barras.
function generateSchedulePdf({ project, schedule, company }) {
  const doc = new PDFDocument({ margin: 50 });

  reportCoverHeading(doc, {
    company,
    title: 'Cronograma de Obra (con IA)',
    project,
    subtitle: `Rango de contrato: ${schedule.timeframe.start} a ${schedule.timeframe.end}`,
  });

  const rangeStart = new Date(schedule.timeframe.start).getTime();
  const rangeEnd = new Date(schedule.timeframe.end).getTime();
  const rangeMs = Math.max(1, rangeEnd - rangeStart);
  const chartWidth = 300;

  sectionTitle(doc, 'Ítems programados');
  if (!schedule.items.length) doc.text('Sin cronograma generado.');
  schedule.items.forEach((it) => {
    ensureSpace(doc, 40);
    doc.font('Helvetica-Bold').fontSize(9).text(`${it.sequenceOrder}. ${it.description}`, { width: 495 });
    doc.font('Helvetica').fontSize(8).fillColor('#555').text(`${it.plannedStart} a ${it.plannedEnd}`);
    doc.fillColor('#000');

    const x = doc.x;
    const y = doc.y;
    const startOffset = (new Date(it.plannedStart).getTime() - rangeStart) / rangeMs;
    const endOffset = (new Date(it.plannedEnd).getTime() - rangeStart) / rangeMs;
    doc.rect(x, y, chartWidth, 8).fill('#e5e7eb');
    doc.rect(x + startOffset * chartWidth, y, Math.max(2, (endOffset - startOffset) * chartWidth), 8).fill('#2563eb');
    doc.fillColor('#000');
    doc.y = y + 16;
  });

  doc.end();
  return doc;
}

const CATEGORY_LABELS_ES = {
  mano_obra: 'Mano de obra',
  materiales: 'Materiales',
  equipos: 'Equipos',
  viaticos: 'Viáticos',
  imprevistos: 'Imprevistos',
};

// Consolidado de recursos de todo el proyecto (Presupuesto del Proyecto > modo con APU): 4
// listados (Materiales, Mano de Obra, Equipos y Herramientas, Transporte), listos para enviar a
// un proveedor a cotizar. Reutiliza el mismo encabezado que los Informes con IA.
function generateResourceConsolidationPdf({ project, consolidation, company }) {
  const doc = new PDFDocument({ margin: 50 });

  reportCoverHeading(doc, {
    company,
    title: 'Consolidado de Recursos del Proyecto',
    project,
    subtitle: `Fecha: ${new Date().toISOString().slice(0, 10)}`,
  });

  const sections = [
    { key: 'materials', title: 'Materiales' },
    { key: 'labor', title: 'Mano de Obra' },
    { key: 'equipment', title: 'Equipos y Herramientas' },
    { key: 'transport', title: 'Transporte' },
  ];

  sections.forEach(({ key, title }) => {
    const rows = consolidation[key] || [];
    sectionTitle(doc, title);
    if (!rows.length) {
      doc.text('Sin recursos en esta categoría.');
      return;
    }
    rows.forEach((r) => {
      ensureSpace(doc, 16);
      doc.text(`- ${r.name}: ${Number(r.quantity).toLocaleString('es-CO', { maximumFractionDigits: 4 })} ${r.unit}`);
    });
  });

  doc.end();
  return doc;
}

// Genera el informe consolidado de proyecto (EVM, hitos/actas, riesgos, avance por ítem, compras).
function generateProjectReportPdf({ project, evm, milestones, minutes, risks, progressItems, purchases, company }) {
  const doc = new PDFDocument({ margin: 50 });

  // Membrete (logo + datos de la empresa principal o del consorcio/unión temporal asignado al
  // proyecto, ver letterheadService.js) — mismo patrón que cotizaciones/órdenes/contratos.
  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84)
    .text(company?.phone || '', 160, 98);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(18).font('Helvetica-Bold').text('Informe de Proyecto', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(12).font('Helvetica').text(project.name, { align: 'center' });
  doc.fontSize(9).fillColor('#555').text(`Cliente: ${project.client || '-'}  |  Estado: ${project.status}`, { align: 'center' });
  doc.fillColor('#000');

  sectionTitle(doc, 'Indicadores de Valor Ganado (EVM)');
  doc.text(`PV (Valor Planeado): ${money(evm.PV)}`);
  doc.text(`EV (Valor Ganado): ${money(evm.EV)}`);
  doc.text(`AC (Costo Real): ${money(evm.AC)}`);
  doc.text(`CV (Variación de Costo): ${money(evm.CV)}`);
  doc.text(`SV (Variación de Cronograma): ${money(evm.SV)}`);
  doc.text(`CPI (Índice de Desempeño de Costo): ${evm.CPI !== null ? evm.CPI.toFixed(2) : 'N/A'}`);
  doc.text(`SPI (Índice de Desempeño de Cronograma): ${evm.SPI !== null ? evm.SPI.toFixed(2) : 'N/A'}`);

  sectionTitle(doc, 'Hitos');
  if (!milestones.length) doc.text('Sin hitos registrados.');
  milestones.forEach((m) => {
    doc.text(`- ${m.name} | Planeado: ${m.plannedDate} | Real: ${m.actualDate || '-'} | Estado: ${m.status}`);
  });

  sectionTitle(doc, 'Actas');
  if (!minutes.length) doc.text('Sin actas registradas.');
  minutes.forEach((m) => {
    doc.text(`- ${m.type} | Fecha: ${m.date}`);
  });

  sectionTitle(doc, 'Riesgos');
  if (!risks.length) doc.text('Sin riesgos registrados.');
  risks.forEach((r) => {
    doc.text(`- ${r.description} | Impacto: ${r.impact} | Probabilidad: ${r.probability} | Estado: ${r.status}`);
  });

  sectionTitle(doc, 'Avance por ítem de presupuesto');
  if (!progressItems.length) doc.text('Sin ítems de presupuesto.');
  progressItems.forEach((i) => {
    doc.text(`- ${i.description}: ${i.accumulatedQty}/${i.quantity} ${i.unit} (${i.percent}%) | Valor ejecutado: ${money(i.executedValue)}`);
  });

  sectionTitle(doc, 'Reporte de compras');
  if (!purchases.rows.length) doc.text('Sin compras registradas.');
  purchases.rows.forEach((p) => {
    doc.text(`- ${p.material} | Cant: ${p.quantityReceived} ${p.unit} | Costo: ${money(p.totalCost)} | Proveedor: ${p.supplier} | Orden: ${p.orderStatus}`);
  });
  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').text(`Total compras: ${money(purchases.totals.cost)}`);

  doc.end();
  return doc;
}

// Genera la cotización en PDF como propuesta ejecutiva: logo, datos del cliente/proyecto,
// tabla resumen de ítems, subtotal, AIU discriminado (Administración/Imprevistos/Utilidad) y total.
function generateQuotationPdf({ quotation, items, company, aiu }) {
  const doc = new PDFDocument({ margin: 50 });

  // Encabezado con branding
  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84)
    .text(company?.phone || '', 160, 98);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(18).font('Helvetica-Bold').text('PROPUESTA / COTIZACIÓN', { align: 'center' });
  doc.moveDown(0.5);

  doc.fontSize(10).font('Helvetica');
  doc.text(`Cliente: ${quotation.clientName}`);
  doc.text(`Proyecto propuesto: ${quotation.projectNameProposed}`);
  doc.text(`Fecha: ${quotation.date}`);
  doc.text(`Validez de la oferta: ${quotation.validityDays} días`);

  sectionTitle(doc, 'Resumen de ítems');

  const tableTop = doc.y + 5;
  const colX = { desc: 50, unit: 260, qty: 310, unitCost: 370, total: 460 };
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Descripción', colX.desc, tableTop);
  doc.text('Unidad', colX.unit, tableTop);
  doc.text('Cant.', colX.qty, tableTop);
  doc.text('Vr. Unit.', colX.unitCost, tableTop);
  doc.text('Vr. Total', colX.total, tableTop);
  doc.moveTo(50, tableTop + 14).lineTo(545, tableTop + 14).stroke();

  let y = tableTop + 20;
  doc.font('Helvetica').fontSize(9);
  let subtotalDirect = 0;
  let totalAiu = 0;
  const descWidth = 200;
  items.forEach((item) => {
    // Alto de fila dinámico: una descripción larga (puede ser la especificación técnica completa
    // de un ítem con APU) envuelve a más de una línea dentro de sus 200pt de ancho; con un alto
    // fijo de 18pt, la fila siguiente quedaba escrita encima de las líneas que no cupieron.
    const rowHeight = Math.max(18, doc.heightOfString(item.description, { width: descWidth }) + 4);
    if (y + rowHeight > 720) { doc.addPage(); y = 50; }
    doc.text(item.description, colX.desc, y, { width: descWidth });
    doc.text(item.unit, colX.unit, y);
    doc.text(String(item.quantity), colX.qty, y);
    doc.text(money(item.unitCost), colX.unitCost, y);
    doc.text(money(item.totalCost), colX.total, y);
    subtotalDirect += Number(item.directSubtotal ?? item.totalCost);
    totalAiu += Number(item.aiuAmount ?? 0);
    y += rowHeight;
  });

  const total = subtotalDirect + totalAiu;
  y += 10;
  doc.moveTo(350, y).lineTo(545, y).stroke();
  y += 8;
  doc.font('Helvetica').text(`Subtotal (costo directo): ${money(subtotalDirect)}`, 300, y, { align: 'right', width: 245 });
  y += 16;
  if (aiu) {
    doc.text(`Administración (${Number(aiu.adminPercent)}%): ${money(subtotalDirect * Number(aiu.adminPercent) / 100)}`, 300, y, { align: 'right', width: 245 });
    y += 16;
    doc.text(`Imprevistos (${Number(aiu.imprevistosPercent)}%): ${money(subtotalDirect * Number(aiu.imprevistosPercent) / 100)}`, 300, y, { align: 'right', width: 245 });
    y += 16;
    doc.text(`Utilidad (${Number(aiu.utilidadPercent)}%): ${money(subtotalDirect * Number(aiu.utilidadPercent) / 100)}`, 300, y, { align: 'right', width: 245 });
  } else {
    doc.text(`AIU: ${money(totalAiu)}`, 300, y, { align: 'right', width: 245 });
  }
  y += 16;
  doc.font('Helvetica-Bold').fontSize(11).text(`TOTAL: ${money(total)}`, 300, y, { align: 'right', width: 245 });

  doc.moveDown(3);
  sectionTitle(doc, 'Condiciones');
  doc.font('Helvetica').fontSize(9).text(quotation.paymentTerms || 'Forma de pago a definir.');

  doc.end();
  return doc;
}

// Dibuja el desglose completo de un APU (formato "modelo_apu.xlsx": Herramientas y Equipo,
// Materiales, Mano de Obra, Transporte, Costos Indirectos/AIU, Precio Unitario Total, firmas)
// en la página actual del documento, a partir de la posición y indicada. Devuelve la posición y
// final. Reutilizable tanto para exportar un APU individual como para el anexo de un presupuesto
// (una página por APU).
function drawApuAnalysis(doc, data, { itemLabel, elaboroNombre, revisoNombre, company } = {}) {
  const left = 50;
  const right = 545;
  let y = doc.y;

  const ensureSpace = (needed) => {
    if (y + needed > 760) { doc.addPage(); y = 50; }
  };

  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try { doc.image(company.logoPath, left, y, { width: 70 }); } catch (e) { /* logo ilegible: se omite */ }
  }
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#000').text('ANÁLISIS UNITARIOS', left + 80, y, { width: right - left - 80, align: 'center' });
  y += 24;
  if (itemLabel) {
    // Alto dinámico: itemLabel es la descripción del ítem (puede ser la especificación técnica
    // completa de un insumo, de cientos de caracteres) — con un alto fijo, "Código: ... Unidad:
    // ..." que sigue abajo quedaría escrito encima de las líneas que no cupieron en una sola.
    const labelWidth = right - left - 80;
    doc.font('Helvetica').fontSize(9).text(itemLabel, left + 80, y, { width: labelWidth, align: 'center' });
    y += doc.heightOfString(itemLabel, { width: labelWidth, align: 'center' }) + 4;
  }
  y = Math.max(y, doc.y) + 6;

  const nameLine = `Ítem: ${data.apu.name}`;
  const nameWidth = right - left;
  doc.font('Helvetica-Bold').fontSize(10).text(nameLine, left, y, { width: nameWidth });
  y += doc.heightOfString(nameLine, { width: nameWidth }) + 4;
  doc.font('Helvetica').fontSize(9).text(`Código: ${data.apu.code || '-'}    Unidad: ${data.apu.unit}`, left, y);
  y += 20;

  const drawSectionTable = (title, columns, rows, subtotal) => {
    ensureSpace(40);
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#1f2937').text(title, left, y);
    y += 14;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#000');
    columns.forEach((c) => doc.text(c.label, left + c.x, y, { width: c.width }));
    y += 10;
    doc.moveTo(left, y).lineTo(right, y).stroke();
    y += 4;
    doc.font('Helvetica').fontSize(7.5);
    if (!rows.length) {
      doc.fillColor('#999').text('(sin ítems)', left, y);
      doc.fillColor('#000');
      y += 12;
    }
    for (const row of rows) {
      // Alto de fila dinámico: una descripción larga puede envolver a más de una línea; con un
      // alto fijo, la siguiente fila quedaría escrita encima de la anterior.
      const cellTexts = columns.map((c) => String(c.get(row)));
      const rowHeight = Math.max(10, ...columns.map((c, i) => doc.heightOfString(cellTexts[i], { width: c.width }))) + 3;
      ensureSpace(rowHeight);
      columns.forEach((c, i) => doc.text(cellTexts[i], left + c.x, y, { width: c.width }));
      y += rowHeight;
    }
    y += 2;
    doc.font('Helvetica-Bold').fontSize(8.5).text(`SUBTOTAL: ${money(subtotal)}`, left, y, { width: right - left, align: 'right' });
    y += 18;
  };

  drawSectionTable('I. HERRAMIENTAS Y EQUIPO',
    [
      { label: 'Código', x: 0, width: 55, get: (r) => r.code },
      { label: 'Descripción', x: 55, width: 230, get: (r) => r.description },
      { label: 'Unidad', x: 290, width: 40, get: (r) => r.unit },
      { label: 'V. Unit.', x: 335, width: 70, get: (r) => (r.vUnit != null ? money(r.vUnit) : '-') },
      { label: 'Rend.', x: 410, width: 40, get: (r) => (r.rend != null ? r.rend : '-') },
      { label: 'V. Parcial', x: 455, width: 90, get: (r) => money(r.parcial) },
    ], data.herramientas, data.herramientasSubtotal);

  drawSectionTable('II. MATERIALES',
    [
      { label: 'Código', x: 0, width: 50, get: (r) => r.code },
      { label: 'Descripción', x: 50, width: 175, get: (r) => r.description },
      { label: 'Cant.', x: 225, width: 40, get: (r) => Number(r.cantidad).toFixed(4) },
      { label: '% Desp.', x: 265, width: 40, get: (r) => `${r.wastePercent}%` },
      { label: 'Cant+Desp', x: 305, width: 50, get: (r) => Number(r.cantDesp).toFixed(4) },
      { label: 'Unidad', x: 355, width: 35, get: (r) => r.unit },
      { label: 'V. Unit.', x: 390, width: 70, get: (r) => money(r.vUnit) },
      { label: 'V. Parcial', x: 460, width: 85, get: (r) => money(r.parcial) },
    ], data.materiales, data.materialesSubtotal);

  drawSectionTable('III. MANO DE OBRA',
    [
      { label: 'Código', x: 0, width: 50, get: (r) => r.code },
      { label: 'Descripción', x: 50, width: 155, get: (r) => r.description },
      { label: 'Cant.', x: 205, width: 35, get: (r) => r.cant },
      { label: 'Jornal/Día', x: 240, width: 65, get: (r) => money(r.jornal) },
      { label: 'Prest.', x: 305, width: 40, get: (r) => `${r.prestPercent}%` },
      { label: 'Total+Prest', x: 345, width: 75, get: (r) => money(r.totalPrest) },
      { label: 'Rend.', x: 420, width: 35, get: (r) => r.rend },
      { label: 'V. Parcial', x: 455, width: 90, get: (r) => money(r.parcial) },
    ], data.personal, data.personalSubtotal);

  drawSectionTable('IV. TRANSPORTE',
    [
      { label: 'Código', x: 0, width: 50, get: (r) => r.code },
      { label: 'Descripción', x: 50, width: 180, get: (r) => r.description },
      { label: 'Dist./%', x: 230, width: 55, get: (r) => (r.percent != null ? `${r.percent}%` : r.distancia) },
      { label: 'Peso (kg)', x: 285, width: 55, get: (r) => (r.peso != null ? r.peso : '-') },
      { label: 'V. Unit.', x: 340, width: 65, get: (r) => (r.vUnit != null ? money(r.vUnit) : '-') },
      { label: 'V. Parcial', x: 460, width: 85, get: (r) => money(r.parcial) },
    ], data.transporte, data.transporteSubtotal);

  // Del total de costo directo al precio unitario total se revisa el espacio UNA sola vez para
  // todo el bloque junto: si se revisara por partes, una fila cualquiera podía quedar "huérfana"
  // sola al final de una página con el resto del bloque en la siguiente.
  ensureSpace(150);
  doc.font('Helvetica-Bold').fontSize(10).text(`TOTAL COSTO DIRECTO: ${money(data.directCost)}`, left, y, { width: right - left, align: 'right' });
  y += 22;

  doc.font('Helvetica-Bold').fontSize(10).fillColor('#1f2937').text('V. COSTOS INDIRECTOS', left, y);
  y += 16;
  doc.font('Helvetica').fontSize(9).fillColor('#000');
  const indirectRow = (label, percent, amount) => {
    doc.text(`${label} (${percent}%)`, left, y, { width: 300 });
    doc.text(money(amount), 400, y, { width: 145, align: 'right' });
    y += 14;
  };
  indirectRow('Administración', data.aiu.adminPercent, data.aiu.adminAmount);
  indirectRow('Imprevistos', data.aiu.imprevistosPercent, data.aiu.imprevistosAmount);
  indirectRow('Utilidad', data.aiu.utilidadPercent, data.aiu.utilidadAmount);
  doc.font('Helvetica-Bold');
  indirectRow('A.I.U.', data.aiu.aiuPercent, data.aiu.aiuAmount);
  y += 4;

  doc.font('Helvetica-Bold').fontSize(12).text(`PRECIO UNITARIO TOTAL: ${money(data.totalWithAiu)}`, left, y, { width: right - left, align: 'right' });
  y += 30;

  ensureSpace(70);
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Elaboró y validó', left, y, { width: 220 });
  doc.text('Revisó y Aprobó', left + 270, y, { width: 220 });
  y += 30;
  doc.font('Helvetica').fontSize(9);
  doc.text(elaboroNombre || '_______________________', left, y, { width: 220 });
  doc.text(revisoNombre || '_______________________', left + 270, y, { width: 220 });
  y += 16;
  doc.fontSize(8).fillColor('#555');
  doc.text('Fecha: ______________', left, y, { width: 220 });
  doc.text('Fecha: ______________', left + 270, y, { width: 220 });
  doc.fillColor('#000');
  y += 20;

  doc.y = y;
  return y;
}

// Exporta un único APU al formato del modelo (ver drawApuAnalysis). aiu y las firmas son
// parámetros del momento de exportar: no se guardan en el APU ni en ningún proyecto/cotización.
function generateApuPdf({ apu, aiu, elaboroNombre, revisoNombre, company, itemLabel }) {
  const { buildApuExportData } = require('./apuExportService');
  const doc = new PDFDocument({ margin: 50, size: 'LETTER' });
  const data = buildApuExportData(apu, aiu);
  drawApuAnalysis(doc, data, { itemLabel, elaboroNombre, revisoNombre, company });
  doc.end();
  return doc;
}

// Presupuesto: resumen de ítems + un anexo con la ficha completa de cada APU referenciado (una
// página por APU), con el AIU del presupuesto y las mismas firmas digitadas repetidas en cada
// página de APU.
function generateBudgetWithApuAnnexPdf({ project, budget, items, apuDataById, elaboroNombre, revisoNombre, company }) {
  const doc = new PDFDocument({ margin: 50, size: 'LETTER' });

  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try { doc.image(company.logoPath, 50, 45, { width: 90 }); } catch (e) { /* logo ilegible: se omite */ }
  }
  doc.font('Helvetica-Bold').fontSize(16).text(company ? company.companyName : 'Empresa', 160, 50);
  doc.moveDown(3);
  doc.fontSize(18).font('Helvetica-Bold').text('PRESUPUESTO', { align: 'center' });
  doc.moveDown(0.3);
  doc.fontSize(11).font('Helvetica').text(project?.name || '', { align: 'center' });
  doc.moveDown(1);

  sectionTitle(doc, 'Resumen de ítems');
  const tableTop = doc.y + 5;
  const colX = { code: 50, desc: 105, unit: 275, qty: 313, unitCost: 365, total: 460 };
  doc.font('Helvetica-Bold').fontSize(9);
  doc.text('Código', colX.code, tableTop);
  doc.text('Descripción', colX.desc, tableTop);
  doc.text('Unidad', colX.unit, tableTop);
  doc.text('Cant.', colX.qty, tableTop);
  doc.text('Vr. Unit.', colX.unitCost, tableTop);
  doc.text('Vr. Total', colX.total, tableTop);
  doc.moveTo(50, tableTop + 14).lineTo(545, tableTop + 14).stroke();

  let y = tableTop + 20;
  doc.font('Helvetica').fontSize(9);
  let total = 0;
  const budgetDescWidth = 160;
  items.forEach((item) => {
    // Alto de fila dinámico — mismo criterio que generateQuotationPdf: una descripción larga no
    // debe quedar escrita encima de la fila siguiente.
    const rowHeight = Math.max(18, doc.heightOfString(item.description, { width: budgetDescWidth }) + 4);
    if (y + rowHeight > 720) { doc.addPage(); y = 50; }
    const apuCode = item.apuId ? (apuDataById.get(item.apuId)?.apu.code || '-') : '-';
    doc.text(apuCode, colX.code, y, { width: 50 });
    doc.text(item.description, colX.desc, y, { width: budgetDescWidth });
    doc.text(item.unit, colX.unit, y);
    doc.text(String(item.quantity), colX.qty, y);
    doc.text(money(item.unitCost), colX.unitCost, y);
    doc.text(money(item.totalCost), colX.total, y);
    total += Number(item.totalCost);
    y += rowHeight;
  });
  y += 8;
  doc.moveTo(350, y).lineTo(545, y).stroke();
  y += 8;
  doc.font('Helvetica-Bold').fontSize(11).text(`TOTAL PRESUPUESTO: ${money(total)}`, 300, y, { align: 'right', width: 245 });

  const withApu = items.filter((it) => it.apuId && apuDataById.has(it.apuId));
  if (withApu.length) {
    doc.addPage();
    doc.font('Helvetica-Bold').fontSize(14).text('ANEXO: ANÁLISIS DE PRECIOS UNITARIOS', { align: 'center' });
    doc.moveDown(1);
    withApu.forEach((item, idx) => {
      if (idx > 0) doc.addPage();
      const data = apuDataById.get(item.apuId);
      drawApuAnalysis(doc, data, { itemLabel: item.description, elaboroNombre, revisoNombre, company });
    });
  }

  doc.end();
  return doc;
}

// Etiquetas bilingües del PDF de orden de compra: a diferencia de los demás PDF de la app (todos
// en español fijo), este respeta el idioma activo en la interfaz (lang: 'es'|'en'), enviado por el
// frontend según i18n.language en el momento de exportar.
const PO_LABELS = {
  es: {
    title: 'ORDEN DE COMPRA',
    orderNumber: 'No.',
    date: 'Fecha de emisión',
    supplierSection: 'Datos del proveedor',
    name: 'Razón social',
    nit: 'NIT',
    phone: 'Teléfono',
    email: 'Correo',
    address: 'Dirección',
    itemsSection: 'Ítems',
    code: 'Código',
    description: 'Descripción',
    unit: 'Unidad',
    ordered: 'Cant. Ord.',
    delivered: 'Cant. Ent.',
    unitValue: 'Vr. Unit.',
    total: 'Vr. Total',
    subtotal: 'Subtotal',
    tax: 'IVA',
    retention: 'Retención en la fuente',
    grandTotal: 'TOTAL GENERAL',
    status: 'Estado de la orden',
    statusOpen: 'Abierta',
    statusPartial: 'Parcial (en ejecución)',
    statusClosed: 'Cerrada',
    statusClosedShortage: 'Cerrada con faltantes',
    shortageReason: 'Motivo del faltante',
    elaborated: 'Elaboró',
    authorized: 'Autorizó',
    dateLabel: 'Fecha',
  },
  en: {
    title: 'PURCHASE ORDER',
    orderNumber: 'No.',
    date: 'Issue date',
    supplierSection: 'Supplier information',
    name: 'Company name',
    nit: 'Tax ID',
    phone: 'Phone',
    email: 'Email',
    address: 'Address',
    itemsSection: 'Items',
    code: 'Code',
    description: 'Description',
    unit: 'Unit',
    ordered: 'Ord. Qty.',
    delivered: 'Deliv. Qty.',
    unitValue: 'Unit Value',
    total: 'Total Value',
    subtotal: 'Subtotal',
    tax: 'VAT',
    retention: 'Withholding tax',
    grandTotal: 'GRAND TOTAL',
    status: 'Order status',
    statusOpen: 'Open',
    statusPartial: 'Partial (in progress)',
    statusClosed: 'Closed',
    statusClosedShortage: 'Closed with shortages',
    shortageReason: 'Shortage reason',
    elaborated: 'Prepared by',
    authorized: 'Authorized by',
    dateLabel: 'Date',
  },
};

// Orden de compra: encabezado con branding + consecutivo, datos del proveedor (de Terceros si
// está vinculada, o solo el nombre libre si no), tabla de ítems con cantidad entregada vs.
// ordenada, totales, estado (con motivo del faltante si aplica) y firmas. Este documento se le
// entrega al proveedor: NO lleva el proyecto ni el cliente final al que está destinada la compra
// (información interna que el proveedor no debe conocer). items: [{ code, name, unit,
// quantityOrdered, delivered, unitPrice, totalValue }] (ver exportPdf en
// purchaseOrderController.js).
// Paleta de marca del PDF: mismo azul primario que usa el sidebar de la app (bg-blue-600/700),
// llevado a un tono un poco más oscuro para que el texto blanco tenga buen contraste sobre la
// franja de encabezado impresa.
const PO_COLORS = {
  brand: '#1e40af',
  brandLight: '#eff6ff',
  border: '#e2e8f0',
  dark: '#0f172a',
  muted: '#64748b',
  rowAlt: '#f8fafc',
  white: '#ffffff',
};

// Mismos colores que STATUS_COLORS del badge de estado en el frontend (PurchaseOrdersPage.jsx),
// llevados a versión clara-de-fondo/oscura-de-texto para imprimirse legible como badge en el PDF.
const PO_STATUS_BADGE = {
  abierta: { bg: '#fef3c7', text: '#92400e' },
  parcial: { bg: '#dbeafe', text: '#1e40af' },
  cerrada: { bg: '#dcfce7', text: '#166534' },
  cerrada_con_faltantes: { bg: '#fee2e2', text: '#991b1b' },
};

function poBrandHeading(doc, text, y) {
  doc.rect(50, y, 4, 14).fill(PO_COLORS.brand);
  doc.fillColor(PO_COLORS.dark).font('Helvetica-Bold').fontSize(12).text(text, 62, y - 1);
  doc.fillColor(PO_COLORS.dark).font('Helvetica').fontSize(9);
  return y + 22;
}

// Orden de compra: layout moderno con franja de marca en el encabezado (logo + datos de la
// empresa a la izquierda, título/consecutivo/badge de estado a la derecha), tarjeta de
// proveedor a todo el ancho, y tabla de ítems con encabezado de color, filas en cebra y altura DINÁMICA
// por fila (ver comentario en el loop de abajo: esto es lo que corrige el bug de filas
// sobrepuestas cuando una descripción larga envuelve a más de una línea). items: [{ code, name,
// unit, quantityOrdered, delivered, unitPrice, totalValue }] (ver exportPdf en
// purchaseOrderController.js).
function generatePurchaseOrderPdf({ order, items, company, lang = 'es', totals, preparedByName }) {
  const L = PO_LABELS[lang] || PO_LABELS.es;
  const C = PO_COLORS;
  const doc = new PDFDocument({ margin: 50, size: 'LETTER' });

  // Franja de encabezado
  const HEADER_H = 110;
  doc.rect(0, 0, doc.page.width, HEADER_H).fill(C.brand);
  let textX = 50;
  let textW = 240;
  // Logo agrandado (antes 70x60/imagen 60x50).
  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.roundedRect(50, 15, 90, 80, 4).fill(C.white);
      doc.image(company.logoPath, 55, 20, { fit: [80, 70], align: 'center', valign: 'center' });
      textX = 152;
      textW = 190;
    } catch (e) { /* logo ilegible: se omite */ }
  }
  // El nombre de la empresa es de longitud variable por tenant y puede envolver a más de una
  // línea (ver mismo problema, resuelto igual, en la tabla de ítems más abajo): las líneas de
  // NIT/dirección/teléfono se ubican DESPUÉS de medir cuánto ocupó realmente el nombre, en vez de
  // en offsets fijos, para no terminar escritas encima de un nombre largo.
  const companyNameText = company ? company.companyName : 'Empresa';
  doc.font('Helvetica-Bold').fontSize(16);
  const nameH = doc.heightOfString(companyNameText, { width: textW });
  doc.fillColor(C.white).text(companyNameText, textX, 30, { width: textW });
  let infoY = 30 + nameH + 3;
  doc.font('Helvetica').fontSize(8.5).fillColor('#dbeafe');
  [company?.nit ? `NIT: ${company.nit}` : '', company?.address || '', company?.phone || '']
    .filter(Boolean)
    .forEach((line) => { doc.text(line, textX, infoY, { width: textW }); infoY += 12; });

  doc.fillColor(C.white).font('Helvetica-Bold').fontSize(16).text(L.title, 300, 30, { width: 245, align: 'right' });
  doc.font('Helvetica').fontSize(9).fillColor('#dbeafe')
    .text(`${L.orderNumber} ${order.orderNumber || '-'}`, 300, 54, { width: 245, align: 'right' })
    .text(`${L.date}: ${order.date}`, 300, 68, { width: 245, align: 'right' });

  const STATUS_LABEL = {
    abierta: L.statusOpen,
    parcial: L.statusPartial,
    cerrada: L.statusClosed,
    cerrada_con_faltantes: L.statusClosedShortage,
  };
  const badge = PO_STATUS_BADGE[order.status] || PO_STATUS_BADGE.abierta;
  const badgeLabel = STATUS_LABEL[order.status] || order.status;
  doc.font('Helvetica-Bold').fontSize(8);
  const badgeW = doc.widthOfString(badgeLabel) + 16;
  const badgeX = 545 - badgeW;
  doc.roundedRect(badgeX, 84, badgeW, 16, 8).fill(badge.bg);
  doc.fillColor(badge.text).text(badgeLabel, badgeX, 88, { width: badgeW, align: 'center' });

  // Tarjeta de proveedor, a todo el ancho. Ya no lleva una tarjeta de proyecto al lado: este PDF
  // se le entrega al proveedor, y el proyecto/cliente final al que está destinada la compra es
  // información interna que el proveedor no debe conocer.
  const boxY = HEADER_H + 20;
  const boxH = 108;
  const boxW = 495;
  doc.roundedRect(50, boxY, boxW, boxH, 6).fillAndStroke(C.brandLight, C.border);
  doc.fillColor(C.brand).font('Helvetica-Bold').fontSize(10).text(L.supplierSection, 62, boxY + 12, { width: boxW - 24 });
  doc.fillColor(C.dark).font('Helvetica').fontSize(8.5);
  const supplierParty = order.supplierParty;
  let sy = boxY + 30;
  [
    `${L.name}: ${supplierParty?.name || order.supplier}`,
    `${L.nit}: ${supplierParty?.nit || '-'}`,
    `${L.phone}: ${supplierParty?.phone || '-'}`,
    `${L.email}: ${supplierParty?.email || '-'}`,
    `${L.address}: ${supplierParty?.address || '-'}`,
  ].forEach((line) => { doc.text(line, 62, sy, { width: boxW - 24 }); sy += 14; });

  doc.fillColor(C.dark).strokeColor('#000000');
  let itemsHeadingY = poBrandHeading(doc, L.itemsSection, boxY + boxH + 20);

  const colX = { code: 50, desc: 95, unit: 245, ordered: 292, delivered: 345, unitValue: 405, total: 475 };
  const colW = { code: 43, desc: 148, unit: 45, ordered: 51, delivered: 58, unitValue: 68, total: 70 };
  // Alto de fila FIJO (18pt) era el bug original: si item.name envolvía a más de una línea dentro
  // de sus 148pt de ancho, la fila siguiente arrancaba 18pt después de todos modos, quedando
  // escrita encima del texto que ya se había desbordado — de ahí las filas sobrepuestas e
  // ilegibles con descripciones largas. Acá el alto de cada fila se mide con heightOfString ANTES
  // de dibujarla (el máximo entre las columnas que pueden envolver texto), y el salto de página
  // también se decide antes de dibujar en base a ese alto real — así nunca se corta una fila a la
  // mitad entre dos páginas, sin importar cuántos ítems tenga la orden.
  const ITEMS_BOTTOM_LIMIT = 730; // margen inferior de la página (margin:50, alto carta 792)
  const ROW_PADDING = 10;
  const HEADER_ROW_H = 22;

  function drawItemsTableHeader(yPos) {
    doc.rect(50, yPos, 495, HEADER_ROW_H).fill(C.brand);
    doc.fillColor(C.white).font('Helvetica-Bold').fontSize(8);
    const ty = yPos + 7;
    doc.text(L.code, colX.code, ty, { width: colW.code });
    doc.text(L.description, colX.desc, ty, { width: colW.desc });
    doc.text(L.unit, colX.unit, ty, { width: colW.unit });
    doc.text(L.ordered, colX.ordered, ty, { width: colW.ordered });
    doc.text(L.delivered, colX.delivered, ty, { width: colW.delivered });
    doc.text(L.unitValue, colX.unitValue, ty, { width: colW.unitValue });
    doc.text(L.total, colX.total, ty, { width: colW.total });
    doc.fillColor(C.dark).font('Helvetica').fontSize(8);
    return yPos + HEADER_ROW_H + 2;
  }

  let y = drawItemsTableHeader(itemsHeadingY);
  items.forEach((item, idx) => {
    const codeText = item.code || '-';
    const rowHeight = ROW_PADDING + Math.max(
      10,
      doc.heightOfString(codeText, { width: colW.code }),
      doc.heightOfString(item.name, { width: colW.desc }),
      doc.heightOfString(item.unit, { width: colW.unit })
    );
    if (y + rowHeight > ITEMS_BOTTOM_LIMIT) {
      doc.addPage();
      y = drawItemsTableHeader(50);
    }
    if (idx % 2 === 1) doc.rect(50, y - 5, 495, rowHeight).fill(C.rowAlt);
    doc.fillColor(C.dark).font('Helvetica').fontSize(8);
    doc.text(codeText, colX.code, y, { width: colW.code });
    doc.text(item.name, colX.desc, y, { width: colW.desc });
    doc.text(item.unit, colX.unit, y, { width: colW.unit });
    doc.text(String(Number(item.quantityOrdered)), colX.ordered, y, { width: colW.ordered });
    doc.text(String(Number(item.delivered || 0)), colX.delivered, y, { width: colW.delivered });
    doc.text(money(item.unitPrice), colX.unitValue, y, { width: colW.unitValue });
    doc.text(money(item.totalValue), colX.total, y, { width: colW.total });
    doc.strokeColor(C.border).moveTo(50, y + rowHeight - 5).lineTo(545, y + rowHeight - 5).stroke();
    y += rowHeight;
  });
  doc.strokeColor('#000000');

  // totals lo calcula el controlador (mismo cálculo que ve la pantalla de detalle, ver
  // purchaseOrderService#computeOrderTotals); este fallback solo cubre llamadas directas al
  // servicio sin ese dato (scripts de prueba).
  const T = totals || items.reduce((acc, it) => {
    acc.subtotal += Number(it.totalValue);
    acc.vatTotal += Number(it.totalValue) * (Number(it.vatPercent ?? 19) / 100);
    return acc;
  }, { subtotal: 0, vatTotal: 0, retentionAmount: 0, grandTotal: 0 });
  if (!totals) T.grandTotal = T.subtotal + T.vatTotal - T.retentionAmount;
  const hasRetention = Number(T.retentionAmount) > 0;

  // El bloque de totales ocupa ~92pt (3 renglones) o ~108pt (4, con retención): si la última fila
  // de ítems terminó cerca del límite de la página, se reserva espacio en una página nueva en vez
  // de escribir más allá del margen inferior (donde quedaría invisible/cortado).
  const totalsH = hasRetention ? 90 : 72;
  if (y + totalsH + 20 > ITEMS_BOTTOM_LIMIT + 12) { doc.addPage(); y = 50; }
  y += 12;
  const totalsW = 245;
  const totalsX = 300;
  doc.roundedRect(totalsX, y, totalsW, totalsH, 6).fillAndStroke(C.brandLight, C.border);
  doc.strokeColor('#000000');
  doc.fillColor(C.dark).font('Helvetica').fontSize(9);
  let ty = y + 10;
  doc.text(`${L.subtotal}: ${money(T.subtotal)}`, totalsX + 12, ty, { width: totalsW - 24, align: 'right' });
  ty += 17;
  doc.text(`${L.tax}: ${money(T.vatTotal)}`, totalsX + 12, ty, { width: totalsW - 24, align: 'right' });
  ty += 17;
  if (hasRetention) {
    doc.fillColor('#991b1b').text(`${L.retention}: -${money(T.retentionAmount)}`, totalsX + 12, ty, { width: totalsW - 24, align: 'right' });
    doc.fillColor(C.dark);
    ty += 17;
  }
  doc.strokeColor(C.border).moveTo(totalsX + 12, ty).lineTo(totalsX + totalsW - 12, ty).stroke();
  doc.strokeColor('#000000');
  ty += 6;
  doc.fillColor(C.brand).font('Helvetica-Bold').fontSize(12).text(`${L.grandTotal}: ${money(T.grandTotal)}`, totalsX + 12, ty, { width: totalsW - 24, align: 'right' });
  y += totalsH + 20;

  if (order.status === 'cerrada_con_faltantes' && order.closureReason) {
    doc.fillColor(PO_STATUS_BADGE.cerrada_con_faltantes.text).font('Helvetica-Bold').fontSize(9)
      .text(`${L.shortageReason}: `, 50, y, { continued: true })
      .font('Helvetica').text(order.closureReason);
    y = doc.y + 12;
  }
  doc.fillColor(C.dark);

  // Bloque de firmas: solo dos campos, cada uno con el nombre de la persona (sin cargo ni otro
  // dato). "Elaboró" es quien generó la orden (preparedByName, ver exportPdf en
  // purchaseOrderController.js); "Autorizó" es el gerente configurado en Administración > Datos de
  // la Empresa (company.managerName, un único valor por empresa/tenant, no un usuario del sistema).
  doc.y = y;
  if (doc.y > 680) { doc.addPage(); doc.y = 50; }
  let sigY = doc.y + 10;
  doc.strokeColor(C.border).moveTo(50, sigY - 6).lineTo(545, sigY - 6).stroke();
  doc.strokeColor('#000000');
  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.dark);
  doc.text(L.elaborated, 50, sigY, { width: 220 });
  doc.text(L.authorized, 320, sigY, { width: 220 });
  sigY += 16;
  doc.font('Helvetica').fontSize(10).fillColor(C.dark);
  doc.text(preparedByName || '-', 50, sigY, { width: 220 });
  doc.text(company?.managerName || '-', 320, sigY, { width: 220 });
  doc.fillColor('#000');

  doc.end();
  return doc;
}

// Tabla de datos clave (etiqueta | valor) al inicio del contrato — mismas filas y mismo orden que
// dibuja contractDocService.js en Word, a partir de content.infoTable (ver
// contractTemplates.js#buildPersonalInfoTable y afines). Las filas marcadas `changed` (otrosí) se
// resaltan en negrita/color para que el cambio salte a la vista sin perder el valor original.
function drawContractInfoTable(doc, infoTable) {
  if (!infoTable || !infoTable.length) return;
  const startX = doc.page.margins.left;
  // Ancho de la etiqueta fijo (le alcanza a las etiquetas más largas de la tabla); el valor toma
  // TODO el resto del ancho útil de la página, para que la tabla llegue hasta el margen derecho
  // igual que el resto del documento, en vez de quedar angosta a la izquierda.
  const labelWidth = 220;
  const totalWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const valueWidth = totalWidth - labelWidth;
  doc.strokeColor('#cccccc');
  infoTable.forEach((r) => {
    doc.font('Helvetica-Bold').fontSize(9);
    const labelHeight = doc.heightOfString(r.label, { width: labelWidth - 10 });
    doc.font('Helvetica').fontSize(9);
    const valueHeight = doc.heightOfString(r.value || '-', { width: valueWidth - 10 });
    const rowHeight = Math.max(labelHeight, valueHeight) + 8;
    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;
    doc.rect(startX, y, totalWidth, rowHeight).stroke();
    doc.moveTo(startX + labelWidth, y).lineTo(startX + labelWidth, y + rowHeight).stroke();
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text(r.label, startX + 5, y + 4, { width: labelWidth - 10 });
    doc.font(r.changed ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor(r.changed ? '#b45309' : '#000000')
      .text(r.value || '-', startX + labelWidth + 5, y + 4, { width: valueWidth - 10 });
    doc.y = y + rowHeight;
  });
  doc.strokeColor('#000000').fillColor('#000000').font('Helvetica');
  // Cada fila termina posicionando el cursor x en la columna de valor (startX + labelWidth + 5);
  // sin este reset, el párrafo que sigue (dibujado sin x explícito) hereda esa x residual y queda
  // angosto y corrido a la derecha en vez de arrancar en el margen izquierdo a ancho completo.
  doc.x = startX;
  doc.moveDown(1);
}

// Contrato/otrosí de personal: mismo membrete simple que cotizaciones/APU (logo + datos de la
// empresa), tabla de datos clave, cuerpo de párrafos justificados por cláusula, y firmas al final.
// `content` es la estructura genérica que arma contractTemplates.js#buildContractContent — la
// misma que consume contractDocService.js para el .docx, así que el texto legal vive en un solo
// lugar. `signature` es opcional — { dataUrl, signerName, signedAt, ip } — ver
// contractSignatureService.js#signDocument: cuando viene, se agrega al final del MISMO documento
// un bloque de certificación con la firma dibujada + metadatos, en vez de generar un PDF aparte.
function generateContractPdf(content, company, signature) {
  const doc = new PDFDocument({ margin: 50 });

  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84)
    .text(company?.phone || '', 160, 98);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(15).font('Helvetica-Bold').text(content.documentTitle, { align: 'center' });
  doc.moveDown(1);

  drawContractInfoTable(doc, content.infoTable);

  doc.fontSize(10).font('Helvetica').text(content.intro, { align: 'justify' });
  doc.moveDown(0.8);

  content.clauses.forEach((clause) => {
    if (doc.y > 700) doc.addPage();
    doc.font('Helvetica-Bold').fontSize(10).text(clause.heading);
    doc.font('Helvetica').fontSize(10).text(clause.body, { align: 'justify' });
    doc.moveDown(0.6);
  });

  if (doc.y > 620) doc.addPage();
  doc.moveDown(1);
  doc.fontSize(10).text(`Para constancia, se firma en ${content.signCity || '_______________'}, a los ${content.signDate || '_______________'}.`);
  doc.moveDown(2);

  content.signatureBlock.forEach((sig) => {
    if (doc.y > 680) doc.addPage();
    doc.text('_______________________');
    doc.font('Helvetica-Bold').text(sig.role);
    doc.font('Helvetica').text(sig.name || '-');
    if (sig.idLabel) doc.text(`${sig.idLabel} ${sig.idValue || '-'}`);
    doc.moveDown(1.5);
  });

  // Certificado de firma digital (ver contractSignatureService.js#signDocument): se agrega al
  // final del MISMO documento en vez de generar un PDF aparte, para que quede una sola versión
  // "firmada" trazable. La firma dibujada llega como data URL (PNG) desde el canvas del navegador.
  if (signature) {
    if (doc.y > 600) doc.addPage();
    doc.moveDown(1);
    sectionTitle(doc, 'Certificado de firma electrónica');
    if (signature.dataUrl) {
      try {
        const base64 = signature.dataUrl.split(',')[1] || signature.dataUrl;
        const imgBuffer = Buffer.from(base64, 'base64');
        ensureSpace(doc, 90);
        doc.rect(doc.x, doc.y, 200, 80).stroke('#e5e7eb');
        doc.image(imgBuffer, doc.x, doc.y, { fit: [200, 80], align: 'center', valign: 'center' });
        doc.y += 88;
      } catch (e) { /* imagen de firma ilegible: se omite, el certificado de texto sigue siendo válido */ }
    }
    doc.font('Helvetica').fontSize(9)
      .text(`Firmado electrónicamente por: ${signature.signerName}`)
      .text(`Fecha y hora: ${signature.signedAt instanceof Date ? signature.signedAt.toLocaleString('es-CO') : signature.signedAt}`)
      .text(`Dirección IP: ${signature.ip || 'No disponible'}`);
  }

  doc.end();
  return doc;
}

// Reporte de un cálculo laboral desglosado por conceptos (nómina o liquidación) — un solo
// generador cubre los dos reportes sin duplicar el layout. Dos formas de breakdown.total posibles:
// liquidación (severanceService.js#calculateSeverance) sigue devolviendo la lista plana
// `conceptos: [{concepto, formula, valor}]`; nómina (payrollService.js#calculatePayroll, desde la
// Fase 2 de horas extra/deducciones) devuelve `devengados`/`deducciones` agrupados, para mostrar
// el neto a pagar después de salud/pensión/fondo de solidaridad en vez de un solo total mezclado.
function generateLaborCalculationPdf({ title, employee, company, breakdown, meta }) {
  const doc = new PDFDocument({ margin: 50 });

  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84)
    .text(company?.phone || '', 160, 98);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(15).font('Helvetica-Bold').text(title, { align: 'center' });
  doc.moveDown(1);

  doc.fontSize(10).font('Helvetica-Bold').text('Trabajador: ', { continued: true }).font('Helvetica').text(employee?.name || '-');
  if (employee?.documentNumber) {
    doc.font('Helvetica-Bold').text('Documento: ', { continued: true }).font('Helvetica').text(String(employee.documentNumber));
  }
  (meta || []).forEach(({ label, value }) => {
    doc.font('Helvetica-Bold').text(`${label}: `, { continued: true }).font('Helvetica').text(String(value));
  });
  doc.moveDown(1);

  const drawConceptLine = (c) => {
    if (doc.y > 700) doc.addPage();
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(c.concepto, { continued: true });
    doc.font('Helvetica').text(`   ${money(c.valor)}`, { align: 'right' });
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#555').text(c.formula);
    doc.fillColor('#000').fontSize(10);
    doc.moveDown(0.5);
  };

  if (breakdown.devengados) {
    sectionTitle(doc, 'Devengados');
    breakdown.devengados.forEach(drawConceptLine);
    doc.font('Helvetica-Bold').fontSize(11).text(`Total devengado: ${money(breakdown.totalDevengado)}`, { align: 'right' });
    doc.moveDown(0.5);

    if (breakdown.overtimeWarning) {
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#b45309').text(`⚠ ${breakdown.overtimeWarning}`);
      doc.fillColor('#000').fontSize(10);
      doc.moveDown(0.5);
    }

    sectionTitle(doc, 'Deducciones');
    if (breakdown.deducciones.length) {
      breakdown.deducciones.forEach(drawConceptLine);
    } else {
      doc.font('Helvetica').fontSize(10).text('Sin deducciones.');
      doc.moveDown(0.5);
    }
    doc.font('Helvetica-Bold').fontSize(11).text(`Total deducciones: ${money(breakdown.totalDeducciones)}`, { align: 'right' });

    doc.moveDown(0.5);
    doc.strokeColor('#1f2937').moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(13).text(`NETO A PAGAR: ${money(breakdown.total)}`, { align: 'right' });
  } else {
    sectionTitle(doc, 'Detalle del cálculo');
    breakdown.conceptos.forEach(drawConceptLine);

    doc.moveDown(0.5);
    doc.strokeColor('#1f2937').moveTo(50, doc.y).lineTo(545, doc.y).stroke();
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(13).text(`TOTAL: ${money(breakdown.total)}`, { align: 'right' });
  }

  doc.end();
  return doc;
}

// "Pagos al proyecto": resumen (bruto/retenciones por tipo/neto/saldo real) + listado de ingresos,
// para conciliar contra los certificados tributarios del cliente. Mismo criterio de layout que
// generateResourceConsolidationPdf (portada + secciones simples, sin tabla dibujada a mano con
// columnas fijas: con pocas filas por proyecto no se justifica esa complejidad extra).
function generateProjectPaymentsPdf({ project, summary, movements, company }) {
  const doc = new PDFDocument({ margin: 50 });

  reportCoverHeading(doc, {
    company,
    title: 'Pagos al Proyecto',
    project,
    subtitle: `Fecha: ${new Date().toISOString().slice(0, 10)}`,
  });

  sectionTitle(doc, 'Resumen');
  doc.text(`Valor ejecutado: ${money(summary.executedValue)}`);
  doc.text(`Total bruto reconocido: ${money(summary.totalGross)}`);
  doc.text(`Total retenciones: ${money(summary.totalWithholdings)}`);
  doc.text(`Total neto recibido: ${money(summary.totalNet)}`);
  doc.text(`Retenciones recuperables pendientes: ${money(summary.recoverablePending)}`);
  doc.font('Helvetica-Bold').text(`Saldo real: ${money(summary.saldoReal)}`);
  doc.font('Helvetica').text(`% pagado sobre lo ejecutado: ${summary.percentPaid}%`);

  sectionTitle(doc, 'Retenciones por tipo');
  if (!summary.withholdingsByType.length) {
    doc.text('Sin retenciones registradas.');
  } else {
    summary.withholdingsByType.forEach((w) => {
      ensureSpace(doc, 16);
      doc.text(`- ${w.typeName}: ${money(w.total)}`);
    });
  }

  sectionTitle(doc, 'Listado de pagos');
  movements.forEach((m) => {
    ensureSpace(doc, 40);
    doc.font('Helvetica-Bold').text(`${m.date}  —  ${money(m.amount)} (neto)`, { continued: false });
    doc.font('Helvetica').fontSize(9).fillColor('#555')
      .text(`${m.concept}${m.isWithholdingReturn ? ' (devolución de retención)' : ''} — Bruto: ${money(m.grossAmount ?? m.amount)} — Caja: ${m.CashBox?.name || '-'} — Registró: ${m.User?.name || '-'}`);
    if (m.withholdings?.length) {
      m.withholdings.forEach((w) => {
        doc.text(`    · ${w.typeName}: ${money(w.value)} (${Number(w.percent)}% sobre ${money(w.base)})${w.recoverable ? (w.returned ? ' — devuelta' : ' — pendiente de devolver') : ''}`);
      });
    }
    doc.fillColor('#000').fontSize(10);
    doc.moveDown(0.3);
  });
  if (!movements.length) doc.text('Sin pagos registrados en el rango seleccionado.');

  doc.end();
  return doc;
}

// Reporte de Gastos Administrativos Generales: sin proyecto (reportCoverHeading exige un `project`
// con `.name`, así que se le pasa uno vacío para reusarla tal cual, sin bifurcar esa función).
// Mismo criterio de layout que generateProjectPaymentsPdf: portada + secciones simples.
function generateAdminExpenseReportPdf({ report, filters, company }) {
  const doc = new PDFDocument({ margin: 50 });

  const rangeLabel = filters?.from || filters?.to
    ? `Del ${filters.from || '...'} al ${filters.to || '...'}`
    : 'Todo el histórico';
  reportCoverHeading(doc, {
    company,
    title: 'Reporte de Gastos Administrativos Generales',
    project: { name: '' },
    subtitle: rangeLabel,
  });

  sectionTitle(doc, 'Totales por categoría');
  report.totalsByCategory.forEach((c) => {
    ensureSpace(doc, 16);
    doc.text(`- ${c.categoryName}: ${money(c.total)}`);
  });
  doc.font('Helvetica-Bold').text(`TOTAL GENERAL: ${money(report.totalGeneral)}`);
  doc.font('Helvetica');

  sectionTitle(doc, 'Totales por mes');
  if (!report.monthlyTotals.length) {
    doc.text('Sin gastos registrados en el rango seleccionado.');
  } else {
    report.monthlyTotals.forEach((m) => {
      ensureSpace(doc, 16);
      doc.text(`- ${m.month}: ${money(m.total)}`);
    });
  }

  sectionTitle(doc, 'Detalle de gastos');
  report.rows.forEach((e) => {
    ensureSpace(doc, 30);
    doc.font('Helvetica-Bold').text(`${e.date}  —  ${money(e.amount)}  —  ${e.adminCategory?.name || 'Sin categoría'}`);
    doc.font('Helvetica').fontSize(9).fillColor('#555')
      .text(`${e.description || ''} — Proveedor: ${e.supplierParty?.name || e.vendorName || '-'} — Caja: ${e.CashBox?.name || '-'}${e.Employee ? ` — Trabajador: ${e.Employee.name}` : ''}`);
    doc.fillColor('#000').fontSize(10);
    doc.moveDown(0.3);
  });
  if (!report.rows.length) doc.text('Sin gastos registrados en el rango seleccionado.');

  doc.end();
  return doc;
}

// Encabezado de membrete compartido por los dos comprobantes de abajo — mismo layout (logo +
// nombre/NIT/dirección/teléfono a coordenadas fijas) que ya usan generateContractPdf y
// generateLaborCalculationPdf, repetido acá en vez de extraído a un helper común para no tocar esos
// generadores ya probados (ver el criterio de la tarea: no cambiar otros módulos si no hace falta).
function drawReceiptLetterhead(doc, company, title) {
  if (company && company.logoPath && require('fs').existsSync(company.logoPath)) {
    try {
      doc.image(company.logoPath, 50, 45, { width: 90 });
    } catch (e) { /* si el logo no puede leerse, se omite sin romper la generación */ }
  }
  doc.fontSize(16).font('Helvetica-Bold').text(company ? company.companyName : 'Empresa', 160, 50);
  doc.fontSize(9).font('Helvetica').fillColor('#555')
    .text(company?.nit ? `NIT: ${company.nit}` : '', 160, 70)
    .text(company?.address || '', 160, 84)
    .text(company?.phone || '', 160, 98);
  doc.fillColor('#000');

  doc.moveDown(3);
  doc.fontSize(15).font('Helvetica-Bold').text(title, { align: 'center' });
  doc.moveDown(1);
}

// Línea de firma en blanco (para firmar a mano sobre el PDF impreso) por cada rol — mismo trazo
// "_______________________" + rol que ya usa generateContractPdf para su bloque de firmas. Si el
// rol YA tiene una firma digital registrada (ver voucherSignatureService.js: firmada dentro de la
// app o por el enlace público), se dibuja la imagen de la firma + quién y cuándo en vez de la línea
// en blanco — el comprobante sigue siendo UN solo PDF generado en vivo, nunca dos versiones.
// `roles` es [{ role, label }]; `signaturesByRole` es un Map<role, { signerName, signaturePath,
// signedAt }> (vacío si nadie firmó ningún rol todavía).
function drawSignatureLines(doc, roles, signaturesByRole = new Map()) {
  if (doc.y > 600) doc.addPage();
  doc.moveDown(2);
  const totalWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colWidth = totalWidth / roles.length;
  const y = doc.y;
  let blockHeight = 40;
  roles.forEach(({ role, label }, i) => {
    const x = doc.page.margins.left + i * colWidth;
    const sig = signaturesByRole.get(role);
    if (sig?.signaturePath) {
      let colY = y;
      const abs = path.join(UPLOAD_ROOT, sig.signaturePath);
      try {
        if (require('fs').existsSync(abs)) doc.image(abs, x + colWidth / 2 - 55, colY, { fit: [110, 45] });
      } catch (e) { /* imagen de firma ilegible: se omite, el texto de certificación sigue siendo válido */ }
      colY += 48;
      doc.font('Helvetica-Bold').fontSize(10).text(label, x, colY, { width: colWidth, align: 'center' });
      colY += 14;
      doc.font('Helvetica').fontSize(9).text(sig.signerName || '-', x, colY, { width: colWidth, align: 'center' });
      colY += 12;
      doc.font('Helvetica').fontSize(7.5).fillColor('#555')
        .text(`Firmado electrónicamente${sig.signedAt ? ` — ${new Date(sig.signedAt).toLocaleString('es-CO')}` : ''}`, x, colY, { width: colWidth, align: 'center' });
      doc.fillColor('#000');
      colY += 22;
      blockHeight = Math.max(blockHeight, colY - y);
    } else {
      doc.fontSize(10).font('Helvetica').text('_______________________', x, y, { width: colWidth, align: 'center' });
      doc.font('Helvetica-Bold').text(label, x, y + 16, { width: colWidth, align: 'center' });
    }
  });
  doc.y = y + blockHeight;
}

// Sello diagonal semitransparente para un comprobante anulado (ver Expense.js/CashBoxMovement.js:
// "anulado" = deletedAt, no un borrado real) — se superpone al final, sobre todo lo demás, para que
// sea imposible no verlo sin tapar el contenido (opacity baja). Solo en la página donde se dibuja
// (los comprobantes de este módulo nunca ocupan más de una), igual límite que el resto del archivo.
function drawVoidStamp(doc, text = 'ANULADO') {
  const { width, height } = doc.page;
  doc.save();
  doc.rotate(-30, { origin: [width / 2, height / 2] });
  doc.fontSize(70).font('Helvetica-Bold').fillColor('#dc2626').opacity(0.25);
  doc.text(text, 0, height / 2 - 35, { width, align: 'center' });
  doc.restore();
  doc.opacity(1).fillColor('#000');
}

// Comprobante de Egreso — se genera para CUALQUIER Expense recién creado, sin importar el punto de
// entrada (gastos.js#create, "Pasar a Gastos" en Órdenes de Compra, nómina/liquidación de personal
// administrativo): todos pasan por acá con los mismos datos ya persistidos en el registro, nunca
// recalculados — así que un gasto editado después siempre produce un comprobante actualizado (no
// hay ninguna copia cacheada del PDF que pueda quedar desincronizada, ver expenseController.js).
// Cada fila de la tabla se omite si el dato no existe (ver la especificación: "cuando exista el
// dato"), en vez de mostrar un "-" que no aporta nada en un comprobante formal.
function generateExpenseReceiptPdf({ expense, company, signatures = [] }) {
  const doc = new PDFDocument({ margin: 50 });
  const numberLabel = expense.expenseNumber
    ? `${expense.contractPrefix ? `${expense.contractPrefix}-` : ''}${expense.expenseNumber}`
    : expense.id.slice(0, 8).toUpperCase();
  drawReceiptLetterhead(doc, company, `COMPROBANTE DE EGRESO No. ${numberLabel}`);

  const beneficiary = expense.supplierParty?.name || expense.vendorName;
  const categoryLabel = expense.expenseType === 'administrativo'
    ? (expense.adminCategory?.name || null)
    : (CATEGORY_LABELS_ES[expense.category] || expense.category || null);

  const rows = [
    { label: 'Fecha', value: expense.date },
    beneficiary && { label: 'Beneficiario / Proveedor', value: beneficiary },
    expense.vendorNit && { label: 'NIT', value: expense.vendorNit },
    expense.description && { label: 'Concepto', value: expense.description },
    categoryLabel && { label: 'Categoría', value: categoryLabel },
    { label: 'Valor', value: money(expense.amount) },
    { label: 'Valor en letras', value: moneyToWords(expense.amount) },
    expense.CashBox?.name && { label: 'Caja de origen', value: expense.CashBox.name },
    expense.Project?.name && { label: 'Proyecto', value: expense.Project.name },
    expense.Project?.contractNumber && { label: 'No. de contrato', value: expense.Project.contractNumber },
  ].filter(Boolean);

  drawContractInfoTable(doc, rows);
  const signaturesByRole = new Map(signatures.filter((s) => s.status === 'firmado').map((s) => [s.role, s]));
  drawSignatureLines(doc, [
    { role: 'elaboro', label: 'Elaboró' },
    { role: 'aprobo', label: 'Aprobó' },
    { role: 'recibi_conforme', label: 'Recibí conforme' },
  ], signaturesByRole);
  if (expense.deletedAt) drawVoidStamp(doc);

  doc.end();
  return doc;
}

// Comprobante de Ingreso — se genera para CUALQUIER CashBoxMovement recién creado (ver
// cashBoxController.js#addMovement). Mismo criterio que el de egreso: lee del registro ya
// persistido, nunca de una copia cacheada, así que un ingreso editado después produce un
// comprobante con los datos actuales — pero SIEMPRE conserva su número (ver
// cashBoxMovementService.js#createMovement, que nunca lo reasigna al editar).
function generateCashIncomeReceiptPdf({ movement, company, signatures = [] }) {
  const doc = new PDFDocument({ margin: 50 });
  const numberLabel = movement.incomeNumber
    ? `${movement.contractPrefix ? `${movement.contractPrefix}-` : ''}${movement.incomeNumber}`
    : movement.id.slice(0, 8).toUpperCase();
  drawReceiptLetterhead(doc, company, `COMPROBANTE DE INGRESO No. ${numberLabel}`);

  const gross = movement.grossAmount != null ? Number(movement.grossAmount) : Number(movement.amount);
  const hasWithholdings = gross !== Number(movement.amount);

  const rows = [
    { label: 'Fecha', value: movement.date },
    movement.CashBox?.name && { label: 'Caja de destino', value: movement.CashBox.name },
    { label: 'Concepto', value: movement.concept },
    hasWithholdings && { label: 'Valor bruto', value: money(gross) },
    { label: hasWithholdings ? 'Valor neto' : 'Valor', value: money(movement.amount) },
    { label: 'Valor en letras', value: moneyToWords(movement.amount) },
    movement.User?.name && { label: 'Registrado por', value: movement.User.name },
    movement.Project?.name && { label: 'Proyecto', value: movement.Project.name },
    movement.Project?.contractNumber && { label: 'No. de contrato', value: movement.Project.contractNumber },
  ].filter(Boolean);

  drawContractInfoTable(doc, rows);

  if (movement.withholdings?.length) {
    sectionTitle(doc, 'Retenciones registradas');
    const whRows = movement.withholdings.map((w) => ({
      label: w.typeName,
      value: `Base ${money(w.base)} × ${Number(w.percent)}% = ${money(w.value)}${w.recoverable ? (w.returned ? ' (devuelta)' : ' (recuperable, pendiente)') : ''}`,
    }));
    drawContractInfoTable(doc, whRows);
  }

  const signaturesByRole = new Map(signatures.filter((s) => s.status === 'firmado').map((s) => [s.role, s]));
  drawSignatureLines(doc, [
    { role: 'entrego', label: 'Entregó' },
    { role: 'recibio', label: 'Recibió' },
  ], signaturesByRole);
  if (movement.deletedAt) drawVoidStamp(doc);

  doc.end();
  return doc;
}

const TRANSFER_STATUS_LABELS_ES = { en_transito: 'En tránsito', confirmado: 'Confirmado', rechazado: 'Rechazado' };

// Acta de traslado (Inventario de Materiales, ver materialTransferService.js) — mismo membrete y
// tabla de datos que los comprobantes de egreso/ingreso (drawReceiptLetterhead/drawContractInfoTable),
// un solo firmante ("Recibió" — drawSignatureLines ya soporta N roles, acá se usa con uno solo).
// `signature` es opcional — { status, signerName, signaturePath, signedAt } (ver
// materialSignatureService.js) — si no está firmado, queda la línea en blanco.
function generateMaterialTransferActaPdf({ transfer, company, signature }) {
  const doc = new PDFDocument({ margin: 50 });
  const numberLabel = transfer.transferNumber ? `TR-${transfer.transferNumber}` : transfer.id.slice(0, 8).toUpperCase();
  drawReceiptLetterhead(doc, company, `ACTA DE TRASLADO No. ${numberLabel}`);

  const rows = [
    { label: 'Fecha', value: transfer.date },
    { label: 'Bodega de origen', value: transfer.fromWarehouse?.name },
    { label: 'Bodega de destino', value: transfer.toWarehouse?.name },
    { label: 'Estado', value: TRANSFER_STATUS_LABELS_ES[transfer.status] || transfer.status },
    transfer.observations && { label: 'Observaciones', value: transfer.observations },
    transfer.shortageObservation && { label: 'Observación del faltante', value: transfer.shortageObservation },
    transfer.rejectionReason && { label: 'Motivo de rechazo', value: transfer.rejectionReason },
  ].filter(Boolean);
  drawContractInfoTable(doc, rows);

  sectionTitle(doc, 'Ítems');
  const lineRows = (transfer.lines || []).map((l) => ({
    label: l.Material?.name || '-',
    value: `Enviado ${Number(l.quantitySent)}${l.quantityReceived != null ? ` · Recibido ${Number(l.quantityReceived)}` : ''} · Costo unit. ${money(l.unitCost)}`,
  }));
  drawContractInfoTable(doc, lineRows);

  const signaturesByRole = new Map();
  if (signature?.status === 'firmado') signaturesByRole.set('recibio', signature);
  drawSignatureLines(doc, [{ role: 'recibio', label: 'Recibió' }], signaturesByRole);

  doc.end();
  return doc;
}

// Recibo de entrega de material (salida, ver materialIssueService.js) — mismo membrete/tabla que el
// resto de comprobantes de este archivo. numberLabel usa el prefijo del contrato del proyecto
// destino, igual criterio que los comprobantes de egreso/ingreso (expense.contractPrefix). El
// receptor es un trabajador de Personal o una persona externa (nombre/cédula/celular/correo),
// nunca los dos — se arma una sola fila "Recibió" con los datos que apliquen.
function generateMaterialIssuePdf({ issue, company, signature }) {
  const doc = new PDFDocument({ margin: 50 });
  const numberLabel = issue.issueNumber
    ? `${issue.contractPrefix ? `${issue.contractPrefix}-` : ''}${issue.issueNumber}`
    : issue.id.slice(0, 8).toUpperCase();
  drawReceiptLetterhead(doc, company, `RECIBO DE ENTREGA DE MATERIAL No. ${numberLabel}`);

  const receiverLabel = issue.receiverType === 'empleado'
    ? (issue.receiverEmployee?.name || '-')
    : [issue.receiverExternalName, issue.receiverExternalCedula && `C.C. ${issue.receiverExternalCedula}`].filter(Boolean).join(' — ');

  const rows = [
    { label: 'Fecha', value: issue.date },
    { label: 'Bodega de origen', value: issue.fromWarehouse?.name },
    { label: 'Destino', value: issue.Project?.name || issue.freeTextDestination },
    issue.Project?.contractNumber && { label: 'No. de contrato', value: issue.Project.contractNumber },
    { label: 'Recibe', value: receiverLabel },
    issue.receiverExternalPhone && { label: 'Celular', value: issue.receiverExternalPhone },
    issue.rejectionReason && { label: 'Motivo de rechazo', value: issue.rejectionReason },
  ].filter(Boolean);
  drawContractInfoTable(doc, rows);

  sectionTitle(doc, 'Ítems');
  const lineRows = (issue.lines || []).map((l) => ({
    label: l.Material?.name || '-',
    value: `Cantidad ${Number(l.quantity)} · Costo unit. ${money(l.unitCost)}${l.salePriceUnit != null ? ` · Precio de venta unit. ${money(l.salePriceUnit)}` : ''}`,
  }));
  drawContractInfoTable(doc, lineRows);

  const signaturesByRole = new Map();
  if (signature?.status === 'firmado') signaturesByRole.set('recibio', signature);
  drawSignatureLines(doc, [{ role: 'recibio', label: 'Recibí conforme' }], signaturesByRole);
  if (issue.status === 'rechazado') drawVoidStamp(doc, 'RECHAZADO');

  doc.end();
  return doc;
}

const RETURN_STATUS_LABELS_ES = { pendiente_firma: 'Pendiente de firma', firmado: 'Firmado', rechazado: 'Rechazado' };

// Acta de devolución de material (ver materialReturnService.js) — mismo patrón que los demás
// comprobantes de este archivo, un solo firmante ("Entregó": quien hace la devolución).
function generateMaterialReturnPdf({ materialReturn, company, signature }) {
  const doc = new PDFDocument({ margin: 50 });
  const numberLabel = materialReturn.returnNumber
    ? `${materialReturn.contractPrefix ? `${materialReturn.contractPrefix}-` : ''}${materialReturn.returnNumber}`
    : materialReturn.id.slice(0, 8).toUpperCase();
  drawReceiptLetterhead(doc, company, `ACTA DE DEVOLUCIÓN DE MATERIAL No. ${numberLabel}`);

  const rows = [
    { label: 'Fecha', value: materialReturn.date },
    { label: 'Bodega que recibe', value: materialReturn.toWarehouse?.name },
    materialReturn.Project?.name && { label: 'Proyecto', value: materialReturn.Project.name },
    materialReturn.Project?.contractNumber && { label: 'No. de contrato', value: materialReturn.Project.contractNumber },
    { label: 'Estado', value: RETURN_STATUS_LABELS_ES[materialReturn.status] || materialReturn.status },
    materialReturn.rejectionReason && { label: 'Motivo de rechazo', value: materialReturn.rejectionReason },
  ].filter(Boolean);
  drawContractInfoTable(doc, rows);

  sectionTitle(doc, 'Ítems');
  const lineRows = (materialReturn.lines || []).map((l) => ({
    label: l.Material?.name || '-',
    value: `Cantidad ${Number(l.quantity)} · Costo unit. ${money(l.unitCost)}`,
  }));
  drawContractInfoTable(doc, lineRows);

  const signaturesByRole = new Map();
  if (signature?.status === 'firmado') signaturesByRole.set('entrego', signature);
  drawSignatureLines(doc, [{ role: 'entrego', label: 'Entregó' }], signaturesByRole);
  if (materialReturn.status === 'rechazado') drawVoidStamp(doc, 'RECHAZADO');

  doc.end();
  return doc;
}

function pct(n) {
  return n == null ? 'N/A' : `${Number(n).toFixed(1)}%`;
}

// Análisis de material por contrato (Fase 7, ver materialContractAnalysisService.js) — informativo:
// cantidad entregada/devuelta/consumo neto, costo real (con detalle por OC), valor de venta (solo
// donde hay precio de venta registrado) y margen, con los ítems SIN precio de venta separados aparte
// para no distorsionar el margen. Mismo estilo de "lista con ensureSpace" que
// generateAdminExpenseReportPdf, no una grilla dibujada a mano: es un reporte de texto estructurado,
// no un comprobante formal con casillas.
function generateMaterialContractAnalysisPdf({ analysis, company }) {
  const doc = new PDFDocument({ margin: 50 });
  reportCoverHeading(doc, {
    company,
    title: 'Análisis de Material por Contrato',
    project: analysis.project,
    subtitle: analysis.project.contractNumber ? `Contrato No. ${analysis.project.contractNumber}` : undefined,
  });

  sectionTitle(doc, 'Totales del contrato');
  doc.font('Helvetica').fontSize(10);
  doc.text(`Consumo neto (entregado - devuelto): ${Number(analysis.totals.netConsumption).toLocaleString('es-CO')}`);
  doc.text(`Costo real total (trazado a las OC de origen): ${money(analysis.totals.totalRealCost)}`);
  doc.text(`  - De los cuales con precio de venta registrado: ${money(analysis.totals.pricedCost)}`);
  doc.text(`  - De los cuales SIN precio de venta registrado (no entran al margen): ${money(analysis.totals.unpricedCost)}`);
  doc.text(`Valor de venta (solo ítems con precio registrado): ${money(analysis.totals.soldValue)}`);
  doc.font('Helvetica-Bold');
  doc.fillColor(analysis.totals.marginAmount < 0 ? '#dc2626' : '#000000');
  doc.text(`Margen: ${money(analysis.totals.marginAmount)} (${pct(analysis.totals.marginPercent)})`);
  doc.fillColor('#000000').font('Helvetica');

  sectionTitle(doc, 'Detalle por material');
  if (!analysis.materials.length) doc.text('Sin movimientos de material firmados para este contrato.');
  analysis.materials.forEach((m) => {
    ensureSpace(doc, 70);
    doc.font('Helvetica-Bold').fontSize(10).text(`${m.materialName}${m.unit ? ` (${m.unit})` : ''}`);
    doc.font('Helvetica').fontSize(9).fillColor('#333')
      .text(`Entregado: ${m.quantityIssued}  |  Devuelto: ${m.quantityReturned}  |  Consumo neto: ${m.netConsumption}`);
    doc.text(`Costo real: ${money(m.totalRealCost)}  (con precio de venta: ${money(m.pricedCost)}  |  sin precio de venta: ${money(m.unpricedCost)})`);
    if (m.pricedQuantity > 0 || m.soldValue > 0) {
      doc.text(`Valor de venta: ${money(m.soldValue)}  |  Margen: ${money(m.marginAmount)} (${pct(m.marginPercent)})`);
    } else {
      doc.fillColor('#b45309').text('Sin precio de venta registrado — no se calcula margen para este material.');
      doc.fillColor('#333');
    }
    m.byPurchaseOrder.forEach((po) => {
      ensureSpace(doc, 12);
      doc.fontSize(8).text(`  · ${po.purchaseOrderNumber ? `OC-${po.purchaseOrderNumber}` : 'Sin OC (traslado/devolución sin trazar)'}: cantidad neta ${po.quantity} — costo ${money(po.cost)}`);
    });
    doc.fillColor('#000000').fontSize(10);
    doc.moveDown(0.4);
  });

  doc.end();
  return doc;
}

// Mismo análisis en Excel, una fila por material + su desglose por OC indentado — para que el
// usuario pueda filtrar/sumar en una hoja de cálculo sin tener que leer el PDF. Hoja plana simple
// (sin fórmulas ni plantilla), a diferencia de apuExcelExportService.js: acá no hay un formato
// oficial que replicar.
async function generateMaterialContractAnalysisExcel({ analysis }) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Análisis de materiales');
  sheet.columns = [
    { header: 'Material', key: 'material', width: 28 },
    { header: 'OC', key: 'po', width: 12 },
    { header: 'Entregado', key: 'issued', width: 12 },
    { header: 'Devuelto', key: 'returned', width: 12 },
    { header: 'Consumo neto', key: 'net', width: 14 },
    { header: 'Costo real', key: 'cost', width: 16 },
    { header: 'Con precio de venta', key: 'pricedCost', width: 18 },
    { header: 'Sin precio de venta', key: 'unpricedCost', width: 18 },
    { header: 'Valor de venta', key: 'soldValue', width: 16 },
    { header: 'Margen $', key: 'marginAmount', width: 16 },
    { header: 'Margen %', key: 'marginPercent', width: 12 },
  ];
  sheet.getRow(1).font = { bold: true };

  analysis.materials.forEach((m) => {
    sheet.addRow({
      material: `${m.materialName}${m.unit ? ` (${m.unit})` : ''}`,
      po: '',
      issued: m.quantityIssued,
      returned: m.quantityReturned,
      net: m.netConsumption,
      cost: m.totalRealCost,
      pricedCost: m.pricedCost,
      unpricedCost: m.unpricedCost,
      soldValue: m.soldValue,
      marginAmount: m.marginAmount,
      marginPercent: m.marginPercent != null ? m.marginPercent / 100 : null,
    }).font = { bold: true };
    m.byPurchaseOrder.forEach((po) => {
      sheet.addRow({
        material: '', po: po.purchaseOrderNumber ? `OC-${po.purchaseOrderNumber}` : 'Sin OC', issued: '', returned: '', net: po.quantity, cost: po.cost,
      });
    });
  });

  const totalsRow = sheet.addRow({
    material: 'TOTAL CONTRATO', po: '', issued: analysis.totals.quantityIssued, returned: analysis.totals.quantityReturned,
    net: analysis.totals.netConsumption, cost: analysis.totals.totalRealCost, pricedCost: analysis.totals.pricedCost,
    unpricedCost: analysis.totals.unpricedCost, soldValue: analysis.totals.soldValue, marginAmount: analysis.totals.marginAmount,
    marginPercent: analysis.totals.marginPercent != null ? analysis.totals.marginPercent / 100 : null,
  });
  totalsRow.font = { bold: true };

  ['cost', 'pricedCost', 'unpricedCost', 'soldValue', 'marginAmount'].forEach((key) => {
    const col = sheet.getColumn(key);
    col.numFmt = '"$" #,##0';
  });
  sheet.getColumn('marginPercent').numFmt = '0.0%';

  return workbook;
}

// --- HSEQ (ver hseqTemplateController.js/hseqRecordController.js) --------------------------
// Un solo renderizador para CUALQUIER plantilla HSEQ, dirigido 100% por fieldsSchema — nunca hay
// una función por formato (ver la especificación: "cero duplicación"). Puede generar el PDF de un
// registro YA diligenciado (record con su `data`) o el formato EN BLANCO para diligenciar a mano
// (record=null, fase (b): comparación visual contra los archivos originales) — el mismo código
// cubre los dos casos: donde no hay valor, drawContractInfoTable ya imprime "-" en su lugar.
const SI_NO_NA_LABELS = { si: 'SÍ', no: 'NO', na: 'N.A.' };

function hseqFieldValueLabel(field, value) {
  if (value === undefined || value === null || value === '') return null;
  if (field.type === 'si_no_na') return SI_NO_NA_LABELS[String(value).toLowerCase()] || String(value);
  if (field.type === 'fecha') return formatDateEsShort(value);
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

function formatDateEsShort(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('es-CO');
}

// Tabla de filas FIJAS (ver seedHseqBaseTemplates.js#fixedRows) — ej. el checklist de inspección
// de alturas (B/R por ítem) o la lista SÍ/NO/N.A. del permiso de alturas: el renderizador no inventa
// filas, solo imprime las que trae la plantilla, agrupadas por `group` cuando lo tienen.
function drawFixedRowsTable(doc, field, value) {
  const answers = value || {};
  const startX = doc.page.margins.left;
  const totalWidth = doc.page.width - startX - doc.page.margins.right;
  const numWidth = 50;
  const ratingWidth = 60;
  const itemWidth = totalWidth - numWidth - ratingWidth;
  let lastGroup = null;
  field.fixedRows.forEach((row) => {
    if (row.group && row.group !== lastGroup) {
      lastGroup = row.group;
      if (doc.y > 740) doc.addPage();
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#374151').text(row.group, startX, doc.y, { width: totalWidth });
      doc.fillColor('#000').font('Helvetica');
    }
    const label = row.item;
    doc.fontSize(8.5);
    const rowHeight = Math.max(doc.heightOfString(label, { width: itemWidth - 6 }), 12) + 6;
    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;
    doc.rect(startX, y, totalWidth, rowHeight).stroke();
    doc.moveTo(startX + numWidth, y).lineTo(startX + numWidth, y + rowHeight).stroke();
    doc.moveTo(startX + numWidth + itemWidth, y).lineTo(startX + numWidth + itemWidth, y + rowHeight).stroke();
    doc.text(row.numero || '', startX + 4, y + 3, { width: numWidth - 8 });
    doc.text(label, startX + numWidth + 4, y + 3, { width: itemWidth - 8 });
    doc.font('Helvetica-Bold').text(answers[row.key] || '-', startX + numWidth + itemWidth + 4, y + 3, { width: ratingWidth - 8, align: 'center' });
    doc.font('Helvetica');
    doc.y = y + rowHeight;
  });
  doc.x = startX;
  doc.moveDown(0.5);
}

// Tabla de filas REPETIBLES de alta libre (ver seedHseqBaseTemplates.js#ATS.pasos) — a diferencia
// de drawFixedRowsTable, aquí las filas vienen en `value` (lo que el usuario fue agregando), no en
// la plantilla; si todavía no hay ninguna (formato en blanco), se imprime solo el encabezado.
function drawRepeatableTable(doc, field, value) {
  const rows = Array.isArray(value) ? value : [];
  const columns = field.columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
  const startX = doc.page.margins.left;
  const totalWidth = doc.page.width - startX - doc.page.margins.right;
  const colWidth = totalWidth / columns.length;

  const drawRow = (cells, { bold = false } = {}) => {
    doc.fontSize(8.5).font(bold ? 'Helvetica-Bold' : 'Helvetica');
    const heights = cells.map((c) => doc.heightOfString(c || '', { width: colWidth - 8 }));
    const rowHeight = Math.max(...heights, 12) + 6;
    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;
    doc.rect(startX, y, totalWidth, rowHeight).stroke();
    cells.forEach((c, i) => {
      const x = startX + i * colWidth;
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowHeight).stroke();
      doc.text(c || '', x + 4, y + 3, { width: colWidth - 8 });
    });
    doc.y = y + rowHeight;
  };

  drawRow(columns.map((c) => c.label), { bold: true });
  if (rows.length === 0) drawRow(columns.map(() => ''));
  rows.forEach((row) => drawRow(columns.map((c) => row[c.key] || '')));
  doc.x = startX;
  doc.moveDown(0.5);
}

// Matriz trabajador × elemento (ver seedHseqBaseTemplates.js#INSPECCION_EPP) — una fila por
// trabajador, una columna por elemento, con tantas sub-filas como field.subColumns (ej. Condición/
// Uso). `value` es [{ nombre, cedula, cargo, observaciones, ratings: { elemento: { C: 'B', U: 'M' } } }].
function drawWorkerElementMatrix(doc, field, value) {
  const workers = Array.isArray(value) && value.length ? value : [{ nombre: '', cedula: '', cargo: '', observaciones: '', ratings: {} }];
  const startX = doc.page.margins.left;
  const totalWidth = doc.page.width - startX - doc.page.margins.right;
  const infoWidth = 150;
  const obsWidth = field.hasObservaciones ? 90 : 0;
  const elementsWidth = totalWidth - infoWidth - obsWidth;
  const columns = field.columns.map((c) => (typeof c === 'string' ? { key: c, label: c } : c));
  const elemWidth = elementsWidth / columns.length;
  const subRows = field.subColumns || [''];

  doc.fontSize(7).font('Helvetica-Bold');
  const headerY = doc.y;
  const headerHeight = 28;
  doc.rect(startX, headerY, infoWidth, headerHeight).stroke();
  doc.text('Trabajador / Cédula / Cargo', startX + 3, headerY + 9, { width: infoWidth - 6 });
  columns.forEach((el, i) => {
    const x = startX + infoWidth + i * elemWidth;
    doc.rect(x, headerY, elemWidth, headerHeight).stroke();
    doc.text(el.label, x + 2, headerY + 2, { width: elemWidth - 4, align: 'center' });
  });
  if (obsWidth) {
    doc.rect(startX + infoWidth + elementsWidth, headerY, obsWidth, headerHeight).stroke();
    doc.text('Observaciones', startX + infoWidth + elementsWidth + 3, headerY + 9, { width: obsWidth - 6 });
  }
  doc.y = headerY + headerHeight;

  workers.forEach((w) => {
    const rowHeight = 14 * subRows.length;
    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;
    doc.font('Helvetica').fontSize(7);
    doc.rect(startX, y, infoWidth, rowHeight).stroke();
    doc.text(`${w.nombre || '-'}\n${w.cedula || ''}  ${w.cargo || ''}`, startX + 3, y + 2, { width: infoWidth - 6 });
    columns.forEach((el, i) => {
      const x = startX + infoWidth + i * elemWidth;
      subRows.forEach((sub, si) => {
        const subY = y + si * (rowHeight / subRows.length);
        doc.rect(x, subY, elemWidth, rowHeight / subRows.length).stroke();
        const val = w.ratings?.[el.key]?.[sub] || '-';
        doc.text(sub ? `${sub}: ${val}` : val, x + 1, subY + 2, { width: elemWidth - 2, align: 'center' });
      });
    });
    if (obsWidth) {
      doc.rect(startX + infoWidth + elementsWidth, y, obsWidth, rowHeight).stroke();
      doc.text(w.observaciones || '', startX + infoWidth + elementsWidth + 3, y + 2, { width: obsWidth - 6 });
    }
    doc.y = y + rowHeight;
  });
  doc.x = startX;
  doc.moveDown(0.5);
}

function renderHseqField(doc, field, data) {
  const value = data ? data[field.key] : undefined;
  if (field.type === 'tabla_repetible' && field.fixedRows) { drawFixedRowsTable(doc, field, value); return; }
  if (field.type === 'tabla_repetible') { sectionTitle(doc, field.label); drawRepeatableTable(doc, field, value); return; }
  if (field.type === 'matriz_trabajador_elemento') { sectionTitle(doc, field.label); drawWorkerElementMatrix(doc, field, value); return; }
  if (field.type === 'archivo') { drawContractInfoTable(doc, [{ label: field.label, value: value ? 'Adjunto' : null }]); return; }
  if (field.type === 'firma') return; // las firmas se dibujan aparte, ver drawSignatureLines.
  drawContractInfoTable(doc, [{ label: field.label, value: hseqFieldValueLabel(field, value) }]);
}

// Lista de personal de ingreso (FT-E-07, ver la especificación 2.3.1): "se genera automáticamente
// con el personal asignado al contrato" — no tiene fieldsSchema que diligenciar, su contenido es
// SIEMPRE la tabla del roster, resuelta aparte (ver hseqRecordService.js, fase b parte 3) y pasada
// acá ya lista — el renderizador nunca consulta Employee directamente.
function drawPersonnelRosterTable(doc, rows) {
  const startX = doc.page.margins.left;
  const totalWidth = doc.page.width - startX - doc.page.margins.right;
  // Pesos relativos (no anchos fijos en puntos): se reparten sobre el ancho ÚTIL real de la
  // página, para que nunca se salgan del margen sea cual sea el tamaño de página — mismo defecto
  // que ya se vio al fijar anchos absolutos que sumaban más que totalWidth.
  const cols = [
    { key: 'item', label: 'Ítem', weight: 0.5 },
    { key: 'nombre', label: 'Nombre del trabajador', weight: 2.2 },
    { key: 'cargo', label: 'Cargo', weight: 1.6 },
    { key: 'cedula', label: 'Cédula', weight: 1.1 },
    { key: 'arl', label: 'ARL', weight: 0.9 },
    { key: 'eps', label: 'EPS', weight: 0.9 },
    { key: 'afp', label: 'AFP', weight: 0.9 },
    { key: 'telefono', label: 'Tel. emergencia', weight: 1.1 },
    { key: 'parentesco', label: 'Parentesco', weight: 1.1 },
  ];
  const totalWeight = cols.reduce((s, c) => s + c.weight, 0);
  cols.forEach((c) => { c.width = (c.weight / totalWeight) * totalWidth; });

  const drawRow = (cells, { bold = false } = {}) => {
    doc.fontSize(7.5).font(bold ? 'Helvetica-Bold' : 'Helvetica');
    const rowHeight = Math.max(...cols.map((c) => doc.heightOfString(String(cells[c.key] ?? ''), { width: c.width - 6 }))) + 8;
    if (doc.y + rowHeight > 760) doc.addPage();
    const y = doc.y;
    let x = startX;
    doc.rect(startX, y, totalWidth, rowHeight).stroke();
    cols.forEach((c, i) => {
      if (i > 0) doc.moveTo(x, y).lineTo(x, y + rowHeight).stroke();
      doc.text(String(cells[c.key] ?? ''), x + 3, y + 4, { width: c.width - 6 });
      x += c.width;
    });
    doc.y = y + rowHeight;
  };
  drawRow(Object.fromEntries(cols.map((c) => [c.key, c.label])), { bold: true });
  (rows.length ? rows : [{}]).forEach((r) => drawRow(r));
  doc.x = startX;
}

// `record` es opcional — null genera el formato EN BLANCO (ver el comentario de arriba). `signers`
// es el array de HseqRecordSigner del registro (vacío si no hay registro, o si la plantilla no
// exige firma); `employee` es el trabajador sujeto cuando la plantilla es "por trabajador" o
// "grupal" con un trabajador principal — null para un documento de nivel empresa sin trabajador.
// `rosterRows` solo aplica a la Lista de personal de ingreso (FT-E-07, ver arriba).
function generateHseqRecordPdf({ template, record, company, project, employee, signers = [], rosterRows }) {
  const doc = new PDFDocument({ margin: 50, bufferPages: true });
  drawReceiptLetterhead(doc, company, template.name.toUpperCase());

  doc.fontSize(8.5).font('Helvetica').fillColor('#555')
    .text(`Código: ${record?.code || template.code}   ·   Versión: ${record?.templateVersion || template.version}   ·   Ámbito: ${record?.scope === 'empresa' ? 'Empresa' : 'Contrato'}${project ? ` — ${project.name}${project.contractNumber ? ` (${project.contractNumber})` : ''}` : ''}`, { align: 'center' });
  doc.fillColor('#000');
  doc.moveDown(1);

  if (template.instructionsText) {
    doc.fontSize(8.5).font('Helvetica-Oblique').fillColor('#444').text(template.instructionsText, { align: 'justify' });
    doc.fillColor('#000').font('Helvetica');
    doc.moveDown(0.5);
  }

  if (employee) {
    drawContractInfoTable(doc, [
      { label: 'Trabajador', value: employee.name },
      { label: 'Cédula', value: employee.documentNumber },
      { label: 'Cargo', value: employee.position },
    ]);
  }

  if (template.legacyCode === 'FT-E-07') {
    drawPersonnelRosterTable(doc, rosterRows || []);
  } else {
    const data = record?.data || {};
    let currentGroup = null;
    (template.fieldsSchema || []).forEach((field) => {
      if (field.group && field.group !== currentGroup) {
        currentGroup = field.group;
        sectionTitle(doc, currentGroup);
      }
      renderHseqField(doc, field, data);
    });
  }

  if (template.footerText) {
    ensureSpace(doc, 60);
    doc.moveDown(0.5);
    doc.fontSize(8).font('Helvetica-Oblique').fillColor('#444').text(template.footerText, { align: 'justify' });
    doc.fillColor('#000').font('Helvetica');
  }

  if (template.signerRoles?.length) {
    const signaturesByRole = new Map(
      signers.filter((s) => s.status === 'firmado').map((s) => [s.role, { signerName: s.name, signaturePath: s.signatureImagePath, signedAt: s.signedAt }])
    );
    drawSignatureLines(doc, template.signerRoles.map((r) => ({ role: r.role, label: r.label })), signaturesByRole);
  }

  doc.end();
  return doc;
}

module.exports = {
  generateProjectReportPdf, generateQuotationPdf, generateApuPdf, generateBudgetWithApuAnnexPdf, generatePurchaseOrderPdf, generateContractPdf, generateLaborCalculationPdf,
  generateClientReportPdf, generateInternalReportPdf, generateResourceConsolidationPdf, generateSchedulePdf, generateProjectPaymentsPdf, generateAdminExpenseReportPdf, money,
  generateExpenseReceiptPdf, generateCashIncomeReceiptPdf, generateMaterialTransferActaPdf, generateMaterialIssuePdf, generateMaterialReturnPdf,
  generateMaterialContractAnalysisPdf, generateMaterialContractAnalysisExcel,
  generateHseqRecordPdf,
};
