"use strict";
const el = id => document.getElementById(id);
const key = name => name.trim().normalize().replace(/[’‘]/g,"'").replace(/\s+/g, " ").toLowerCase();
const format = number => number.toLocaleString("nl-NL");
const date = iso => new Date(iso).toLocaleString("nl-NL", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Amsterdam"
});
const baseline = {
  start:"2026-12-21T15:06:00+01:00",
  players:[
    {name:"MB",base:6014,weekly:408},
    {name:"DB",base:5792,weekly:330},
    {name:"Willy’s nacho’s",base:5760,weekly:286},
    {name:"Teun",base:5708,weekly:346},
    {name:"Tycho-444",base:5678,weekly:390},
    {name:"Jesse335",base:5566,weekly:316},
    {name:"Van bronckhorst",base:5416,weekly:346},
    {name:"Rutger Timmer",base:4280,weekly:360}
  ]
};
const initialStand = {...baseline, updated:baseline.start, players:baseline.players.map(p => ({...p,total:p.base}))};
let stand = initialStand;
let editorSource;

function validate(data) {
  if (!data || !Array.isArray(data.players) || !data.players.length ||
      !Number.isFinite(Date.parse(data.start)) || !Number.isFinite(Date.parse(data.updated))) {
    throw new Error("Geen geldige winterstand. Controleer het bestand.");
  }
  const seen = new Set();
  for (const player of data.players) {
    if (typeof player?.name !== "string" || !key(player.name) || /[\r\n]/.test(player.name) ||
        seen.has(key(player.name)) || !Number.isSafeInteger(player.base) ||
        !Number.isSafeInteger(player.total) || !Number.isSafeInteger(player.total - player.base) ||
        (player.weekly !== undefined && !Number.isSafeInteger(player.weekly)) ||
        (player.previousPlace !== undefined && (!Number.isInteger(player.previousPlace) ||
          player.previousPlace < 1 || player.previousPlace > data.players.length))) {
      throw new Error("Ongeldige of dubbele speler in de stand.");
    }
    seen.add(key(player.name));
  }
  return data;
}

function checkBaseline(data) {
  validate(data);
  if (data.start !== baseline.start || data.players.length !== baseline.players.length ||
      baseline.players.some(p => !data.players.some(q => key(q.name) === key(p.name) && q.base === p.base))) {
    throw new Error("Deze nulmeting verschilt van die van jullie poule.");
  }
  return data;
}

function buildStand(text, previous, now) {
  const totals = new Map();
  for (const line of text.trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.trim().split(/\s+/);
    const weekly = parts.pop();
    const total = parts.pop();
    const name = parts.join(" ");
    const score = /^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/;
    if (!name || !score.test(total) || !score.test(weekly)) {
      throw new Error(`Controleer naam, totaal en weekscore: ${line}`);
    }
    const id = key(name);
    if (totals.has(id)) throw new Error(`Dubbele naam: ${name}. Gebruik unieke namen.`);
    totals.set(id, {total:Number(total.replaceAll(".", "")), weekly:Number(weekly.replaceAll(".", ""))});
  }
  const positions = new Map(rank(previous.players).map(p => [p.name,p.place]));
  const players = previous.players.map(player => {
    const id = key(player.name);
    if (!totals.has(id)) throw new Error(`Ontbreekt of anders gespeld: ${player.name}`);
    const {total, weekly} = totals.get(id);
    totals.delete(id);
    return {name: player.name, base: player.base, total, weekly, previousPlace:positions.get(player.name)};
  });
  if (totals.size) throw new Error(`Onbekende speler: ${totals.values().next().value.name}`);
  return checkBaseline({start: previous.start, updated: now, players});
}

function rank(players) {
  const sorted = players.map(p => ({...p, points:p.total - p.base}))
    .sort((a,b) => b.points - a.points || a.name.localeCompare(b.name,"nl"));
  let place;
  return sorted.map((p,i) => {
    if (!i || sorted[i-1].points !== p.points) place = i+1;
    return {...p, place, gap:sorted[0].points - p.points};
  });
}

function render(local = false) {
  el("board").hidden = false;
  el("source").textContent = `Vergelijk met: ${date((editorSource ?? stand).updated)}`;
  el("subtitle").textContent = `${stand.players.length} spelers · Nulmeting ${date(stand.start)}`;
  el("stamp").textContent = `${local ? "Lokaal voorbeeld · " : ""}${date(stand.updated)}`;
  const body = el("board").tBodies[0];
  const selected = body.querySelector('[aria-pressed="true"]')?.textContent;
  body.replaceChildren();
  for (const entry of rank(stand.players)) {
    const row = body.insertRow();
    if (entry.place === 1) row.className = "leader";
    const position = row.insertCell();
    position.textContent = entry.place;
    const change = (entry.previousPlace ?? entry.place) - entry.place;
    const trend = document.createElement("span");
    trend.className = change > 0 ? "up" : change < 0 ? "down" : "";
    trend.textContent = change ? `${change > 0 ? "↑" : "↓"}${Math.abs(change)}` : "–";
    position.append(trend);
    const player = document.createElement("button");
    player.textContent = entry.name;
    player.setAttribute("aria-pressed", String(entry.name === selected));
    player.onclick = () => {
      const active = body.querySelector('[aria-pressed="true"]');
      active?.setAttribute("aria-pressed", "false");
      if (player !== active) player.setAttribute("aria-pressed", "true");
    };
    row.insertCell().append(player);
    const weekly = entry.weekly === undefined ? "–" : format(entry.weekly);
    for (const value of [entry.gap ? format(entry.gap) : "–", format(entry.points), weekly]) {
      row.insertCell().textContent = value;
    }
  }
}

function setupEditor() {
  let previews = [];
  el("hint").textContent = `Gebruik dezelfde ${stand.players.length} namen als in de ranglijst. De volgorde maakt niet uit.`;

  function clearDraft() {
    previews.forEach(url => URL.revokeObjectURL(url));
    previews = [];
    el("images").replaceChildren();
    el("shots").value = "";
    el("review").reset();
    for (const id of ["check","status","result"]) el(id).textContent = "";
  }

  el("scores").oninput = () => {
    editorSource ??= stand;
    el("verified").checked = false;
    el("check").textContent = el("result").textContent = "";
  };

  // Locate rows by yellow totals and retain the white names and round scores.
  function prepare(img) {
    const canvas = document.createElement("canvas");
    const w = canvas.width = 1000;
    const h = canvas.height = Math.round(w * img.naturalHeight / img.naturalWidth);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img,0,0,w,h);
    const pixels = ctx.getImageData(0,0,w,h);
    const rgba = pixels.data;
    const rows = [];
    for (let y=0; y<h; y++) {
      let count = 0;
      for (let x=0; x<w; x++) {
        const i = 4*(y*w+x);
        const yellow = x>675 && x<855 && rgba[i]>110 && rgba[i+1]>100 && rgba[i]>rgba[i+2];
        // On the selected blue row, antialiased gold edges contain more blue than red.
        const edge = x>675 && x<855 && rgba[i]>110 && rgba[i+1]>100 && rgba[i+2]>rgba[i];
        const white = ((x>170 && x<668) || x>855) && Math.min(rgba[i],rgba[i+1],rgba[i+2])>155;
        if (yellow) count++;
        rgba[i] = rgba[i+1] = rgba[i+2] = yellow || edge || white ? 0 : 255;
      }
      if (count>5) {
        const last = rows.at(-1);
        if (!last || y-last.end>20) rows.push({start:y,end:y});
        else last.end = y;
      }
    }
    ctx.putImageData(pixels,0,0);
    const bands = rows.filter(row => row.end-row.start>10);
    if (!bands.length) throw new Error("Geen gele totalen gevonden. Kies een screenshot op volledige breedte.");
    const strip = document.createElement("canvas");
    strip.width = 850;
    strip.height = 86*bands.length;
    const out = strip.getContext("2d");
    out.fillStyle = "white";
    out.fillRect(0,0,strip.width,strip.height);
    bands.forEach(({start,end},i) => {
      out.drawImage(canvas,150,Math.round((start+end)/2)-36,strip.width,72,0,86*i+7,strip.width,72);
    });
    return strip;
  }

  function readLines(text) {
    return text.split(/\r?\n/).map(line => line.trim()
      .replace(/^\d+[.)]?\s+(?=\D)/,"")
      .replace(/\s*(?:punten|pts?|pnt)\.?$/i,"").trim())
      .filter(line => /\p{L}/u.test(line) && /\s-?\d[\d.]*$/.test(line));
  }

  async function loadOCR() {
    if (!window.Tesseract) await new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Kan tekstherkenning niet laden. Controleer je internetverbinding."));
      document.head.append(script);
    });
    return window.Tesseract.createWorker("eng", 1, {
      workerPath:"https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js",
      errorHandler: error => {
        el("status").className = "bad";
        el("status").textContent = `Tekstherkenning mislukt: ${error}. Vul de regels handmatig in.`;
      }
    });
  }

  function busy(value) {
    for (const id of ["shots","restore","scores","verified","save"]) el(id).disabled = value;
  }
  el("shots").onchange = async event => {
    const files = [...event.target.files];
    if (!files.length) return;
    editorSource ??= stand;
    clearDraft();
    busy(true);
    const status = el("status");
    status.className = "";
    status.textContent = "Tekstherkenning laden…";
    let worker;
    try {
      for (const file of files) {
        const img = new Image();
        img.alt = `Screenshot ${previews.length+1}`;
        img.src = URL.createObjectURL(file);
        previews.push(img.src);
        el("images").append(img);
        await img.decode();
      }
      worker = await loadOCR();
      await worker.setParameters({tessedit_pageseg_mode:"6"});
      const lines = [];
      for (const [i,img] of [...el("images").children].entries()) {
        status.textContent = `Afbeelding ${i+1} van ${files.length} lezen…`;
        const {data} = await worker.recognize(prepare(img));
        lines.push(...readLines(data.text));
      }
      el("scores").value = lines.join("\n");
      status.textContent = lines.length
        ? `${lines.length} regels herkend. Vergelijk ze met de afbeelding en vul ontbrekende spelers aan.`
        : "Geen volledige regels herkend. Kies een scherpere uitsnede of typ de regels over.";
    } catch (error) {
      status.className = "bad";
      status.textContent = `Lezen mislukt: ${error.message ?? error}. Vul de regels handmatig in.`;
    } finally {
      busy(false);
      if (worker) await worker.terminate();
    }
  };

  el("review").onsubmit = event => {
    event.preventDefault();
    try {
      const next = buildStand(el("scores").value, editorSource ?? stand, new Date().toISOString());
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(next,null,2)],{type:"application/json"}));
      link.download = "stand.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      stand = next;
      editorSource = undefined;
      clearDraft();
      render(true);
      el("result").textContent = "Download gestart. Bewaar het bestand en vervang stand.json op GitHub om de stand te delen.";
    } catch (error) {
      el("check").textContent = error.message;
    }
  };

  el("restore").onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    busy(true);
    try {
      const data = checkBaseline(JSON.parse(await file.text()));
      stand = data;
      editorSource = data;
      clearDraft();
      render(true);
      el("result").textContent = "Lokale stand geladen. Je kunt nu een nieuw screenshot kiezen.";
    } catch (error) {
      el("check").textContent = `Import mislukt: ${error.message}`;
    } finally {
      event.target.value = "";
      busy(false);
    }
  };

}

function showTab() {
  const admin = location.hash === "#admin";
  el("rankingPanel").hidden = admin;
  el("editor").hidden = !admin;
  el("rankingTab").ariaCurrent = admin ? "false" : "page";
  el("adminTab").ariaCurrent = admin ? "page" : "false";
}

function init() {
  setupEditor();
  showTab();
  if (location.protocol === "file:") {
    render(true);
    window.addEventListener("hashchange", showTab);
    return;
  }

  el("editor").inert = true;
  let published;
  let loading = false;
  let timer;
  async function refresh() {
    if (loading || document.hidden || (published && !el("editor").hidden)) return;
    loading = true;
    try {
      const response = await fetch("stand.json", {cache:"no-store", signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error(`stand.json: HTTP ${response.status}`);
      const data = await response.json();
      const next = data === null ? initialStand : checkBaseline(data);
      // Keep a local preview until the published standings actually change.
      const snapshot = JSON.stringify(next);
      if (snapshot !== published) {
        published = snapshot;
        stand = next;
        render();
        el("editor").inert = false;
      }
      el("error").textContent = "";
    } catch (error) {
      const message = published ? "Verversen mislukt. De getoonde stand kan verouderd zijn." : "Stand niet geladen.";
      el("error").textContent = `${message} ${error.message} We proberen het automatisch opnieuw.`;
    } finally {
      loading = false;
    }
  }

  function resume() {
    clearInterval(timer);
    if (document.hidden) return;
    refresh();
    if (el("editor").hidden || !published) timer = setInterval(refresh, 60000);
  }
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pageshow", event => { if (event.persisted) resume(); });
  window.addEventListener("hashchange", () => {
    showTab();
    resume();
  });
  resume();
}
init();
