// PDF del informe de revisión, dibujado igual que la plantilla del Excel (A4 vertical).
// Usa jsPDF (vendor/jspdf.umd.min.js) y la lógica de logica.js para los valores calculados.
(function (root) {
  "use strict";

  var ROJO = [232, 48, 39], VERDE = [146, 208, 80], NEGRO = [0, 0, 0];

  function fmt(v, dec) {
    if (typeof v !== "number" || !isFinite(v)) return "";
    return v.toFixed(dec == null ? 2 : dec).replace(".", ",");
  }
  function txt(v) { return v == null ? "" : String(v); }

  // c: { cliente, factura, telefono, ingen, pedido, fecha, marca, modelo, voltaje, capacidad, cca, numero,
  //      direccion, direccionNueva, prestamo, infoAdicional, observaciones:[3], mediciones }
  function crear(jsPDF, G, c, logo) {
    var doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    doc.setLineWidth(0.3);
    doc.setDrawColor(0);
    var X = 15, W = 180;

    function caja(x, y, w, h, lw) { doc.setLineWidth(lw || 0.3); doc.rect(x, y, w, h); doc.setLineWidth(0.3); }
    function texto(t, x, y, opts) {
      opts = opts || {};
      doc.setFont("helvetica", opts.bold ? "bold" : "normal");
      doc.setFontSize(opts.size || 9);
      doc.setTextColor.apply(doc, opts.color || NEGRO);
      doc.text(txt(t), x, y, { align: opts.align || "left", baseline: "middle", maxWidth: opts.maxWidth });
    }
    // Celda con borde y texto centrado verticalmente
    function celda(x, y, w, h, t, opts) {
      opts = opts || {};
      if (opts.fill) { doc.setFillColor.apply(doc, opts.fill); doc.rect(x, y, w, h, "FD"); } else caja(x, y, w, h);
      var al = opts.align || "left";
      var tx = al === "center" ? x + w / 2 : al === "right" ? x + w - 1.5 : x + 1.5;
      if (t !== "" && t != null) texto(t, tx, y + h / 2 + 0.2, { align: al, size: opts.size || 8.5, bold: opts.bold });
    }

    // ---- Título y logo ----
    caja(X, 12, 125, 22);
    texto("INFORME DE REVISIÓN", X + 62.5, 23, { align: "center", size: 14 });
    if (logo) {
      var lh = 26, lw = lh * 231 / 265;
      doc.addImage(logo, "JPEG", X + W - lw - 8, 10, lw, lh);
    }

    // ---- Dirección / préstamo ----
    var y = 39;
    caja(X, y, 150, 18); doc.line(X, y + 9, X + 150, y + 9);
    if (c.direccion) texto("Dirección: " + c.direccion, X + 75, y + 4.6, { align: "center", size: 8.5, maxWidth: 146 });
    if (c.direccionNueva) texto("Nueva dirección: " + c.direccionNueva, X + 75, y + 13.6, { align: "center", size: 8.5, maxWidth: 146 });
    caja(X + 150, y, 30, 18);
    if (c.prestamo) texto(c.prestamo, X + 165, y + 9, { align: "center", size: 15 });

    // ---- Cliente ----
    y = 63; var h = 6;
    [["CLIENTE:", c.cliente], ["TLF:", c.telefono], ["PEDIDO:", c.pedido]].forEach(function (r, i) {
      celda(X, y + i * h, 28, h, r[0], { align: "center" });
      celda(X + 28, y + i * h, 86, h, r[1], { align: "center" });
    });
    [["Nº FACTURA:", c.factura], ["INGEN:", c.ingen], ["FECHA:", c.fecha]].forEach(function (r, i) {
      celda(X + 120, y + i * h, 30, h, r[0], { align: "center" });
      celda(X + 150, y + i * h, 30, h, r[1], { align: "center" });
    });

    // ---- Batería ----
    y = 87;
    [["MARCA:", c.marca], ["MODELO:", c.modelo], ["NÚMERO:", c.numero]].forEach(function (r, i) {
      celda(X, y + i * h, 28, h, r[0], { align: "center" });
      celda(X + 28, y + i * h, 86, h, r[1], { align: "center" });
    });
    var k22 = typeof c.cca === "number" ? c.cca * 1.15 : null;
    [["VOLTAJE:", fmt(c.voltaje, c.voltaje % 1 ? 1 : 0), "V"], ["CAPACIDAD:", fmt(c.capacidad, c.capacidad % 1 ? 1 : 0), "Ah"],
     ["CCA: -18ºC", fmt(c.cca, 0), "A"], ["CCA: 0ºC", fmt(k22, 0), "A"]].forEach(function (r, i) {
      celda(X + 120, y + i * h, 34, h, r[0], { align: "center" });
      celda(X + 154, y + i * h, 18, h, r[1], { align: "center" });
      celda(X + 172, y + i * h, 8, h, r[2], { align: "center" });
    });

    // ---- Mediciones ----
    var med = c.mediciones || { i: {}, f: {}, m: {} };
    var ci = G.calcularColumna(med.i || {}, med.m || {}, c.cca);
    var cf = G.calcularColumna(med.f || {}, med.m || {}, c.cca);
    var cm = G.calcularMinimos(c.cca);
    function valor(col, calc, f) {
      if (col === "m") return f.calcM ? cm[f.k] : (med.m || {})[f.k];
      return f.calc ? calc[f.k] : (med[col] || {})[f.k];
    }
    var etiquetas = { volt: "VOLTAJE", pvolt: "% VOLTAJE", cca0: "CCA 0ºC", pcca0: "% CCA 0ºC", cca18: "CCA -18ºC", pcca18: "% CCA -18ºC", d2: "DESC. 300A 2s", d50: "DESC. 300A 50s", pd2: "DESC. 300A 2s", pd50: "DESC. 300A 50s" };
    y = 116; var rh = 5.6, tw = 58, gap = 3;
    [["ESTADO INICIAL", "i", ci, ROJO], ["ESTADO FINAL", "f", cf, VERDE], ["VALORES MÍNIMOS", "m", null, VERDE]].forEach(function (t, n) {
      var x = X + n * (tw + gap);
      celda(x, y, tw, rh + 0.6, t[0], { align: "center", size: 9 });
      G.FILAS.forEach(function (f, j) {
        var yy = y + rh + 0.6 + j * rh;
        celda(x, yy, 32, rh, etiquetas[f.k], { size: 7.8 });
        var v = valor(t[1], t[2], f);
        celda(x + 32, yy, 19, rh, fmt(v), { align: "center", fill: t[3], size: 8 });
        celda(x + 51, yy, 7, rh, f.ud, { align: "center", size: 8 });
      });
    });

    // ---- Observaciones ----
    y = 182;
    celda(X, y, 32, 6, "OBSERVACIONES", { align: "center", size: 9 });
    var oy = y + 6, oh = 76;
    caja(X, oy, W, oh, 0.5);
    var cy = oy + 4;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(0);
    var bloques = (c.observaciones || []).filter(function (s) { return s && String(s).trim(); });
    if (c.infoAdicional) bloques.push(c.infoAdicional);
    bloques.forEach(function (b, i) {
      var lineas = doc.splitTextToSize(String(b), W - 6);
      doc.text(lineas, X + 3, cy, { baseline: "top" });
      cy += lineas.length * 4.2 + (i === 0 ? 7 : 4);
    });

    // ---- Texto legal ----
    var legal = "Si transcurridos 15 días desde la segunda notificación de recogida de la batería revisada (vía sms-llamada telefónica - whatsapp), el cliente no se persona, daremos por concluido el procedimiento de comprobación, pudiendo no almacenar la batería en cuestión transcurrido este plazo.";
    doc.setFontSize(8);
    var ll = doc.splitTextToSize(legal, 150);
    doc.text(ll, 105, 283 - ll.length * 3.5, { align: "center", baseline: "top" });

    doc.setProperties({ title: "Informe de revisión " + txt(c.numero), author: "Volta Baterías" });
    return doc;
  }

  var api = { crear: crear };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GarantiasPDF = api;
})(this);
