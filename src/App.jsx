import { useState, useRef, useEffect, useCallback } from "react";

/* ═══════════════════════════════════════════════════
   CODE 128 BARCODE ENGINE
═══════════════════════════════════════════════════ */
const C128_T = {
  " ":0,"!":1,'"':2,"#":3,"$":4,"%":5,"&":6,"'":7,"(":8,")":9,"*":10,"+":11,",":12,"-":13,".":14,"/":15,
  "0":16,"1":17,"2":18,"3":19,"4":20,"5":21,"6":22,"7":23,"8":24,"9":25,":":26,";":27,"<":28,"=":29,">":30,
  "?":31,"@":32,"A":33,"B":34,"C":35,"D":36,"E":37,"F":38,"G":39,"H":40,"I":41,"J":42,"K":43,"L":44,"M":45,
  "N":46,"O":47,"P":48,"Q":49,"R":50,"S":51,"T":52,"U":53,"V":54,"W":55,"X":56,"Y":57,"Z":58,"[":59,"\\":60,
  "]":61,"^":62,"_":63,"`":64,"a":65,"b":66,"c":67,"d":68,"e":69,"f":70,"g":71,"h":72,"i":73,"j":74,"k":75,
  "l":76,"m":77,"n":78,"o":79,"p":80,"q":81,"r":82,"s":83,"t":84,"u":85,"v":86,"w":87,"x":88,"y":89,"z":90,
  "{":91,"|":92,"}":93,"~":94
};
const C128_P = [
  "11011001100","11001101100","11001100110","10010011000","10010001100","10001001100","10011001000","10011000100",
  "10001100100","11001001000","11001000100","11000100100","10110011100","10011011100","10011001110","10111001100",
  "10011101100","10011100110","11001110010","11001011100","11001001110","11011100100","11001110100","11101101110",
  "11101001100","11100101100","11100100110","11101100100","11100110100","11100110010","11011011000","11011000110",
  "11000110110","10100011000","10001011000","10001000110","10110001000","10001101000","10001100010","11010001000",
  "11000101000","11000100010","10110111000","10110001110","10001101110","10111011000","10111000110","10001110110",
  "11101110110","11010001110","11000101110","11011101000","11011100010","11011101110","11101011000","11101000110",
  "11100010110","11101101000","11101100010","11100011010","11101111010","11001000010","11110001010","10100110000",
  "10100001100","10010110000","10010000110","10000101100","10000100110","10110010000","10110000100","10011010000",
  "10011000010","10000110100","10000110010","11000010010","11001010000","11110111010","11000010100","10001111010",
  "10100111100","10010111100","10010011110","10111100100","10011110100","10011110010","11110100100","11110010100",
  "11110010010","11011011110","11011110110","11110110110","10101111000","10100011110","10001011110","10111101000",
  "10111100010","11110101000","11110100010","10111011110","10111101110","11101011110","11110101110","11010000100",
  "11010010000","11010011100","11000111010","11010111000"
];

function drawBarcode(canvas, text) {
  if (!canvas) return;
  const str = String(text).toUpperCase().replace(/[^ -~]/g, "").substring(0, 32);
  const codes = [103];
  let check = 103;
  for (let i = 0; i < str.length; i++) {
    const v = C128_T[str[i]];
    if (v === undefined) continue;
    codes.push(v);
    check += v * (i + 1);
  }
  codes.push(check % 103);
  codes.push(106);
  const bars = codes.map(c => C128_P[c] || "").join("") + "11";
  const bw = 2, bh = 68;
  canvas.width = bars.length * bw + 28;
  canvas.height = bh + 28;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#111111";
  [...bars].forEach((b, i) => { if (b === "1") ctx.fillRect(14 + i * bw, 12, bw, bh); });
}

/* ═══════════════════════════════════════════════════
   BASE DE DATOS — localStorage
═══════════════════════════════════════════════════ */
const DB_KEY  = "repuesto_scan_v3";
const loadDB  = () => { try { return JSON.parse(localStorage.getItem(DB_KEY)) || []; } catch { return []; } };
const saveDB  = rows => localStorage.setItem(DB_KEY, JSON.stringify(rows));
const genId   = () => `RPT-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`;
const fmtDate = () => new Date().toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "numeric" });
const fmtPrice = n => Number(n).toLocaleString("es-ES");

/* ═══════════════════════════════════════════════════
   COLORES
═══════════════════════════════════════════════════ */
const C = {
  bg:      "#0b0b0d",
  surface: "#111114",
  card:    "#16161b",
  border:  "#222230",
  border2: "#2e2e40",
  accent:  "#e8c23a",
  accent2: "#f0a010",
  text:    "#edeae2",
  muted:   "#5a5870",
  danger:  "#d94545",
  green:   "#38c96a",
};

/* ═══════════════════════════════════════════════════
   APP
═══════════════════════════════════════════════════ */
export default function App() {
  const [view, setView]           = useState("list");
  const [records, setRecords]     = useState(loadDB);
  const [selected, setSelected]   = useState(null);
  const [form, setForm]           = useState({ repuesto: "", marca: "", precio: "" });
  const [capturedImg, setCaptured]= useState(null);
  const [camState, setCamState]   = useState("idle"); // idle | select | live | captured
  const [camError, setCamError]   = useState("");
  const [camList, setCamList]     = useState([]);
  const [camId, setCamId]         = useState("");
  const [toast, setToast]         = useState({ msg: "", show: false });

  const videoRef    = useRef();
  const snapRef     = useRef();
  const streamRef   = useRef(null);
  const barcodeRef  = useRef();
  const detailBcRef = useRef();
  const toastTimer  = useRef();

  const showToast = useCallback((msg) => {
    setToast({ msg, show: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(t => ({ ...t, show: false })), 2800);
  }, []);

  useEffect(() => {
    if (view === "form" && form.repuesto.length > 1)
      drawBarcode(barcodeRef.current, form.repuesto.toUpperCase());
  }, [form.repuesto, view]);

  useEffect(() => {
    if (view === "detail" && selected)
      setTimeout(() => drawBarcode(detailBcRef.current, selected.id), 60);
  }, [view, selected]);

  useEffect(() => () => stopStream(), []);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCamError("");
    try {
      await navigator.mediaDevices.getUserMedia({ video: true }).then(s => s.getTracks().forEach(t => t.stop()));
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter(d => d.kind === "videoinput");
      setCamList(cams);
      const id = camId || (cams.length === 1 ? cams[0].deviceId : "");
      if (!id && cams.length > 1) { setCamState("select"); return; }
      await openStream(id);
    } catch (e) {
      console.error("startCamera error:", e.name, e.message, e);
      setCamError(`${e.name}: ${e.message}`);
    }
  };

  const openStream = async (deviceId) => {
    setCamError("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId }, frameRate: { ideal: 30 } } : true
      });
      streamRef.current = s;
      setCamId(deviceId);
      setCamState("live");
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = null;
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
      }, 200);
    } catch (e) {
      console.error("openStream error:", e.name, e.message, e);
      setCamError(`${e.name}: ${e.message}`);
      setCamState("idle");
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current, canvas = snapRef.current;
    if (!video || !canvas) return;
    canvas.width  = video.videoWidth  || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext("2d").drawImage(video, 0, 0);
    setCaptured(canvas.toDataURL("image/jpeg", 0.88));
    stopStream();
    setCamState("captured");
    showToast("📸 Foto capturada");
  };

  const retakePhoto = () => { setCaptured(null); setCamState("idle"); setCamList([]); };

  const handleFileInput = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      setCaptured(ev.target.result);
      stopStream();
      setCamState("captured");
      showToast("🖼 Imagen cargada");
    };
    reader.readAsDataURL(file);
  };

  const goList = () => {
    stopStream();
    setCamState("idle");
    setCamList([]);
    setCaptured(null);
    setCamError("");
    setForm({ repuesto: "", marca: "", precio: "" });
    setView("list");
  };

  const saveRecord = () => {
    const { repuesto, marca, precio } = form;
    if (!repuesto.trim() || !marca.trim() || !precio) { showToast("⚠ Completa todos los campos"); return; }
    const rec = { id: genId(), fecha: fmtDate(), repuesto: repuesto.trim(), marca: marca.trim(), precio, image: capturedImg };
    const updated = [rec, ...records];
    setRecords(updated);
    saveDB(updated);
    showToast("✓ Repuesto registrado");
    goList();
  };

  const deleteRecord = () => {
    if (!selected || !confirm("¿Eliminar este registro permanentemente?")) return;
    const updated = records.filter(r => r.id !== selected.id);
    setRecords(updated);
    saveDB(updated);
    setSelected(null);
    showToast("Registro eliminado");
    goList();
  };

  const openDetail = (rec) => { setSelected(rec); setView("detail"); };

  /* ── RENDER ── */
  return (
    <div style={s.root}>
      <style>{globalCss}</style>

      <div style={{ ...s.toast, opacity: toast.show ? 1 : 0, transform: `translateX(-50%) translateY(${toast.show ? 0 : 60}px)` }}>
        {toast.msg}
      </div>

      <header style={s.header}>
        <div style={s.hInner}>
          <div style={s.logo}>
            <span style={s.logoBars}>▌▌▌▌▌</span>
            <div>
              <div style={s.logoTitle}>RepuestoScan</div>
              <div style={s.logoSub}>Gestión · Código de Barras</div>
            </div>
          </div>
          {view === "list"
            ? <button className="btn-accent" onClick={() => setView("form")}>+ Nuevo</button>
            : <button className="btn-ghost"  onClick={goList}>← Volver</button>}
        </div>
      </header>

      <main style={s.main}>

        {/* LIST */}
        {view === "list" && (
          <div>
            <div style={s.secTitle}>Inventario <span style={s.badge}>{records.length}</span></div>
            {records.length === 0 && (
              <div style={s.empty}>
                <div style={s.emptyIcon}>▌▍▎▏</div>
                <div style={{ fontSize: 14, lineHeight: 1.8 }}>Sin registros aún.<br/>Presiona <strong style={{ color: C.accent }}>+ Nuevo</strong> para comenzar.</div>
              </div>
            )}
            <div style={s.grid}>
              {records.map(r => (
                <div key={r.id} className="card" style={s.card} onClick={() => openDetail(r)}>
                  <div style={s.cardImgBox}>
                    {r.image ? <img src={r.image} alt="repuesto" style={s.cardImg}/> : <div style={s.cardNoImg}>📦</div>}
                  </div>
                  <div style={s.cardBody}>
                    <div style={s.cardName}>{r.repuesto}</div>
                    <div style={s.cardMarca}>{r.marca}</div>
                    <div style={s.cardRow}>
                      <span style={s.cardPrice}>$ {fmtPrice(r.precio)}</span>
                      <span style={s.cardDate}>{r.fecha}</span>
                    </div>
                    <div style={s.cardId}>{r.id}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* FORM */}
        {view === "form" && (
          <div style={s.formWrap}>
            <div style={s.secTitle}>Registrar Repuesto</div>

            <div>
              <div style={s.photoLabel}>📷 Foto del repuesto</div>

              {/* idle: solo si aún no se han listado cámaras */}
              {camState === "idle" && (
                <div style={s.camStart} className="cam-start" onClick={startCamera}>
                  <span style={{ fontSize: 42 }}>📷</span>
                  <span style={{ fontSize: 14, color: C.muted }}>Toca para abrir cámara en vivo</span>
                  {camError && <span style={{ fontSize: 11, color: C.danger, textAlign: "center", padding: "0 12px" }}>{camError}</span>}
                </div>
              )}

              {/* selector de cámara */}
              {camState === "select" && (
                <div style={{ ...s.camStart, height: "auto", padding: 20, gap: 14, alignItems: "stretch" }}>
                  <div style={{ fontSize: 11, color: C.muted, letterSpacing: 2, textTransform: "uppercase", textAlign: "center" }}>
                    Selecciona una cámara
                  </div>
                  {camList.map((cam, i) => (
                    <button key={cam.deviceId} className="btn-ghost" onClick={() => openStream(cam.deviceId)}
                      style={{ textAlign: "left", padding: "10px 14px", fontSize: 12, borderRadius: 9 }}>
                      {"📷 " + (cam.label || "Cámara " + (i + 1))}
                    </button>
                  ))}
                  <button className="btn-ghost-sm" onClick={() => { setCamState("idle"); setCamList([]); }} style={{ fontSize: 11 }}>✕ Cancelar</button>
                </div>
              )}

              {/* video en vivo */}
              {camState === "live" && (
                <div style={s.camLive}>
                  <video ref={videoRef} autoPlay playsInline muted style={{ ...s.video, background: "#000" }}/>
                  <canvas ref={snapRef} style={{ display: "none" }}/>
                  <div style={s.camControls}>
                    <button className="btn-ghost-sm" onClick={() => { stopStream(); setCamState("idle"); setCamList([]); }}>✕ Cerrar</button>
                    <button className="btn-snap" onClick={capturePhoto}>⊙ Capturar</button>
                  </div>
                </div>
              )}

              {/* foto capturada */}
              {camState === "captured" && capturedImg && (
                <div style={s.capturedWrap}>
                  <img src={capturedImg} alt="captura" style={s.capturedImg}/>
                  <button className="btn-retake" onClick={retakePhoto}>🔄 Nueva foto</button>
                </div>
              )}

              {/* fallback galería — visible en todo estado excepto live */}
              {camState !== "live" && (
                <div style={s.fallback}>
                  <input type="file" id="fu" accept="image/*" style={{ display: "none" }} onChange={handleFileInput}/>
                  <label htmlFor="fu" style={s.fallbackLink}>
                    {camState === "captured" ? "📁 Cambiar imagen" : "📁 Seleccionar desde galería"}
                  </label>
                </div>
              )}
            </div>

            {[
              { id: "repuesto", label: "Repuesto / Pieza",  placeholder: "Ej: Filtro de aceite", type: "text" },
              { id: "marca",    label: "Marca del vehículo", placeholder: "Ej: Toyota, Ford...",  type: "text" },
              { id: "precio",   label: "Precio",             placeholder: "Ej: 35000",            type: "number" },
            ].map(f => (
              <div key={f.id} style={s.field}>
                <label style={s.flabel}>{f.label}</label>
                <input
                  className="finput"
                  type={f.type}
                  placeholder={f.placeholder}
                  value={form[f.id]}
                  onChange={e => setForm(prev => ({ ...prev, [f.id]: e.target.value }))}
                  style={s.finput}
                  min={f.type === "number" ? "0" : undefined}
                />
              </div>
            ))}

            {form.repuesto.length > 1 && (
              <div style={s.field}>
                <label style={s.flabel}>Vista previa — código de barras</label>
                <div style={s.bcPreviewBox}>
                  <canvas ref={barcodeRef} style={{ maxWidth: "100%", imageRendering: "pixelated" }}/>
                </div>
              </div>
            )}

            <button className="btn-save" onClick={saveRecord} style={s.btnSave}>
              Guardar &amp; Generar código ▌▌▌
            </button>
          </div>
        )}

        {/* DETAIL */}
        {view === "detail" && selected && (
          <div style={s.detailCard}>
            {selected.image
              ? <img src={selected.image} alt="repuesto" style={s.detailImg}/>
              : <div style={s.detailNoImg}>📦</div>}
            <div style={s.detailBody}>
              <div style={s.detailName}>{selected.repuesto}</div>
              <div style={s.detailGrid}>
                {[
                  { label: "Marca",  value: selected.marca },
                  { label: "Precio", value: `$ ${fmtPrice(selected.precio)}`, accent: true },
                  { label: "Fecha",  value: selected.fecha },
                  { label: "ID",     value: selected.id, mono: true },
                ].map(it => (
                  <div key={it.label} style={s.detailItem}>
                    <span style={s.diLabel}>{it.label}</span>
                    <span style={{ ...s.diVal, ...(it.accent ? { color: C.accent, fontWeight: 700 } : {}), ...(it.mono ? { fontSize: 10, letterSpacing: 0.5, fontFamily: "monospace" } : {}) }}>
                      {it.value}
                    </span>
                  </div>
                ))}
              </div>
              <div style={s.bcSectionLabel}>Código de barras generado</div>
              <div style={s.bcFullBox}>
                <canvas ref={detailBcRef} style={{ maxWidth: "100%", imageRendering: "pixelated" }}/>
                <div style={s.bcText}>{selected.id}</div>
              </div>
              <button className="btn-delete" onClick={deleteRecord} style={s.btnDelete}>
                🗑&nbsp; Eliminar registro
              </button>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}

/* ═══════════════════════════════════════════════════
   ESTILOS
═══════════════════════════════════════════════════ */
const s = {
  root:          { minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "'DM Mono', 'Courier New', monospace" },
  header:        { background: C.surface, borderBottom: `1px solid ${C.border}`, position: "sticky", top: 0, zIndex: 100 },
  hInner:        { maxWidth: 700, margin: "0 auto", padding: "11px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" },
  logo:          { display: "flex", alignItems: "center", gap: 12 },
  logoBars:      { fontSize: 20, color: C.accent, letterSpacing: -4, fontWeight: 900, lineHeight: 1 },
  logoTitle:     { fontSize: 17, fontWeight: 800, letterSpacing: 1 },
  logoSub:       { fontSize: 9, color: C.muted, letterSpacing: 3, textTransform: "uppercase", marginTop: 1 },
  main:          { maxWidth: 700, margin: "0 auto", padding: "20px 16px 100px" },
  secTitle:      { fontSize: 11, letterSpacing: 3, textTransform: "uppercase", color: C.muted, marginBottom: 18, display: "flex", alignItems: "center", gap: 10 },
  badge:         { background: C.accent, color: C.bg, borderRadius: 20, padding: "1px 10px", fontSize: 11, fontWeight: 900 },
  empty:         { textAlign: "center", padding: "70px 20px", color: C.muted },
  emptyIcon:     { fontSize: 52, letterSpacing: -12, color: C.border, marginBottom: 18 },
  grid:          { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 },
  card:          { background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden", cursor: "pointer" },
  cardImgBox:    { height: 120, background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  cardImg:       { width: "100%", height: "100%", objectFit: "cover" },
  cardNoImg:     { fontSize: 38, opacity: 0.22 },
  cardBody:      { padding: "10px 12px" },
  cardName:      { fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 2 },
  cardMarca:     { fontSize: 10, color: C.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 7 },
  cardRow:       { display: "flex", justifyContent: "space-between", alignItems: "center" },
  cardPrice:     { color: C.accent, fontWeight: 700, fontSize: 13 },
  cardDate:      { color: C.muted, fontSize: 9 },
  cardId:        { fontSize: 8, color: C.border, marginTop: 4, letterSpacing: 0.4 },
  formWrap:      { display: "flex", flexDirection: "column", gap: 18 },
  photoLabel:    { fontSize: 10, color: C.muted, letterSpacing: 2, textTransform: "uppercase", marginBottom: 8, textAlign: "center" },
  camStart:      { width: "100%", height: 200, background: C.surface, border: `2px dashed ${C.border}`, borderRadius: 14, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, cursor: "pointer" },
  camLive:       { background: "#000", borderRadius: 14, overflow: "hidden", border: `2px solid ${C.border2}` },
  video:         { width: "100%", display: "block", maxHeight: 300, objectFit: "cover" },
  camControls:   { display: "flex", gap: 10, padding: 12 },
  capturedWrap:  { position: "relative", borderRadius: 12, overflow: "hidden", border: `1px solid ${C.border}` },
  capturedImg:   { width: "100%", display: "block", maxHeight: 240, objectFit: "cover" },
  fallback:      { textAlign: "center", marginTop: 4 },
  fallbackLink:  { fontSize: 11, color: C.accent, cursor: "pointer", textDecoration: "underline" },
  field:         { display: "flex", flexDirection: "column", gap: 7 },
  flabel:        { fontSize: 10, color: C.muted, letterSpacing: 2, textTransform: "uppercase" },
  finput:        { background: C.surface, border: `1px solid ${C.border}`, borderRadius: 9, padding: "12px 14px", color: C.text, fontSize: 15, outline: "none", fontFamily: "inherit", width: "100%" },
  bcPreviewBox:  { background: "#fff", borderRadius: 10, padding: "14px 18px", display: "flex", justifyContent: "center" },
  btnSave:       { background: C.accent, color: C.bg, padding: 15, borderRadius: 11, fontSize: 15, fontWeight: 700, letterSpacing: 2, cursor: "pointer", fontFamily: "inherit", border: "none", marginTop: 4, width: "100%" },
  detailCard:    { background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" },
  detailImg:     { width: "100%", maxHeight: 300, objectFit: "cover", display: "block" },
  detailNoImg:   { height: 110, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 64, background: C.surface, opacity: 0.28 },
  detailBody:    { padding: 22, display: "flex", flexDirection: "column", gap: 18 },
  detailName:    { fontSize: 23, fontWeight: 800, letterSpacing: 0.5 },
  detailGrid:    { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 },
  detailItem:    { background: C.surface, borderRadius: 9, padding: "11px 14px", display: "flex", flexDirection: "column", gap: 5 },
  diLabel:       { fontSize: 9, color: C.muted, letterSpacing: 2, textTransform: "uppercase" },
  diVal:         { fontSize: 14, fontWeight: 500 },
  bcSectionLabel:{ fontSize: 10, color: C.muted, letterSpacing: 3, textTransform: "uppercase" },
  bcFullBox:     { background: "#fff", borderRadius: 11, padding: "18px 22px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8 },
  bcText:        { color: "#222", fontSize: 10, fontFamily: "monospace", letterSpacing: 2 },
  btnDelete:     { background: "transparent", border: `1px solid ${C.danger}`, color: C.danger, padding: 12, borderRadius: 10, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, letterSpacing: 1, width: "100%" },
  toast: {
    position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)",
    background: C.accent, color: C.bg, padding: "10px 24px", borderRadius: 30,
    fontSize: 13, fontWeight: 700, zIndex: 999, whiteSpace: "nowrap",
    boxShadow: "0 6px 24px rgba(0,0,0,.6)", transition: "all .35s cubic-bezier(.34,1.56,.64,1)",
    pointerEvents: "none",
  },
};

const globalCss = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #0b0b0d; }
  input[type=number]::-webkit-inner-spin-button { opacity: 0.4; }
  .finput:focus { border-color: ${C.accent} !important; }
  .finput::placeholder { color: ${C.border}; }
  .card:hover { border-color: ${C.accent} !important; transform: translateY(-2px); transition: all .18s; }
  .cam-start:hover { border-color: ${C.accent} !important; }
  .btn-accent { background: ${C.accent}; color: ${C.bg}; border: none; padding: 8px 18px; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: 'DM Mono', monospace; letter-spacing: .5px; }
  .btn-accent:hover { background: ${C.accent2}; }
  .btn-ghost { background: transparent; border: 1px solid ${C.border}; color: ${C.muted}; padding: 8px 14px; border-radius: 8px; font-size: 13px; cursor: pointer; font-family: 'DM Mono', monospace; }
  .btn-ghost:hover { border-color: ${C.accent}; color: ${C.accent}; }
  .btn-ghost-sm { flex: 1; background: transparent; border: 1px solid ${C.border}; color: ${C.muted}; padding: 11px; border-radius: 10px; cursor: pointer; font-family: 'DM Mono', monospace; font-size: 13px; }
  .btn-ghost-sm:hover { border-color: ${C.danger}; color: ${C.danger}; }
  .btn-snap { flex: 2; background: ${C.accent}; color: ${C.bg}; border: none; padding: 12px; border-radius: 10px; font-size: 15px; font-weight: 800; cursor: pointer; font-family: 'DM Mono', monospace; letter-spacing: 1px; }
  .btn-snap:hover { background: ${C.accent2}; }
  .btn-retake { position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,.75); border: 1px solid ${C.accent}; color: ${C.accent}; padding: 6px 13px; border-radius: 20px; cursor: pointer; font-size: 11px; font-family: 'DM Mono', monospace; }
  .btn-retake:hover { background: ${C.accent}; color: ${C.bg}; }
  .btn-save:hover { background: ${C.accent2} !important; }
  .btn-delete:hover { background: ${C.danger} !important; color: #fff !important; }
  @media (max-width: 480px) { .grid { grid-template-columns: 1fr !important; } }
`;