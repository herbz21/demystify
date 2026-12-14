// Demystify chat server: a Cloudflare Worker that lets the app ask Claude
// without putting the Anthropic API key on anyone's phone.
//
// The app runs the BaZi and Qimen calculations itself. This server only
// forwards the conversation to Claude with a fixed system prompt and a fixed
// set of tools; the app executes any tool Claude calls and sends the result
// back in the next request.
import Anthropic from "@anthropic-ai/sdk";

export interface Env {
  ANTHROPIC_API_KEY: string;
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
    if (req.method !== "POST" || url.pathname !== "/chat") return json({ error: "not_found" }, 404);

    if (env.LIMITER) {
      const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await env.LIMITER.limit({ key: ip });
      if (!success) return json({ error: "rate_limited" }, 429);
    }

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

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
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
  },
};
