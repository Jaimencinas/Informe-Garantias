// Lógica pura (sin pantalla): leer la factura de Holded y rellenar la plantilla Excel.
// Se usa en la web y en las pruebas.
(function (root) {
  "use strict";

  // Canales: si el contacto de la factura es un marketplace, el cliente real
  // está en la dirección de envío.
  var MARKETPLACES = [
    [/AMAZON/i, "Amazon"],
    [/LEROY/i, "Leroy Merlin"],
    [/MANO\s*A?\s*MANO/i, "ManoMano"],
    [/WORTEN/i, "Worten"],
    [/TEMU/i, "Temu"],
    [/ALIEXPRESS/i, "AliExpress"],
    [/GRUPO\s*ANDR/i, "Grupo Andrés"],
    [/TIENDA\s*WEB|WEB\s*VOLTA/i, "Web Volta"],
  ];
  var CANALES = ["Amazon", "Web Volta", "Leroy Merlin", "ManoMano", "Worten", "Temu", "AliExpress", "Grupo Andrés", "Tienda", "Otro"];

  function limpiar(t) {
    return String(t == null ? "" : t)
      .replace(/[‎‏ ]/g, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .trim();
  }
  function num(t) {
    return t == null ? null : Number(String(t).replace(",", "."));
  }

  function parseNumeroFactura(txt) {
    var s = String(txt || "").trim().toUpperCase().replace(/\s+/g, "");
    var m = s.match(/^([A-Z]+)(\d{2})-(\d+)$/);
    if (!m) return null;
    return { texto: s, serie: m[1] + m[2], anio: 2000 + Number(m[2]), n: Number(m[3]) };
  }

  // Voltaje, capacidad y CCA a partir de la descripción del producto:
  // "Batería TUDOR EFB START-STOP TL700 12V 70Ah 720A EN +Dcha. (278x175x190 mm)."
  function specs(texto) {
    var t = limpiar(texto);
    var v = t.match(/(\d+(?:[.,]\d+)?)\s*V(?![a-zA-Z])/);
    var ah = t.match(/(\d+(?:[.,]\d+)?)\s*Ah/i);
    var a = t.match(/(?:^|\s)(\d+)\s*A(?=\s|$|[.,;)])/);
    return { voltaje: v ? num(v[1]) : null, capacidad: ah ? num(ah[1]) : null, cca: a ? num(a[1]) : null };
  }

  // "TUDOR TL700" → marca TUDOR, modelo TL700 ;  "‎LANDPORT MA-LTZ10S-BS." → LANDPORT / MA-LTZ10S-BS
  function marcaModelo(nombre) {
    var t = limpiar(nombre).replace(/\.+$/, "").replace(/\s+/g, " ").trim();
    var i = t.indexOf(" ");
    if (i < 0) return { marca: t.toUpperCase(), modelo: "" };
    return { marca: t.slice(0, i).toUpperCase(), modelo: t.slice(i + 1) };
  }

  function esBateria(p) {
    var t = limpiar(p.desc) + " " + limpiar(p.name);
    return /bater/i.test(t) || /\d\s*V(?![a-zA-Z])/.test(t);
  }

  function fechaTexto(unix) {
    if (!unix) return "";
    var d = new Date(Number(unix) * 1000);
    var f = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
    return f.replace(/\//g, ".");
  }

  function canalDe(contactName) {
    for (var i = 0; i < MARKETPLACES.length; i++) if (MARKETPLACES[i][0].test(contactName || "")) return MARKETPLACES[i][1];
    return null;
  }

  // Teléfonos españoles (6/7/8/9 + 8 cifras, con o sin +34, puntos o espacios) y DNI/NIE
  var TEL_SRC = "(?:\\+\\s?34[\\s.]?)?[6789]\\d{2}[\\s.]?\\d{3}[\\s.]?\\d{3}(?!\\d)\\.?";
  var RE_TEL = new RegExp(TEL_SRC);
  var RE_TEL_G = new RegExp(TEL_SRC, "g");
  var RE_DNI_G = /\b(?:\d{8}|[XYZ]\d{7})[A-Z]\b\.?/gi;
  function quitarTelefonoYDni(t) {
    return String(t || "").replace(RE_TEL_G, " ").replace(RE_DNI_G, " ")
      .split(/\s+-\s+|\s+-$|^-\s+/).map(function (x) { return x.replace(/^[\s,.;-]+|[\s,.;-]+$/g, "").trim(); })
      .filter(Boolean).join(" - ").replace(/\s+/g, " ").trim();
  }

  // Descargas mínimas (2s / 50s) según la capacidad, tabla de Jaime (17/12/2026).
  // El límite de cada tramo pertenece al tramo de abajo (75 Ah → 65-75). Fuera de tabla: a mano.
  var TABLA_DESCARGAS = [
    [40, 55, 9.7, 10.1], [55, 65, 9.9, 10.3], [65, 75, 10.2, 10.6], [75, 90, 10.4, 10.8],
    [90, 110, 10.5, 10.9], [115, 135, 10.8, 11.2], [180, 240, 10.9, 11.4],
  ];
  function descargasMinimas(ah) {
    if (typeof ah !== "number" || !isFinite(ah)) return null;
    for (var i = 0; i < TABLA_DESCARGAS.length; i++) {
      var t = TABLA_DESCARGAS[i];
      var desde = i > 0 && TABLA_DESCARGAS[i - 1][1] === t[0] ? ah > t[0] : ah >= t[0];
      if (desde && ah <= t[1]) return { d2: t[2], d50: t[3] };
    }
    return null;
  }
  function hoyTexto(d) {
    var f = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d || new Date());
    return f.replace(/\//g, ".");
  }

  function datosDeFactura(f) {
    var envio = limpiar(f.shippingData);
    var notas = limpiar(f.notes);
    var lineasEnvio = envio.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var marketplace = canalDe(f.contactName);
    var canal = marketplace || "Web Volta";
    var nombreBruto = marketplace ? lineasEnvio[0] || "" : limpiar(f.contactName) || lineasEnvio[0] || "";

    // Teléfono: primero "Teléfono: …"; si no, el primer teléfono que aparezca en el envío o en las notas
    var tel = "";
    var mt = (envio + "\n" + notas).match(/Tel[eé]fono:?\s*([+\d][\d\s.]{6,}\d)/i);
    if (mt) tel = mt[1];
    else {
      var mt2 = (envio + "\n" + notas).match(RE_TEL);
      if (mt2) tel = mt2[0];
    }
    tel = tel.replace(/[\s.]/g, "");
    var nombre = quitarTelefonoYDni(nombreBruto);

    var pedido = "";
    var mp = notas.match(/N[ºo°]\.?\s*(?:de\s*)?Pedido:?\s*([A-Za-z0-9][A-Za-z0-9-]*[A-Za-z0-9])/i);
    if (mp) pedido = mp[1];
    else {
      var mpv = notas.match(/Pedido de venta\s*#\s*([A-Za-z0-9-]+)/i);
      if (mpv) pedido = mpv[1];
    }

    // Dirección de envío: líneas tras el nombre, sin país, teléfonos ni datos de contacto
    var dirLineas = [];
    for (var di = 0; di < lineasEnvio.length; di++) {
      var ln = lineasEnvio[di];
      if (/^(Contactar|Tel[eé]fono|Email|E-mail)/i.test(ln)) break;
      if (di === 0 && (marketplace || ln.toLowerCase() === nombreBruto.toLowerCase())) continue;
      ln = ln.replace(RE_TEL_G, " ").replace(/\s+/g, " ").replace(/^[\s,.;-]+|[\s,;-]+$/g, "").trim();
      if (!ln || /^(Espa[ñn]a|Spain)\.?$/i.test(ln)) continue;
      dirLineas.push(ln);
    }
    var direccion = dirLineas.join(", ").replace(/,\s*,/g, ",");

    var productos = (f.products || []).map(function (p) {
      var mm = marcaModelo(p.name || p.sku || "");
      var sp = specs(p.desc || p.name || "");
      return {
        nombre: limpiar(p.name || p.sku),
        descripcion: limpiar(p.desc),
        unidades: p.units,
        esBateria: esBateria(p),
        marca: mm.marca,
        modelo: mm.modelo,
        voltaje: sp.voltaje,
        capacidad: sp.capacidad,
        cca: sp.cca,
      };
    });
    var baterias = productos.filter(function (p) { return p.esBateria; });

    return {
      factura: f.docNumber,
      canal: canal,
      nombre: nombre,
      telefono: tel,
      pedido: pedido,
      fecha: hoyTexto(),
      fechaFactura: fechaTexto(f.date),
      direccion: direccion,
      productos: baterias.length ? baterias : productos,
    };
  }

  // ---------- Búsqueda por número (Holded solo filtra por fechas) ----------
  // buscarDia(desdeUnix, hastaUnix) → Promise<{numeros:[], factura:obj|null}>
  function inicioDia(y, m, d) {
    return Math.floor(new Date(y, m, d, 0, 0, 0).getTime() / 1000);
  }

  async function localizarFactura(textoFactura, buscarDia, avisar, hoy) {
    var obj = parseNumeroFactura(textoFactura);
    if (!obj) throw new Error("El número de factura debe tener el formato FA26-44124");
    hoy = hoy || new Date();
    var y = obj.anio;
    var DIA0 = new Date(y, 0, 1);
    var diaIdx = function (i) { return new Date(y, 0, 1 + i); };
    var ultimo = y === hoy.getFullYear() ? Math.floor((new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - DIA0) / 86400000) : Math.floor((new Date(y, 11, 31) - DIA0) / 86400000);
    if (ultimo < 0) throw new Error("La factura es de un año futuro");

    var vistos = {}; // idx → {min,max} | "vacio"
    var consultas = 0;
    async function sondear(i) {
      consultas++;
      var d = diaIdx(i);
      if (avisar) avisar(d, consultas);
      var desde = inicioDia(d.getFullYear(), d.getMonth(), d.getDate());
      var r = await buscarDia(desde, desde + 86399, obj.texto);
      if (r.factura) return { encontrada: r.factura };
      var nums = (r.numeros || []).map(parseNumeroFactura).filter(function (x) { return x && x.serie === obj.serie; }).map(function (x) { return x.n; });
      if (!nums.length) { vistos[i] = "vacio"; return {}; }
      var info = { min: Math.min.apply(null, nums), max: Math.max.apply(null, nums) };
      vistos[i] = info;
      return { info: info };
    }

    var lo = { i: -1, n: 0 };
    var hi = null;
    // 1) Ancla superior: el último día con facturas
    for (var k = ultimo; k >= Math.max(0, ultimo - 10) && !hi; k--) {
      var r0 = await sondear(k);
      if (r0.encontrada) return r0.encontrada;
      if (r0.info) {
        if (r0.info.max < obj.n) throw new Error("Esa factura todavía no existe en Holded (la última de la serie " + obj.serie + " es la nº " + r0.info.max + ")");
        if (r0.info.min > obj.n) hi = { i: k, n: r0.info.min };
        else hi = { i: k, n: r0.info.min, dentro: true };
      }
    }
    if (!hi) throw new Error("No encuentro facturas recientes de la serie " + obj.serie);
    if (hi.dentro) throw new Error("No existe la factura " + obj.texto + " en Holded");

    // 2) Interpolación entre anclas
    while (consultas < 30) {
      if (hi.i - lo.i <= 1) break;
      var est = lo.i + Math.round(((obj.n - lo.n) / (hi.n - lo.n)) * (hi.i - lo.i));
      est = Math.min(hi.i - 1, Math.max(lo.i + 1, est));
      // día más cercano a la estimación que no se haya mirado
      var g = null;
      for (var off = 0; off <= hi.i - lo.i; off++) {
        if (est + off < hi.i && vistos[est + off] === undefined) { g = est + off; break; }
        if (est - off > lo.i && vistos[est - off] === undefined) { g = est - off; break; }
      }
      if (g === null) break;
      var r = await sondear(g);
      if (r.encontrada) return r.encontrada;
      if (!r.info) continue;
      if (r.info.max < obj.n) lo = { i: g, n: r.info.max };
      else if (r.info.min > obj.n) hi = { i: g, n: r.info.min };
      else break; // el número cae dentro de ese día pero no está
    }
    // 3) Último recurso: facturas con fecha cambiada → repasar días vecinos
    var centro = lo.i + 1;
    for (var dd = 0; dd <= 4 && consultas < 40; dd++) {
      var cand = [centro + dd, centro - dd - 1];
      for (var c = 0; c < cand.length; c++) {
        var ci = cand[c];
        if (ci < 0 || ci > ultimo || vistos[ci] !== undefined) continue;
        var r2 = await sondear(ci);
        if (r2.encontrada) return r2.encontrada;
      }
    }
    throw new Error("No encuentro la factura " + obj.texto + " en Holded. Revisa el número.");
  }

  // ---------- Excel ----------
  function xmlEsc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function ponerCelda(xml, ref, valor) {
    var re = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    var m = xml.match(re);
    if (!m) {
      if (valor === null || valor === undefined || valor === "") return xml;
      throw new Error("La plantilla no tiene la celda " + ref);
    }
    var attrs = m[1].replace(/\s+t="[^"]*"/, "");
    var nueva;
    if (valor === null || valor === undefined || valor === "") nueva = '<c r="' + ref + '"' + attrs + "/>";
    else if (typeof valor === "number" && isFinite(valor)) nueva = '<c r="' + ref + '"' + attrs + "><v>" + valor + "</v></c>";
    else nueva = '<c r="' + ref + '"' + attrs + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(valor) + "</t></is></c>";
    return xml.replace(re, nueva);
  }
  // ---------- 2º bloque: mediciones (igual que la plantilla del Excel) ----------
  // Inicial "i" y final "f": se escriben volt, pvolt, cca18, d2, d50. El resto lo calculan
  // las fórmulas de la plantilla. Mínimos "m": se escriben volt, d2, d50 y los % (fijos por defecto).
  //   K22 = K21 × 1,15            (CCA 0ºC de la cabecera)
  //   %CCA-18 = CCA-18 / K21 × 100      %CCA0 = %CCA-18 + 0,03      CCA0 = %CCA0 / 100 × K22
  //   %Desc = Desc × 100 / mínimo       Mínimos: CCA0 = K22 × 0,85   CCA-18 = K21 × 0,85
  var MINIMOS_DEFECTO = { pvolt: 100, pcca0: 85, pcca18: 85, pd2: 100, pd50: 100 };
  var FILAS = [
    { k: "volt", fila: 25, label: "Voltaje", ud: "V" },
    { k: "pvolt", fila: 26, label: "% Voltaje", ud: "%" },
    { k: "cca0", fila: 27, label: "CCA 0ºC", ud: "A", calc: true, calcM: true },
    { k: "pcca0", fila: 28, label: "% CCA 0ºC", ud: "%", calc: true },
    { k: "cca18", fila: 29, label: "CCA -18ºC", ud: "A", calcM: true },
    { k: "pcca18", fila: 30, label: "% CCA -18ºC", ud: "%", calc: true },
    { k: "d2", fila: 31, label: "Desc. 300A 2s", ud: "V" },
    { k: "d50", fila: 32, label: "Desc. 300A 50s", ud: "V" },
    { k: "pd2", fila: 33, label: "Desc. 300A 2s", ud: "%", calc: true },
    { k: "pd50", fila: 34, label: "Desc. 300A 50s", ud: "%", calc: true },
  ];
  function nuevasMediciones() {
    var m = {};
    Object.keys(MINIMOS_DEFECTO).forEach(function (k) { m[k] = MINIMOS_DEFECTO[k]; });
    return { i: {}, f: {}, m: m };
  }
  function esNum(v) { return typeof v === "number" && isFinite(v); }
  function calcularColumna(col, minimos, ccaNominal) {
    var r = {};
    var k22 = esNum(ccaNominal) ? ccaNominal * 1.15 : null;
    r.pcca18 = esNum(col.cca18) && esNum(ccaNominal) && ccaNominal ? (col.cca18 / ccaNominal) * 100 : null;
    r.pcca0 = esNum(r.pcca18) ? r.pcca18 + 0.03 : null;
    r.cca0 = esNum(r.pcca0) && esNum(k22) ? (r.pcca0 / 100) * k22 : null;
    r.pd2 = esNum(col.d2) && esNum(minimos.d2) && minimos.d2 ? (col.d2 * 100) / minimos.d2 : null;
    r.pd50 = esNum(col.d50) && esNum(minimos.d50) && minimos.d50 ? (col.d50 * 100) / minimos.d50 : null;
    return r;
  }
  function calcularMinimos(ccaNominal) {
    if (!esNum(ccaNominal)) return { cca0: null, cca18: null };
    return { cca0: ccaNominal * 1.15 * 0.85, cca18: ccaNominal * 0.85 };
  }

  // ---------- Observaciones (reglas de Jaime) ----------
  // Está bien si en el estado final: % voltaje = 100 y las dos descargas ≥ 100 %.
  //  · Bien → frase según % voltaje inicial (0 / 1-99 / 100) + dos frases fijas.
  //  · Mal  → % voltaje final 100: "baja capacidad de descarga"; menor: "cortocircuito en vaso Nº 1-6".
  var TXT_FIJO_1 = "Tras revisión y puesta en marcha, los valores obtenidos son superiores a fábrica.";
  var TXT_FIJO_2 = "Tras desulfatación completa, todos los valores de voltaje, CCA -18ºC, CCA 0ºC, densidad electrolito y descarga son correctos.";
  function alcanza100(v) { return esNum(v) && v >= 99.995; }
  function fmtPct(v) { return String(Math.round(v * 100) / 100).replace(".", ","); }
  function observaciones(med, ccaNominal) {
    var fin = med.f || {}, ini = med.i || {};
    var c = calcularColumna(fin, med.m || {}, ccaNominal);
    if (!esNum(fin.pvolt) || !esNum(c.pd2) || !esNum(c.pd50)) return null; // falta el estado final
    var ok = alcanza100(fin.pvolt) && alcanza100(c.pd2) && alcanza100(c.pd50);
    if (!ok) {
      var t = alcanza100(fin.pvolt) ? "BATERIA NO OK. BAJA CAPACIDAD DE DESCARGA"
        : "BATERIA NO OK. CORTOCIRCUITO EN VASO Nº " + (med.vaso || 1);
      return { resultado: "NO OK", textos: [t, "", ""] };
    }
    var pi = ini.pvolt, t1 = "";
    if (esNum(pi)) {
      if (pi <= 0) t1 = "Batería en buen estado tras recibirla al 0% de carga, totalmente sulfatada por la fuerte sobre-descarga y sin afectación interna.";
      else if (alcanza100(pi)) t1 = "Batería en buen estado tras recibirla al 100% de carga, todos los valores superiores a fábrica y sin afectación interna.";
      else t1 = "Batería en buen estado tras recibirla al " + fmtPct(pi) + "% de carga, ligeramente sulfatada por la baja carga y sin afectación interna.";
    }
    return { resultado: "OK", textos: [t1, TXT_FIJO_1, TXT_FIJO_2] };
  }
  function vasoAleatorio() { return 1 + Math.floor(Math.random() * 6); }

  // Nº de factura: siempre FA + año (2 cifras) + "-". Si escriben solo el número, se añade.
  function prefijoFactura(fecha) {
    return "FA" + String((fecha || new Date()).getFullYear()).slice(2) + "-";
  }
  function normalizarFactura(txt, fecha) {
    var s = String(txt || "").trim().toUpperCase().replace(/\s+/g, "");
    if (/^\d+$/.test(s)) return prefijoFactura(fecha) + s;
    var m = s.match(/FA(\d{2})-?(\d+)$/); // "FA26-FA25-1276" (pegado sobre el prefijo) → FA25-1276
    if (m) return "FA" + m[1] + "-" + m[2];
    return s;
  }

  function rellenarHoja(xml, c) {
    var celdas = {
      C14: c.cliente, K14: c.factura, C15: c.telefono, K15: c.ingen, C16: c.pedido, K16: c.fecha,
      C19: c.marca, K19: c.voltaje, C20: c.modelo, K20: c.capacidad, C21: c.numero, K21: c.cca,
      B9: c.direccion ? "Dirección: " + c.direccion : null,
      B11: c.direccionNueva ? "Nueva dirección: " + c.direccionNueva : null,
      K9: c.prestamo || null,
      B43: c.infoAdicional || null,
    };
    var med = c.mediciones;
    if (med) {
      FILAS.forEach(function (f) {
        // Las filas con fórmula en la plantilla se dejan tal cual (Excel las calcula)
        if (!f.calc) {
          celdas["C" + f.fila] = esNum(med.i[f.k]) ? med.i[f.k] : null;
          celdas["G" + f.fila] = esNum(med.f[f.k]) ? med.f[f.k] : null;
        }
        if (!f.calcM) celdas["K" + f.fila] = esNum(med.m[f.k]) ? med.m[f.k] : null;
      });
    }
    var obs = c.observaciones || ["", "", ""];
    celdas.B37 = obs[0] || null; celdas.B39 = obs[1] || null; celdas.B41 = obs[2] || null;
    Object.keys(celdas).forEach(function (ref) { xml = ponerCelda(xml, ref, celdas[ref]); });
    return xml;
  }

  var api = { descargasMinimas: descargasMinimas, hoyTexto: hoyTexto, quitarTelefonoYDni: quitarTelefonoYDni, CANALES: CANALES, FILAS: FILAS, MINIMOS_DEFECTO: MINIMOS_DEFECTO, nuevasMediciones: nuevasMediciones, calcularColumna: calcularColumna, calcularMinimos: calcularMinimos, observaciones: observaciones, vasoAleatorio: vasoAleatorio, prefijoFactura: prefijoFactura, normalizarFactura: normalizarFactura, parseNumeroFactura: parseNumeroFactura, specs: specs, marcaModelo: marcaModelo, datosDeFactura: datosDeFactura, localizarFactura: localizarFactura, rellenarHoja: rellenarHoja, fechaTexto: fechaTexto };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Garantias = api;
})(this);
