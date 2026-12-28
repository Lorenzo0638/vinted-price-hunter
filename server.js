import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const PORT = Number(process.env.PORT || 10000);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const corsHeaders = {
  "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Content-Type": "application/json; charset=utf-8"
};

function send(res, status, data) {
  res.writeHead(status, corsHeaders);
  res.end(JSON.stringify(data));
}
async function bodyJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 18 * 1024 * 1024) throw new Error("PAYLOAD_TOO_LARGE");
  }
  return JSON.parse(raw || "{}");
}
function validVintedUrl(value) {
  try {
    const u = new URL(value);
    return ["vinted.it", "www.vinted.it", "vinted.com", "www.vinted.com"].includes(u.hostname);
  } catch { return false; }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders);
    return res.end();
  }
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res, 200, {
      ok: true,
      service: "Resell Intelligence API",
      aiConfigured: Boolean(OPENAI_API_KEY),
      listingProviderConfigured: Boolean(process.env.VINTED_AUTHORIZED_PROVIDER_URL && process.env.VINTED_AUTHORIZED_PROVIDER_KEY)
    });
  }
  if (req.method === "POST" && url.pathname === "/api/analyze") {
    if (!OPENAI_API_KEY) return send(res, 503, {
      error: "AI_NOT_CONFIGURED",
      message: "Il backend è online, ma manca OPENAI_API_KEY. Configurala nei segreti del servizio Render."
    });
    let input;
    try { input = await bodyJson(req); }
    catch (e) { return send(res, e.message === "PAYLOAD_TOO_LARGE" ? 413 : 400, { error: "INVALID_BODY" }); }

    if (!validVintedUrl(input.url)) return send(res, 400, { error: "INVALID_VINTED_URL", message: "Inserisci un link Vinted Italia valido." });
    const photos = Array.isArray(input.images) ? input.images : [];
    if (!photos.length) return send(res, 400, {
      error: "PHOTOS_REQUIRED",
      message: "Per analizzare autenticità, condizioni e dettagli servono le fotografie dell'annuncio. Il link da solo non dà accesso autorizzato alle immagini."
    });
    if (photos.length > 8 || photos.some(x => typeof x !== "string" || !/^data:image\/(jpeg|jpg|png|webp);base64,/.test(x))) {
      return send(res, 400, { error: "INVALID_IMAGES", message: "Carica al massimo 8 immagini JPG, PNG o WebP." });
    }

    const content = [{
      type: "input_text",
      text: `Analizza le foto di un articolo di seconda mano da un annuncio Vinted Italia.
Link fornito dall'utente: ${input.url}
Prezzo richiesto, se noto: ${input.askingPrice ?? "non fornito"} EUR.
Non dichiarare mai autenticità certa. Cerca indicatori visivi di rischio contraffazione, dettagli mancanti e prove da chiedere al venditore. Non identificare il modello se non hai elementi sufficienti. Non inventare prezzi, comparabili o dati di mercato. I prezzi di rivendita devono derivare esclusivamente da dati Vinted Italia: se non sono forniti comparabili verificati, restituisci null per la stima di mercato e spiega che servono comparabili. Restituisci SOLO JSON con schema:
{
 "itemName": string|null, "brand": string|null, "model": string|null, "category": string|null, "size": string|null,
 "condition": "new_with_tags"|"like_new"|"good"|"fair"|"poor"|"uncertain",
 "visibleWear": string[], "photoObservations": string[],
 "authenticityRisk": "low"|"medium"|"high"|"undetermined",
 "authenticitySignals": string[], "missingChecks": string[], "counterfeitWarning": string,
 "marketResaleEstimateEUR": null, "marketDataStatus": "missing_vinted_comparables",
 "decision": "insufficient_data",
 "confidence": "low"|"medium"|"high"
}
La valutazione di autenticità è solo un triage visivo, non una certificazione. Se il logo o i dettagli non sono leggibili, dichiaralo.`
    }];
    for (const data of photos) content.push({ type: "input_image", image_url: data, detail: "high" });

    try {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { "Authorization": `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          input: [{ role: "user", content }],
          text: { format: { type: "json_object" } },
          max_output_tokens: 1200
        })
      });
      const payload = await response.json();
      if (!response.ok) return send(res, 502, { error: "AI_PROVIDER_ERROR", message: payload.error?.message || "Errore dal servizio AI." });
      const output = (payload.output || []).flatMap(x => x.content || []).find(x => x.type === "output_text")?.text;
      if (!output) return send(res, 502, { error: "EMPTY_AI_RESPONSE" });
      let analysis;
      try { analysis = JSON.parse(output); } catch { return send(res, 502, { error: "INVALID_AI_JSON" }); }
      return send(res, 200, {
        analysis,
        limits: {
          listingData: "Il backend non legge automaticamente il contenuto dell'annuncio: non esiste un accesso pubblico autorizzato alla ricerca/lettura degli annunci Vinted per questo caso d'uso.",
          pricing: "Nessuna stima di mercato viene prodotta senza comparabili Vinted Italia verificati.",
          authenticity: "Valutazione visiva preliminare, mai certificazione."
        }
      });
    } catch (error) {
      return send(res, 500, { error: "SERVER_ERROR", message: "Errore temporaneo durante l'analisi." });
    }
  }
  return send(res, 404, { error: "NOT_FOUND" });
});

server.listen(PORT, "0.0.0.0", () => console.log(`Resell Intelligence API listening on ${PORT}`));
