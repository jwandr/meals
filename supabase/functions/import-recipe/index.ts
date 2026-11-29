// Reads a recipe page and returns its schema.org Recipe data (title, servings, ingredients, method).
// Deploy: supabase functions deploy import-recipe
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Only ordinary public https hostnames: no IP addresses, localhost or internal names.
function safeUrl(raw: string): URL {
  const u = new URL(raw);
  const h = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.port || u.username || !h.includes(".") || h.includes(":") ||
      /^[\d.]+$/.test(h) || /(\.local|\.internal|\.localhost|\.)$/.test(h)) throw new Error("That link isn't allowed");
  return u;
}

async function fetchPage(raw: string): Promise<string> {
  let url = safeUrl(raw);
  for (let i = 0; i < 5; i++) {
    const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10000),
      headers: { "User-Agent": "Mozilla/5.0 (MealPlanner recipe import)", Accept: "text/html" } });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      url = safeUrl(new URL(r.headers.get("location")!, url).href); continue;
    }
    if (!r.ok || !r.body) throw new Error(`The site returned ${r.status}`);
    const reader = r.body.getReader(), dec = new TextDecoder();
    let out = "", size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) return out + dec.decode();
      size += value.length;
      if (size > 4_000_000) { await reader.cancel(); throw new Error("Page is too large"); }
      out += dec.decode(value, { stream: true });
    }
  }
  throw new Error("Too many redirects");
}

function findRecipe(n: any): any {
  if (!n || typeof n !== "object") return null;
  if ([n["@type"]].flat().includes("Recipe")) return n;
  for (const v of Object.values(n)) { const f = findRecipe(v); if (f) return f; }
  return null;
}
function findById(n: any, id: string): any {
  if (!n || typeof n !== "object") return null;
  if (n["@id"] === id && (n.url || n.contentUrl)) return n;
  for (const v of Object.values(n)) { const f = findById(v, id); if (f) return f; }
  return null;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  frac12: "½", frac14: "¼", frac34: "¾", deg: "°", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”", eacute: "é", egrave: "è", hellip: "…" };
const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
  if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? m;
  const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
// Plain text only: decode entities, then drop any markup.
const clean = (s: unknown) => decode(String(s ?? "")).replace(/<[^>]*>/g, " ").replace(/[ \t\u00a0]+/g, " ").trim();

function methodText(n: any): string[] {
  if (!n) return [];
  if (typeof n === "string") return decode(n).replace(/<\/(p|li)>|<br\s*\/?>/gi, "\n").split("\n").map(clean).filter(Boolean);
  if (Array.isArray(n)) return n.flatMap(methodText);
  if (n.itemListElement) {
    const heading = n.name ? [clean(n.name).replace(/:$/, "") + ":"] : [];
    return [...heading, ...methodText(n.itemListElement)];
  }
  return methodText(n.text ?? n.name);
}

function httpUrl(raw: unknown, base: string): string {
  if (typeof raw !== "string" || !raw) return "";
  try { const u = new URL(decode(raw), base); return /^https?:$/.test(u.protocol) ? u.href : ""; } catch { return ""; }
}
// "image" can be a string, a list, an ImageObject, or a reference to one elsewhere on the page.
function imageUrl(img: any, root: any, base: string): string {
  for (const i of [img].flat()) {
    if (!i) continue;
    const target = typeof i === "string" ? i : i.url ?? i.contentUrl ?? (i["@id"] && (findById(root, i["@id"])?.url ?? findById(root, i["@id"])?.contentUrl));
    const u = httpUrl(target, base);
    if (u) return u;
  }
  return "";
}
function metaImage(html: string, base: string): string {
  const tag = html.match(/<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i)?.[0];
  return httpUrl(tag?.match(/content=["']([^"']+)["']/i)?.[1], base);
}
function minutes(iso: unknown): number | null {
  const m = String(iso ?? "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i);
  const n = m ? (+(m[1] ?? 0)) * 1440 + (+(m[2] ?? 0)) * 60 + (+(m[3] ?? 0)) : 0;
  return n || null;
}

function extract(html: string, base: string) {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let json; try { json = JSON.parse(m[1].trim()); } catch { continue; }
    const r = findRecipe(json);
    if (r) return {
      name: clean(r.name),
      serves: parseInt(String([r.recipeYield].flat()[0] ?? "").match(/\d+/)?.[0] ?? "") || null,
      image: imageUrl(r.image, json, base) || metaImage(html, base),
      ingredients: [r.recipeIngredient ?? []].flat().map(clean).filter(Boolean),
      method: methodText(r.recipeInstructions),
      times: { prep: minutes(r.prepTime), cook: minutes(r.cookTime), total: minutes(r.totalTime) },
    };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // Signed-in members only, so this can't be used as an open proxy.
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: member } = await sb.rpc("mp_is_member");
    if (!member) return reply({ error: "Not authorised" }, 401);
    const { url } = await req.json();
    const html = await fetchPage(String(url));
    const recipe = extract(html, String(url));
    return reply(recipe ?? { error: "No recipe data found on that page." });
  } catch (e) {
    return reply({ error: (e as Error).message });
  }
});
