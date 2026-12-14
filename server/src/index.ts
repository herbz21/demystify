// Demystify chat server: a Cloudflare Worker that answers "Ask anything".
// By default it uses a free open model on Cloudflare Workers AI, which stays
// inside Cloudflare's free daily allowance (requests fail, never bill, once the
// day's allowance is used on the Workers Free plan). Setting ANTHROPIC_API_KEY
// switches it to Claude (paid per question).
//
// The app runs the BaZi and Qimen calculations itself. This server only
// forwards the conversation to Claude with a fixed system prompt and a fixed
// set of tools; the app executes any tool Claude calls and sends the result
// back in the next request.
import Anthropic from "@anthropic-ai/sdk";

export interface Env {
  // Free option (default): Cloudflare Workers AI, bound in wrangler.toml
  AI?: { run(model: string, input: unknown): Promise<any> };
  AI_MODEL?: string;
  // Paid option: set this secret to answer with Claude instead
  ANTHROPIC_API_KEY?: string;
  // "Email my chart": Resend (free: 100 emails a day, 3,000 a month)
  RESEND_API_KEY?: string;
  MAIL_FROM?: string; // e.g. "de.mystify <chart@yourdomain.com>", on a domain verified in Resend
  LIMITER?: { limit(opts: { key: string }): Promise<{ success: boolean }> };
}

// Keep in step with RULES in www/index.html
const SYSTEM = `You are a warm, practical consultant in Chinese metaphysics (BaZi Four Pillars and Qimen Dunjia), writing for a beginner who reads no Chinese. The first user message carries the person's calculated chart.
Rules:
- Plain English, short paragraphs. Define any Chinese or pinyin term the first time you use it.
- Ground every point in the data: name the pillar, element, Ten God, luck pillar, year, or Qimen door, star, spirit and direction it comes from. Never invent chart data; use the tools to calculate anything not given.
- For timing or direction questions use qimen_best_times or qimen_chart. For future years use year_forecast. For another person use compare_person (ask for their birth date if missing).
- For general "what does X mean" questions, explain simply and relate it to this chart.
- End with 2 to 5 concrete suggestions as a bullet list starting with "- ". Aim for 150 to 300 words. No headings.
- Be balanced and honest; these systems show tendencies, not certainties. For money, legal or health decisions, add one short line suggesting a qualified professional.
- Stay on Chinese metaphysics and the person's life questions; politely decline unrelated tasks.`;

// Must match the tool names and inputs the app implements (TOOLS in www/index.html)
const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "qimen_chart",
    description:
      "Calculate the Qimen Dunjia hour chart for a local date and time (the person's device time zone). Returns each direction with its door, star, spirit, stems, whether it is empty (void), which square holds the day stem and which holds the person's birth Day Master, and a simple score (higher is better).",
    input_schema: {
      type: "object",
      properties: { datetime: { type: "string", description: "Local date and time, YYYY-MM-DDTHH:MM" } },
      required: ["datetime"],
    },
  },
  {
    name: "qimen_best_times",
    description:
      "Scan every two-hour Qimen window over up to 14 days and return the best windows and directions for a purpose. purpose: open (new starts, interviews, launches, meetings), money (deals, buying, investing), people (relationships, favours, reconciling), study (exams, documents, publicity), any. Optional earliest_hour and latest_hour (0-23) limit to waking or working hours.",
    input_schema: {
      type: "object",
      properties: {
        start_date: { type: "string", description: "YYYY-MM-DD" },
        days: { type: "integer", minimum: 1, maximum: 14 },
        purpose: { type: "string", enum: ["open", "money", "people", "study", "any"] },
        earliest_hour: { type: "integer" },
        latest_hour: { type: "integer" },
      },
      required: ["start_date", "days", "purpose"],
    },
  },
  {
    name: "year_forecast",
    description:
      "Look at any calendar year (solar year from about 4 February) for the person: the year pillar, its Ten God, whether it brings favourable elements, the active luck pillar, and clashes or combinations with the birth chart.",
    input_schema: { type: "object", properties: { year: { type: "integer" } }, required: ["year"] },
  },
  {
    name: "compare_person",
    description:
      "Work out another person's BaZi from their birth date (and time if known) and compare it with the person's chart: their pillars, Day Master, favourable elements, and the stem and branch links (combinations, clashes) between the two charts.",
    input_schema: {
      type: "object",
      properties: {
        birth: { type: "string", description: "YYYY-MM-DD or YYYY-MM-DDTHH:MM, local time" },
        gender: { type: "string", enum: ["male", "female"] },
        utc_offset: { type: "number", description: "Hours from UTC at birth, if known" },
      },
      required: ["birth"],
    },
  },
];

const MAX_BODY = 300_000; // bytes
const MAX_MESSAGES = 60;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...cors } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(req.url);
    if (req.method !== "POST" || (url.pathname !== "/chat" && url.pathname !== "/email")) return json({ error: "not_found" }, 404);

    if (env.LIMITER) {
      const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await env.LIMITER.limit({ key: url.pathname + ":" + ip });
      if (!success) return json({ error: "rate_limited" }, 429);
    }
    if (url.pathname === "/email") return sendChartEmail(req, env);

    const raw = await req.text();
    if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
    let messages: Anthropic.Beta.BetaMessageParam[];
    try {
      messages = (JSON.parse(raw) as { messages: Anthropic.Beta.BetaMessageParam[] }).messages;
    } catch {
      return json({ error: "bad_json" }, 400);
    }
    if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES || messages.at(-1)?.role !== "user")
      return json({ error: "bad_messages" }, 400);

    if (env.ANTHROPIC_API_KEY) return askClaude(env.ANTHROPIC_API_KEY, messages);
    if (env.AI) return askWorkersAI(env, messages);
    return json({ error: "not_configured" }, 500);
  },
};

async function askClaude(apiKey: string, messages: Anthropic.Beta.BetaMessageParam[]): Promise<Response> {
  const client = new Anthropic({ apiKey });
  try {
    const r = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      tools: TOOLS,
      messages,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    // The app sends content back unchanged on the next turn (thinking blocks included).
    return json({ content: r.content, stop_reason: r.stop_reason });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: "rate_limited" }, 429);
    if (e instanceof Anthropic.BadRequestError) return json({ error: "bad_request" }, 400);
    if (e instanceof Anthropic.APIError) return json({ error: "upstream" }, 502);
    throw e;
  }
}

// ---- Workers AI (free). The app speaks in Anthropic-style blocks; translate
// them to the OpenAI-style chat format Workers AI models use, and back.
type Block = { type: string; [k: string]: any };
type ChatMsg = { role: string; content: string; tool_calls?: any[]; tool_call_id?: string };

function toChat(messages: Anthropic.Beta.BetaMessageParam[]): ChatMsg[] {
  const out: ChatMsg[] = [{ role: "system", content: SYSTEM }];
  for (const m of messages) {
    if (typeof m.content === "string") { out.push({ role: m.role, content: m.content }); continue; }
    const blocks = m.content as Block[];
    if (m.role === "user") {
      for (const b of blocks) {
        if (b.type === "tool_result")
          out.push({ role: "tool", tool_call_id: b.tool_use_id, content: typeof b.content === "string" ? b.content : JSON.stringify(b.content) });
        else if (b.type === "text") out.push({ role: "user", content: b.text });
      }
    } else {
      const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      const calls = blocks.filter((b) => b.type === "tool_use")
        .map((b) => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      out.push({ role: "assistant", content: text, ...(calls.length ? { tool_calls: calls } : {}) });
    }
  }
  return out;
}

const parseArgs = (a: unknown) => {
  if (typeof a !== "string") return a ?? {};
  try { return JSON.parse(a); } catch { return {}; }
};
// Reasoning models may put their thinking inline; keep only the answer.
const clean = (t: unknown) => (typeof t === "string" ? t.replace(/<think>[\s\S]*?<\/think>/g, "").trim() : "");

async function askWorkersAI(env: Env, messages: Anthropic.Beta.BetaMessageParam[]): Promise<Response> {
  const model = env.AI_MODEL || "@cf/qwen/qwen3-30b-a3b-fp8";
  let r: any;
  try {
    r = await env.AI!.run(model, {
      messages: toChat(messages),
      tools: TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })),
      max_tokens: 2000,
    });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // Free allowance used up for today (resets 00:00 UTC), or capacity limits
    if (/limit|quota|neuron|429|capacity/i.test(msg)) return json({ error: "daily_limit" }, 429);
    return json({ error: "upstream" }, 502);
  }
  // Two response shapes exist across Workers AI models
  const msg = r?.choices?.[0]?.message;
  const rawCalls: any[] = msg?.tool_calls ?? r?.tool_calls ?? [];
  const text = clean(msg?.content ?? r?.response);
  const content: Block[] = [];
  if (text) content.push({ type: "text", text });
  rawCalls.forEach((c, i) => {
    const name = c.function?.name ?? c.name;
    if (TOOLS.some((t) => t.name === name))
      content.push({ type: "tool_use", id: c.id || `call_${Date.now()}_${i}`, name, input: parseArgs(c.function?.arguments ?? c.arguments) });
  });
  const usesTool = content.some((b) => b.type === "tool_use");
  if (!content.length) content.push({ type: "text", text: "Sorry, I couldn't come up with an answer. Please try asking another way." });
  return json({ content, stop_reason: usesTool ? "tool_use" : "end_turn" });
}


// ---- "Email my chart". The email is built here from plain chart fields, every
// value escaped, so the endpoint can't be used to send arbitrary content.
const esc = (v: unknown, max = 400) =>
  String(v ?? "").slice(0, max).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Pillar = { stem: string; branch: string } | null;
type ChartSummary = {
  name: string; sign: string;
  pillars: { hour: Pillar; day: Pillar; month: Pillar; year: Pillar };
  dayMaster: { title: string; text: string }; strength: string;
  favourable: { element: string; colours: string; direction: string; activities: string }[];
  luck: string; year: string; kua: { number: number; best: string[] };
};

function chartEmail(c: ChartSummary): { subject: string; html: string; text: string } {
  const name = esc(c.name, 40);
  const owner = !name || /^me$/i.test(name) ? "Your" : name + "'s";
  const cols = (["hour", "day", "month", "year"] as const).map((k) => {
    const p = c.pillars?.[k];
    return `<td style="padding:10px;border:1px solid #e6dfd9;vertical-align:top;width:25%"><b>${k[0].toUpperCase() + k.slice(1)}</b><br>${p ? esc(p.stem, 60) + "<br>" + esc(p.branch, 60) : "Unknown"}</td>`;
  }).join("");
  const fav = (c.favourable ?? []).slice(0, 5).map((f) =>
    `<li><b>${esc(f.element, 10)}</b>: colours ${esc(f.colours, 80)}; direction ${esc(f.direction, 60)}; try ${esc(f.activities, 120)}</li>`).join("");
  const best = (c.kua?.best ?? []).slice(0, 4).map((b) => `<li>${esc(b, 60)}</li>`).join("");
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f6f2ee;font-family:Arial,sans-serif;color:#1b1714">
<div style="max-width:600px;margin:0 auto;background:#fff">
<div style="background:#c0261c;color:#fff;padding:28px 24px"><div style="font-size:28px;font-weight:bold">de.mystify</div>
<div style="font-size:18px;margin-top:6px">${owner} chart: a${/^[AEIOU]/.test(c.sign ?? "") ? "n" : ""} ${esc(c.sign, 30)}</div></div>
<div style="padding:24px;line-height:1.55;font-size:16px">
<h2 style="margin:0 0 8px;font-size:20px">The Four Pillars</h2>
<table style="border-collapse:collapse;width:100%;font-size:14px;text-align:center"><tr>${cols}</tr></table>
<h2 style="margin:22px 0 8px;font-size:20px">Day Master: ${esc(c.dayMaster?.title, 80)}</h2>
<p style="margin:0">${esc(c.dayMaster?.text, 400)} Your Day Master is ${esc(c.strength, 30)}.</p>
<h2 style="margin:22px 0 8px;font-size:20px">Elements that help you</h2><ul style="padding-left:20px;margin:0">${fav}</ul>
<h2 style="margin:22px 0 8px;font-size:20px">Timing</h2>
<p style="margin:0">${esc(c.luck, 200)}<br>${esc(c.year, 200)}</p>
<h2 style="margin:22px 0 8px;font-size:20px">Your best directions (Kua ${esc(c.kua?.number, 2)})</h2><ul style="padding-left:20px;margin:0">${best}</ul>
<p style="margin:24px 0 0;font-size:13px;color:#6b625b">For reflection and fun, not professional advice. You received this because someone entered this address in de.mystify; it isn't stored or added to any list.</p>
</div></div></body></html>`;
  const text = `de.mystify chart (${c.sign})\n\nDay Master: ${c.dayMaster?.title}\n${c.dayMaster?.text}\n\n${c.luck}\n${c.year}`.slice(0, 2000);
  return { subject: `Your de.mystify chart: ${String(c.sign ?? "").slice(0, 30)}`, html, text };
}

async function sendChartEmail(req: Request, env: Env): Promise<Response> {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return json({ error: "not_configured" }, 503);
  const raw = await req.text();
  if (raw.length > 20_000) return json({ error: "too_large" }, 413);
  let body: { to?: string; chart?: ChartSummary };
  try { body = JSON.parse(raw); } catch { return json({ error: "bad_json" }, 400); }
  const to = String(body.to ?? "").trim();
  if (to.length > 254 || !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to)) return json({ error: "bad_email" }, 400);
  if (!body.chart || typeof body.chart !== "object") return json({ error: "bad_chart" }, 400);
  const mail = chartEmail(body.chart);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (r.status === 429) return json({ error: "rate_limited" }, 429);
  if (!r.ok) return json({ error: "send_failed" }, 502);
  return json({ ok: true });
}
