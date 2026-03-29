import { useState, useRef, useEffect } from "react";

// ── localStorage history helpers ─────────────────────────────────────────────
const HISTORY_KEY = "vinscan_history";

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); }
  catch { return []; }
}

function saveToHistory(vin, result) {
  const entry = { vin, ...result, date: new Date().toISOString() };
  const existing = loadHistory().filter(h => h.vin !== vin); // no duplicates
  const updated = [entry, ...existing].slice(0, 50); // keep last 50
  localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  return updated;
}

function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
  return [];
}

// ── Anthropic Vision helper ───────────────────────────────────────────────────
async function extractVinFromImage(base64, mediaType) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
          { type: "text", text: `Extract the VIN (Vehicle Identification Number) from this image.
A VIN is exactly 17 characters: letters and numbers (no I, O, or Q).
It may appear as printed text on a sticker/plate OR as a barcode.
Respond ONLY with JSON: {"vin":"FOUND_VIN"} or {"vin":null,"error":"reason"}.
No markdown, no explanation.` }
        ]
      }]
    })
  });
  const data = await res.json();
  const text = data.content?.find(b => b.type === "text")?.text || "{}";
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

// ── 100% LOCAL VIN decoder ────────────────────────────────────────────────────
const YEAR_CHARS = {
  A:1980,B:1981,C:1982,D:1983,E:1984,F:1985,G:1986,H:1987,
  J:1988,K:1989,L:1990,M:1991,N:1992,P:1993,R:1994,S:1995,
  T:1996,V:1997,W:1998,X:1999,Y:2000,
  1:2001,2:2002,3:2003,4:2004,5:2005,6:2006,7:2007,8:2008,9:2009,
};
const YEAR_CHARS_2010 = {
  A:2010,B:2011,C:2012,D:2013,E:2014,F:2015,G:2016,H:2017,
  J:2018,K:2019,L:2020,M:2021,N:2022,P:2023,R:2024,S:2025,T:2026,
};

const WMI_DB = {
  "1GC":{ make:"Chevrolet", models:{ C1:"Corvette",K1:"Silverado 1500",K2:"Silverado 2500",K3:"Silverado 3500",Y1:"Equinox",P1:"Colorado",S1:"TrailBlazer",T1:"Tahoe",U1:"Suburban",V1:"Traverse",W1:"Blazer",R1:"Camaro",D1:"Malibu",F1:"Impala",E1:"Spark",N1:"Sonic",A1:"Trax" }},
  "2GC":{ make:"Chevrolet", models:{ K1:"Silverado 1500",K2:"Silverado 2500" }},
  "3GC":{ make:"Chevrolet", models:{ K1:"Silverado 1500" }},
  "1G1":{ make:"Chevrolet", models:{ default:"Corvette/Camaro" }},
  "1G6":{ make:"Cadillac",  models:{ A5:"CT4",D5:"CT5",K5:"Escalade",S5:"XT4",T5:"XT5",V5:"XT6" }},
  "1GY":{ make:"Cadillac",  models:{ default:"Escalade" }},
  "1GT":{ make:"GMC",       models:{ N1:"Canyon",R1:"Sierra 1500",S1:"Sierra 2500",T1:"Sierra 3500",Y1:"Acadia",W1:"Terrain",E1:"Envoy",K1:"Yukon" }},
  "2GT":{ make:"GMC",       models:{ R1:"Sierra 1500" }},
  "1FT":{ make:"Ford", models:{ E1:"E-Series",F1:"F-150",W1:"F-250",X1:"F-350",Y1:"F-450",B1:"Bronco",N1:"Maverick" }},
  "1FA":{ make:"Ford", models:{ default:"Mustang" }},
  "1FB":{ make:"Ford", models:{ default:"E-Series Van" }},
  "1FC":{ make:"Ford", models:{ default:"E-Series" }},
  "1FD":{ make:"Ford", models:{ E1:"E-350",F1:"F-350",W1:"F-250",X1:"F-450" }},
  "1FM":{ make:"Ford", models:{ H1:"Edge",J1:"Escape",K1:"Explorer",U1:"Expedition",C1:"EcoSport",D1:"Bronco Sport",E1:"Maverick" }},
  "2FT":{ make:"Ford", models:{ F1:"F-150" }},
  "3FT":{ make:"Ford", models:{ F1:"F-150" }},
  "1LN":{ make:"Lincoln", models:{ H1:"MKZ",L1:"Continental",C1:"Corsair",D1:"Nautilus",E1:"Aviator",F1:"Navigator" }},
  "1C4":{ make:"Jeep",    models:{ N1:"Renegade",J1:"Compass",H1:"Cherokee",B1:"Grand Cherokee",P1:"Wrangler",R1:"Gladiator",G1:"Commander" }},
  "1C3":{ make:"Chrysler",models:{ C1:"200",D1:"300",E1:"Pacifica",P1:"Voyager" }},
  "1C6":{ make:"Ram",     models:{ R1:"1500",S1:"2500",T1:"3500",P1:"ProMaster" }},
  "2C3":{ make:"Dodge",   models:{ C1:"Charger",D1:"Challenger" }},
  "2C4":{ make:"Chrysler",models:{ R1:"Pacifica",P1:"Voyager" }},
  "3C6":{ make:"Ram",     models:{ R1:"1500",T1:"3500" }},
  "1B3":{ make:"Dodge",   models:{ default:"Dart/Neon" }},
  "1B7":{ make:"Dodge",   models:{ default:"Dakota/Ram" }},
  "1D3":{ make:"Dodge",   models:{ H1:"Durango",S1:"Journey",T1:"Nitro",M1:"Grand Caravan" }},
  "1D7":{ make:"Ram",     models:{ R1:"1500",S1:"2500",T1:"3500" }},
  "4T1":{ make:"Toyota",  models:{ B1:"Camry",C1:"Avalon",G1:"Corolla",K1:"Camry Hybrid",S1:"Venza" }},
  "4T3":{ make:"Toyota",  models:{ B1:"RAV4",G1:"Highlander",K1:"4Runner",L1:"Sequoia",M1:"Land Cruiser",Z1:"Tacoma" }},
  "5TD":{ make:"Toyota",  models:{ K1:"Sienna",Z1:"Highlander",Y1:"Sequoia",J1:"Land Cruiser",B1:"RAV4 Hybrid" }},
  "5TF":{ make:"Toyota",  models:{ B1:"Tundra",M1:"Tacoma",N1:"Tundra" }},
  "5TJ":{ make:"Toyota",  models:{ default:"4Runner/FJ Cruiser" }},
  "JT2":{ make:"Toyota",  models:{ default:"Supra/MR2" }},
  "JT3":{ make:"Toyota",  models:{ default:"Land Cruiser/4Runner" }},
  "JTD":{ make:"Toyota",  models:{ B1:"Corolla",K1:"Camry",M1:"RAV4",Z1:"Prius" }},
  "JTM":{ make:"Toyota",  models:{ B1:"RAV4",R1:"Highlander",Z1:"4Runner" }},
  "JTN":{ make:"Toyota",  models:{ default:"bZ4X" }},
  "1HG":{ make:"Honda",   models:{ C1:"Accord",M1:"Civic",E1:"CR-V",A1:"HR-V",B1:"Pilot",D1:"Odyssey",P1:"Passport",R1:"Ridgeline" }},
  "2HG":{ make:"Honda",   models:{ C1:"Accord",M1:"Civic" }},
  "5FR":{ make:"Honda",   models:{ default:"HR-V" }},
  "19U":{ make:"Acura",   models:{ Y1:"MDX",A1:"RDX",B1:"TLX",C1:"ILX",D1:"NSX" }},
  "JH4":{ make:"Acura",   models:{ default:"Integra/Legend/TL" }},
  "JHM":{ make:"Honda",   models:{ B1:"Accord",C1:"Civic",D1:"CR-V",F1:"Fit",G1:"HR-V",H1:"Pilot" }},
  "1N4":{ make:"Nissan",  models:{ A1:"Altima",B1:"Sentra",C1:"Versa",D1:"Maxima",E1:"Leaf" }},
  "1N6":{ make:"Nissan",  models:{ A1:"Frontier",B1:"Titan",D1:"Pathfinder",E1:"Armada" }},
  "5N1":{ make:"Nissan",  models:{ A1:"Armada",B1:"Pathfinder",C1:"Murano",D1:"Rogue",E1:"Frontier" }},
  "JN1":{ make:"Infiniti",models:{ B1:"Q50",C1:"Q60",D1:"QX50",E1:"QX60",F1:"QX80" }},
  "JN8":{ make:"Nissan",  models:{ A1:"Armada",B1:"Pathfinder",C1:"Murano" }},
  "5NP":{ make:"Hyundai", models:{ D1:"Sonata",E1:"Elantra",F1:"Tucson",G1:"Santa Fe",H1:"Palisade",I1:"IONIQ 5" }},
  "KM8":{ make:"Hyundai", models:{ J1:"Tucson",K1:"Santa Fe",L1:"Venue",M1:"Kona",N1:"Palisade" }},
  "KMH":{ make:"Hyundai", models:{ C1:"Accent",D1:"Elantra",E1:"Sonata",F1:"Tucson",G1:"Veloster" }},
  "KNA":{ make:"Kia",     models:{ F1:"Soul",G1:"Forte",H1:"Sportage",J1:"Telluride",K1:"Carnival",L1:"Sorento",M1:"Stinger" }},
  "KND":{ make:"Kia",     models:{ J1:"Sportage",K1:"Sorento",L1:"Telluride",M1:"Carnival" }},
  "KNM":{ make:"Genesis", models:{ default:"G70/G80/G90/GV70/GV80" }},
  "WBA":{ make:"BMW", models:{ E1:"3 Series",F1:"4 Series",G1:"5 Series",H1:"6 Series",J1:"7 Series",K1:"8 Series",N1:"2 Series",P1:"1 Series",S1:"X1",T1:"X2" }},
  "WBS":{ make:"BMW", models:{ default:"M Series" }},
  "5UX":{ make:"BMW", models:{ C1:"X3",D1:"X4",E1:"X5",F1:"X6",G1:"X7",H1:"iX",K1:"X1" }},
  "WDB":{ make:"Mercedes-Benz", models:{ default:"Various" }},
  "WDC":{ make:"Mercedes-Benz", models:{ G1:"GLC",H1:"GLE",J1:"GLS",K1:"GLB",L1:"GLA",M1:"EQS SUV" }},
  "WDD":{ make:"Mercedes-Benz", models:{ A1:"A-Class",C1:"C-Class",D1:"CLA",E1:"E-Class",F1:"S-Class",G1:"G-Class",K1:"CLS" }},
  "4JG":{ make:"Mercedes-Benz", models:{ B1:"GLE",C1:"GLS",D1:"G-Class",E1:"GLC",F1:"GLB" }},
  "WAU":{ make:"Audi", models:{ A1:"A3",B1:"A4",C1:"A5",D1:"A6",E1:"A7",F1:"A8",G1:"Q3",H1:"Q5",J1:"Q7",K1:"Q8",L1:"e-tron",M1:"TT",N1:"R8" }},
  "WVW":{ make:"Volkswagen", models:{ A1:"Golf",B1:"Jetta",C1:"Passat",D1:"Tiguan",E1:"Atlas",F1:"ID.4",G1:"Taos",H1:"Arteon" }},
  "1VW":{ make:"Volkswagen", models:{ A1:"Jetta",B1:"Passat",C1:"Golf",D1:"Tiguan" }},
  "WP0":{ make:"Porsche", models:{ A1:"911",B1:"Boxster",C1:"Cayman",D1:"Cayenne",E1:"Panamera",F1:"Macan",G1:"Taycan" }},
  "WP1":{ make:"Porsche", models:{ A1:"Cayenne",B1:"Macan",C1:"Cayenne Coupe" }},
  "JF1":{ make:"Subaru", models:{ B1:"Legacy",C1:"Outback",D1:"Forester",E1:"Impreza",F1:"WRX",G1:"BRZ",H1:"Crosstrek",J1:"Ascent" }},
  "JF2":{ make:"Subaru", models:{ A1:"Forester",B1:"Outback",C1:"Legacy",D1:"Crosstrek",E1:"Ascent" }},
  "4S3":{ make:"Subaru", models:{ default:"Legacy/Outback" }},
  "JM1":{ make:"Mazda",  models:{ B1:"Mazda3",C1:"Mazda6",D1:"CX-5",E1:"CX-9",F1:"MX-5",G1:"CX-30",H1:"CX-50" }},
  "JM3":{ make:"Mazda",  models:{ K1:"CX-5",L1:"CX-9",M1:"CX-30",N1:"CX-50" }},
  "YV1":{ make:"Volvo", models:{ A1:"S40",B1:"S60",C1:"S80",D1:"V60",E1:"V70",F1:"XC60",G1:"XC70",H1:"XC90" }},
  "YV4":{ make:"Volvo", models:{ B1:"XC60",C1:"XC90",D1:"XC40",E1:"C40" }},
  "SAL":{ make:"Land Rover", models:{ C1:"Discovery",D1:"Defender",E1:"Freelander",J1:"Range Rover",R1:"Range Rover Sport",V1:"Range Rover Evoque",W1:"Range Rover Velar" }},
  "SAJ":{ make:"Jaguar", models:{ W1:"XE",X1:"XF",Y1:"XJ",D1:"F-Pace",E1:"E-Pace",F1:"I-Pace",G1:"F-Type" }},
  "JTH":{ make:"Lexus", models:{ B1:"ES",C1:"IS",D1:"GS",E1:"LS",F1:"RC",G1:"LC",H1:"UX",J1:"NX",K1:"RX",L1:"GX",M1:"LX" }},
  "2T2":{ make:"Lexus", models:{ B1:"RX",C1:"NX",D1:"GX",E1:"UX",F1:"ES" }},
  "5YJ":{ make:"Tesla", models:{ S1:"Model S",E1:"Model 3",X1:"Model X",A1:"Model Y" }},
  "7SA":{ make:"Tesla", models:{ default:"Model S/X" }},
  "SFZ":{ make:"Tesla", models:{ default:"Model S/X" }},
  "KL7":{ make:"Chevrolet", models:{ C1:"Trax",D1:"Spark",E1:"Equinox" }},
  "KL8":{ make:"Chevrolet", models:{ J1:"Spark",K1:"Trax" }},
};

function decodeVin(vin) {
  const v = vin.trim().toUpperCase();
  const yc = v[9];
  let year = YEAR_CHARS[yc] || YEAR_CHARS_2010[yc];
  if (YEAR_CHARS[yc] && YEAR_CHARS_2010[yc]) {
    const oldYear = YEAR_CHARS[yc];
    const newYear = YEAR_CHARS_2010[yc];
    const modernWMIs = ["5Y","KM","KN","KL","5NP","JTN","7SA","SFZ"];
    const wmi2 = v.slice(0,2), wmi3 = v.slice(0,3);
    const looksModern = modernWMIs.some(w => wmi2.startsWith(w) || wmi3.startsWith(w)) || oldYear < 2000;
    year = looksModern ? newYear : oldYear;
  }
  const wmi = v.slice(0, 3);
  const entry = WMI_DB[wmi];
  let make = "Unknown", model = "Unknown";
  if (entry) {
    make = entry.make;
    const vds2 = v[3] + v[4];
    model = entry.models[vds2] || entry.models[v[3]] || entry.models["default"] || "Unknown";
  } else {
    const WMI2 = {
      "1G":"Chevrolet","2G":"Chevrolet","1F":"Ford","2F":"Ford","3F":"Ford",
      "1H":"Honda","2H":"Honda","1N":"Nissan","3N":"Nissan",
      "1T":"Toyota","2T":"Toyota","4T":"Toyota","5T":"Toyota",
      "JH":"Honda","JT":"Toyota","JN":"Nissan","JM":"Mazda","JF":"Subaru",
      "WB":"BMW","WD":"Mercedes-Benz","WA":"Audi","WV":"Volkswagen","WP":"Porsche",
      "SA":"Land Rover/Jaguar","YV":"Volvo","KM":"Hyundai","KN":"Kia",
      "1C":"Chrysler/Dodge","2C":"Chrysler/Dodge","3C":"Chrysler/Dodge",
      "1B":"Dodge/Ram","1D":"Dodge","1J":"Jeep","1L":"Lincoln",
      "5Y":"Tesla","ZF":"Ferrari","ZA":"Alfa Romeo",
    };
    make = WMI2[v.slice(0,2)] || "Unknown";
  }
  if (!year) throw new Error("Could not determine model year from VIN.");
  if (make === "Unknown") throw new Error("Unrecognized manufacturer (WMI: " + wmi + ").");
  return { year: String(year), make, model };
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month:"short", day:"numeric", year:"numeric" }) +
    " " + d.toLocaleTimeString("en-US", { hour:"2-digit", minute:"2-digit" });
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab]           = useState("manual");
  const [vin, setVin]           = useState("");
  const [result, setResult]     = useState(null);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const [imgPreview, setImgPreview] = useState(null);
  const [scanStatus, setScanStatus] = useState(null);
  const [history, setHistory]   = useState(() => loadHistory());
  const [confirmClear, setConfirmClear] = useState(false);

  const fileRef    = useRef();
  const videoRef   = useRef();
  const canvasRef  = useRef();
  const streamRef  = useRef(null);
  const scannerRef = useRef(null);

  useEffect(() => {
    if (tab !== "barcode") stopCamera();
    return () => stopCamera();
  }, [tab]);

  function stopCamera() {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
    if (scannerRef.current) { clearInterval(scannerRef.current); scannerRef.current = null; }
  }

  async function startBarcodeCamera() {
    try {
      setScanStatus("Requesting camera…");
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } } });
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setScanStatus("Point camera at VIN barcode…");
      startFrameScan();
    } catch { setScanStatus("Camera unavailable. Upload an image instead."); }
  }

  function startFrameScan() {
    if (!("BarcodeDetector" in window)) {
      setScanStatus("BarcodeDetector not supported. Tap 'Capture' to scan with AI.");
      return;
    }
    const bd = new window.BarcodeDetector({ formats: ["code_39","code_128","pdf417","qr_code","data_matrix"] });
    scannerRef.current = setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const codes = await bd.detect(videoRef.current);
        const vinCode = codes.find(c => /^[A-HJ-NPR-Z0-9]{17}$/i.test(c.rawValue));
        if (vinCode) {
          clearInterval(scannerRef.current);
          setScanStatus("✓ Barcode detected!");
          setVin(vinCode.rawValue.toUpperCase());
          runDecode(vinCode.rawValue.toUpperCase());
        }
      } catch {}
    }, 400);
  }

  async function captureAndScanWithAI() {
    const canvas = canvasRef.current, video = videoRef.current;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    const base64 = canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
    setScanStatus("Scanning with AI…"); setLoading(true);
    try {
      const res = await extractVinFromImage(base64, "image/jpeg");
      if (res.vin) { setVin(res.vin); runDecode(res.vin); }
      else setScanStatus("No VIN found. Try adjusting angle or lighting.");
    } catch { setScanStatus("Scan failed. Try again."); }
    setLoading(false);
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null); setResult(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      setImgPreview(dataUrl);
      const base64 = dataUrl.split(",")[1];
      const mediaType = file.type || "image/jpeg";
      setLoading(true); setScanStatus("Analyzing image with AI…");
      try {
        const res = await extractVinFromImage(base64, mediaType);
        if (res.vin) { setVin(res.vin); setScanStatus(`VIN extracted: ${res.vin}`); runDecode(res.vin); }
        else { setScanStatus(null); setError(res.error || "No VIN found in image."); }
      } catch { setError("Image analysis failed."); }
      setLoading(false);
    };
    reader.readAsDataURL(file);
  }

  function runDecode(vinStr) {
    const clean = (vinStr || vin).trim().toUpperCase();
    if (clean.length !== 17) { setError("VIN must be exactly 17 characters."); return; }
    setError(null); setResult(null);
    try {
      const vehicle = decodeVin(clean);
      setResult(vehicle);
      // Save to history
      const updated = saveToHistory(clean, vehicle);
      setHistory(updated);
    } catch (err) { setError(err.message); }
  }

  function reset() {
    setVin(""); setResult(null); setError(null);
    setImgPreview(null); setScanStatus(null);
  }

  function handleClearHistory() {
    if (!confirmClear) { setConfirmClear(true); setTimeout(() => setConfirmClear(false), 3000); return; }
    setHistory(clearHistory()); setConfirmClear(false);
  }

  function loadFromHistory(entry) {
    setVin(entry.vin);
    setResult({ year: entry.year, make: entry.make, model: entry.model });
    setError(null); setScanStatus(null); setImgPreview(null);
    setTab("manual");
  }

  function deleteHistoryEntry(vin) {
    const updated = loadHistory().filter(h => h.vin !== vin);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    setHistory(updated);
  }

  const tabs = [
    { id:"manual",  label:"Type VIN",    icon:"⌨" },
    { id:"photo",   label:"Scan Photo",  icon:"📷" },
    { id:"barcode", label:"Barcode Cam", icon:"▦" },
    { id:"history", label:"History",     icon:"🕐", badge: history.length || null },
  ];

  return (
    <div style={s.root}>
      <style>{css}</style>

      <div style={s.header}>
        <div style={s.logo}>VIN<span style={s.logoAccent}>SCAN</span></div>
        <div style={s.headerSub}>Vehicle Identification Lookup</div>
      </div>

      <div style={s.tabs}>
        {tabs.map(t => (
          <button key={t.id} style={{ ...s.tabBtn, ...(tab === t.id ? s.tabActive : {}) }}
            onClick={() => { reset(); setTab(t.id); }}>
            <span style={s.tabIcon}>{t.icon}</span>
            <span style={s.tabLabel}>{t.label}</span>
            {t.badge ? <span style={s.badge}>{t.badge}</span> : null}
          </button>
        ))}
      </div>

      <div style={s.panel}>

        {/* ── Manual Entry ── */}
        {tab === "manual" && (
          <div style={s.section}>
            <label style={s.label}>Enter VIN Number</label>
            <div style={s.inputRow}>
              <input style={s.vinInput} value={vin}
                onChange={e => setVin(e.target.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g,"").slice(0,17))}
                placeholder="e.g. 1HGBH41JXMN109186" maxLength={17} spellCheck={false} />
              <div style={{ ...s.charCount, color: vin.length === 17 ? "#4ade80" : "#555" }}>
                {vin.length}/17
              </div>
            </div>
            <button style={{ ...s.btn, opacity: vin.length === 17 ? 1 : 0.4 }}
              disabled={vin.length !== 17} onClick={() => runDecode()}>
              LOOKUP →
            </button>
          </div>
        )}

        {/* ── Photo Upload ── */}
        {tab === "photo" && (
          <div style={s.section}>
            <label style={s.label}>Upload a VIN photo or barcode image</label>
            <div style={s.uploadZone} onClick={() => fileRef.current.click()}>
              {imgPreview
                ? <img src={imgPreview} style={s.preview} alt="uploaded" />
                : <div style={s.uploadPlaceholder}>
                    <div style={s.uploadIcon}>⬆</div>
                    <div>Click to upload image</div>
                    <div style={s.uploadHint}>JPG, PNG, HEIC — VIN plate or barcode</div>
                  </div>
              }
            </div>
            <input ref={fileRef} type="file" accept="image/*" style={{ display:"none" }} onChange={handleImageUpload} />
            {scanStatus && <div style={s.scanStatus}>{scanStatus}</div>}
            {imgPreview && !loading && !result && (
              <button style={s.btn} onClick={() => fileRef.current.click()}>UPLOAD NEW IMAGE</button>
            )}
          </div>
        )}

        {/* ── Barcode Camera ── */}
        {tab === "barcode" && (
          <div style={s.section}>
            <label style={s.label}>Live Barcode Scanner</label>
            <div style={s.videoWrap}>
              <video ref={videoRef} style={s.video} playsInline muted />
              <canvas ref={canvasRef} style={{ display:"none" }} />
              <div style={s.scanLine} className="scanLine" />
            </div>
            {scanStatus && <div style={s.scanStatus}>{scanStatus}</div>}
            <div style={s.btnRow}>
              {!streamRef.current
                ? <button style={s.btn} onClick={startBarcodeCamera}>START CAMERA</button>
                : <>
                    <button style={{ ...s.btn, ...s.btnSecondary }} onClick={captureAndScanWithAI} disabled={loading}>
                      {loading ? <span className="spin">⟳</span> : "CAPTURE & SCAN"}
                    </button>
                    <button style={{ ...s.btn, background:"#1a1a1a", color:"#555", border:"1px solid #222" }}
                      onClick={() => { stopCamera(); setScanStatus(null); }}>STOP</button>
                  </>
              }
            </div>
          </div>
        )}

        {/* ── History ── */}
        {tab === "history" && (
          <div style={s.section}>
            <div style={s.historyHeader}>
              <label style={s.label}>Lookup History ({history.length})</label>
              {history.length > 0 && (
                <button style={s.clearBtn} onClick={handleClearHistory}>
                  {confirmClear ? "⚠ Tap again to confirm" : "Clear All"}
                </button>
              )}
            </div>
            {history.length === 0
              ? <div style={s.emptyHistory}>
                  <div style={s.emptyIcon}>🕐</div>
                  <div>No lookups yet.</div>
                  <div style={{ fontSize:11, color:"#333", marginTop:4 }}>Decoded VINs will appear here.</div>
                </div>
              : <div style={s.historyList}>
                  {history.map((h, i) => (
                    <div key={h.vin + i} style={s.historyCard} className="historyCard">
                      <div style={s.historyCardTop}>
                        <div style={s.historyVehicle}>{h.year} {h.make} {h.model}</div>
                        <button style={s.deleteBtn} title="Remove" onClick={() => deleteHistoryEntry(h.vin)}>✕</button>
                      </div>
                      <div style={s.historyVin}>{h.vin}</div>
                      <div style={s.historyMeta}>
                        <span style={s.historyDate}>{formatDate(h.date)}</span>
                        <button style={s.reloadBtn} onClick={() => loadFromHistory(h)}>Re-lookup →</button>
                      </div>
                    </div>
                  ))}
                </div>
            }
          </div>
        )}

        {/* ── Loading ── */}
        {loading && (
          <div style={s.loadingRow}>
            <span className="spin" style={{ fontSize:22, color:"#e8ff47" }}>⟳</span>
            <span style={{ color:"#666", fontSize:12, letterSpacing:"0.1em" }}>ANALYZING…</span>
          </div>
        )}

        {/* ── Error ── */}
        {error && (
          <div style={s.errorBox}>
            <span style={{ color:"#ff4d4d" }}>✕</span> {error}
          </div>
        )}

        {/* ── Result ── */}
        {result && tab !== "history" && (
          <div style={s.resultCard} className="resultReveal">
            <div style={s.resultHeader}>Vehicle Found</div>
            <div style={s.vinDisplay}>{vin}</div>
            <div style={s.resultGrid}>
              {[["Year", result.year], ["Make", result.make], ["Model", result.model]].map(([k, v]) => (
                <div key={k} style={s.resultCell}>
                  <div style={s.resultKey}>{k}</div>
                  <div style={s.resultVal}>{v}</div>
                </div>
              ))}
            </div>
            <div style={s.resultActions}>
              <button style={{ ...s.btn, background:"transparent", color:"#444", border:"1px solid #222", fontSize:13 }}
                onClick={reset}>NEW LOOKUP</button>
              <button style={{ ...s.btn, background:"transparent", color:"#e8ff47", border:"1px solid #e8ff47", fontSize:13 }}
                onClick={() => setTab("history")}>VIEW HISTORY →</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const s = {
  root: { minHeight:"100vh", background:"#080808", color:"#e0e0e0", fontFamily:"'DM Mono','Courier New',monospace", display:"flex", flexDirection:"column", alignItems:"center", padding:"32px 16px 64px" },
  header: { textAlign:"center", marginBottom:28 },
  logo: { fontSize:36, fontWeight:700, letterSpacing:"0.2em", fontFamily:"'Barlow Condensed',sans-serif", color:"#fff" },
  logoAccent: { color:"#e8ff47" },
  headerSub: { fontSize:11, letterSpacing:"0.3em", color:"#333", textTransform:"uppercase", marginTop:4 },
  tabs: { display:"flex", gap:2, background:"#0e0e0e", border:"1px solid #1a1a1a", padding:4, borderRadius:8, marginBottom:24, width:"100%", maxWidth:560 },
  tabBtn: { flex:1, position:"relative", background:"none", border:"none", color:"#444", padding:"10px 6px 8px", cursor:"pointer", borderRadius:6, fontSize:11, letterSpacing:"0.06em", display:"flex", flexDirection:"column", alignItems:"center", gap:3, transition:"all 0.2s" },
  tabActive: { background:"#141414", color:"#e8ff47", borderBottom:"2px solid #e8ff47" },
  tabIcon: { fontSize:16 },
  tabLabel: { fontSize:10, letterSpacing:"0.1em" },
  badge: { position:"absolute", top:6, right:8, background:"#e8ff47", color:"#080808", borderRadius:99, fontSize:9, fontWeight:700, padding:"1px 5px", lineHeight:1.4 },
  panel: { width:"100%", maxWidth:560 },
  section: { display:"flex", flexDirection:"column", gap:12 },
  label: { fontSize:10, letterSpacing:"0.25em", color:"#444", textTransform:"uppercase" },
  inputRow: { position:"relative" },
  vinInput: { width:"100%", background:"#0c0c0c", border:"1px solid #222", color:"#e8ff47", fontFamily:"'DM Mono',monospace", fontSize:17, letterSpacing:"0.15em", padding:"14px 56px 14px 16px", outline:"none", borderRadius:6 },
  charCount: { position:"absolute", right:14, top:"50%", transform:"translateY(-50%)", fontSize:11 },
  btn: { background:"#e8ff47", color:"#080808", border:"none", padding:"13px 24px", fontFamily:"'Barlow Condensed',sans-serif", fontWeight:700, fontSize:15, letterSpacing:"0.15em", cursor:"pointer", borderRadius:6, transition:"all 0.15s" },
  btnSecondary: { background:"#111", color:"#e8ff47", border:"1px solid #e8ff47" },
  btnRow: { display:"flex", gap:8 },
  uploadZone: { border:"1px dashed #1e1e1e", borderRadius:8, minHeight:180, display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer", overflow:"hidden", background:"#0a0a0a" },
  uploadPlaceholder: { display:"flex", flexDirection:"column", alignItems:"center", gap:8, color:"#2a2a2a", fontSize:13 },
  uploadIcon: { fontSize:28, color:"#222" },
  uploadHint: { fontSize:11, color:"#1e1e1e" },
  preview: { width:"100%", maxHeight:260, objectFit:"contain" },
  videoWrap: { position:"relative", borderRadius:8, overflow:"hidden", background:"#000", minHeight:220 },
  video: { width:"100%", display:"block", minHeight:220, objectFit:"cover" },
  scanLine: { position:"absolute", left:0, right:0, height:2, background:"rgba(232,255,71,0.5)", pointerEvents:"none" },
  scanStatus: { fontSize:12, color:"#666", letterSpacing:"0.06em", padding:"6px 0 6px 10px", borderLeft:"2px solid #e8ff47" },
  loadingRow: { display:"flex", alignItems:"center", gap:12, padding:"16px 0", justifyContent:"center" },
  errorBox: { background:"#120808", border:"1px solid #2a0e0e", borderRadius:6, padding:"12px 16px", color:"#ff5555", fontSize:13 },
  resultCard: { background:"#0c0c0c", border:"1px solid #1e1e1e", borderRadius:10, padding:"24px", marginTop:8 },
  resultHeader: { fontSize:10, letterSpacing:"0.3em", color:"#4ade80", textTransform:"uppercase", marginBottom:12 },
  vinDisplay: { fontFamily:"'DM Mono',monospace", fontSize:12, color:"#333", letterSpacing:"0.15em", marginBottom:20, wordBreak:"break-all" },
  resultGrid: { display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:10, marginBottom:20 },
  resultCell: { background:"#111", borderRadius:6, padding:"12px 10px" },
  resultKey: { fontSize:9, letterSpacing:"0.25em", color:"#333", textTransform:"uppercase", marginBottom:6 },
  resultVal: { fontSize:18, fontFamily:"'Barlow Condensed',sans-serif", fontWeight:700, color:"#e8ff47" },
  resultActions: { display:"flex", gap:8 },
  // History
  historyHeader: { display:"flex", alignItems:"center", justifyContent:"space-between" },
  clearBtn: { fontSize:11, background:"none", border:"1px solid #2a2a2a", color:"#555", padding:"4px 10px", borderRadius:4, cursor:"pointer", letterSpacing:"0.05em", fontFamily:"'DM Mono',monospace" },
  emptyHistory: { display:"flex", flexDirection:"column", alignItems:"center", padding:"48px 0", color:"#2a2a2a", fontSize:13, gap:6 },
  emptyIcon: { fontSize:32, marginBottom:8 },
  historyList: { display:"flex", flexDirection:"column", gap:8 },
  historyCard: { background:"#0c0c0c", border:"1px solid #1a1a1a", borderRadius:8, padding:"14px 16px" },
  historyCardTop: { display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:6 },
  historyVehicle: { fontSize:16, fontFamily:"'Barlow Condensed',sans-serif", fontWeight:700, color:"#e8ff47", letterSpacing:"0.04em" },
  historyVin: { fontSize:11, fontFamily:"'DM Mono',monospace", color:"#333", letterSpacing:"0.12em", marginBottom:10 },
  historyMeta: { display:"flex", justifyContent:"space-between", alignItems:"center" },
  historyDate: { fontSize:10, color:"#333", letterSpacing:"0.05em" },
  reloadBtn: { fontSize:11, background:"none", border:"none", color:"#555", cursor:"pointer", fontFamily:"'DM Mono',monospace", letterSpacing:"0.05em", padding:0 },
  deleteBtn: { background:"none", border:"none", color:"#2a2a2a", cursor:"pointer", fontSize:12, padding:"0 0 0 8px", lineHeight:1 },
};

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&family=DM+Mono:wght@400;500&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes scanLine { 0%,100% { top:10% } 50% { top:85% } }
  @keyframes reveal { from { opacity:0; transform:translateY(10px) } to { opacity:1; transform:none } }
  .spin { display:inline-block; animation:spin 0.8s linear infinite; }
  .scanLine { animation:scanLine 2s ease-in-out infinite; }
  .resultReveal { animation:reveal 0.35s ease forwards; }
  .historyCard { transition: border-color 0.15s; }
  .historyCard:hover { border-color: #2a2a2a !important; }
  input:focus { border-color:#e8ff47 !important; box-shadow:0 0 0 2px rgba(232,255,71,0.06); }
  button:hover:not(:disabled) { opacity:0.8; }
`;
