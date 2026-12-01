import "server-only";
import { createClient } from "@supabase/supabase-js";

// Existing configured USD rates per million text tokens.
// These are estimates, not verified live billing prices.
const MODEL_PRICING = {
  "gpt-5-mini": { input: 0.25, output: 2 },
  "gpt-5": { input: 1.25, output: 10 },
  "gpt-5-nano": { input: 0.05, output: 0.40 },
  "gpt-5.4-mini": { input: 0.75, output: 4.50 },
};

function nonnegative(value) {
  if (value == null || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function tokens(value) {
  const number = nonnegative(value);
  return number !== null && Number.isInteger(number) && number <= 2147483647 ? number : null;
}

export function calculateAIUsage({
  provider = null, model = null,
  inputTokens = null, outputTokens = null, totalTokens = null,
  estimatedCost = null, creditsUsed = null, creditCostUsd = null,
} = {}) {
  const resolvedProvider = typeof provider === "string" && provider.trim()
    ? provider.trim().toLowerCase()
    : typeof model === "string" && /^(gpt-|o[134](?:-|$)|dall-e)/.test(model)
      ? "openai" : null;
  const input = tokens(inputTokens);
  const output = tokens(outputTokens);
  const total = tokens(totalTokens) ?? (input !== null && output !== null ? tokens(input + output) : null);
  const credits = nonnegative(creditsUsed);
  const creditRate = nonnegative(creditCostUsd);
  const manual = nonnegative(estimatedCost);
  const pricing = resolvedProvider === "openai" && Object.hasOwn(MODEL_PRICING, model) ? MODEL_PRICING[model] : null;
  let cost = null;
  let source = "unknown";
  let inputCost = null;
  let outputCost = null;
  if (manual !== null) {
    cost = manual;
    source = "manual_estimate";
  } else if (estimatedCost == null && pricing && input !== null && output !== null && (input + output > 0)) {
    inputCost = input * pricing.input / 1000000;
    outputCost = output * pricing.output / 1000000;
    cost = inputCost + outputCost;
    source = "openai_model_pricing";
  } else if (estimatedCost == null && resolvedProvider === "runway" && credits !== null && creditRate !== null) {
    cost = credits * creditRate;
    source = "runway_configured_credit_rate";
  }
  if (cost !== null && !Number.isFinite(cost)) { cost = null; source = "unknown"; }
  return {
    provider: resolvedProvider, input, output, total, credits, cost,
    metadata: {
      pricing_source: source,
      cost_status: cost === null ? "unknown" : "estimated",
      currency: "USD",
      input_tokens: input, output_tokens: output, total_tokens: total,
      estimated_cost_usd: cost,
      input_cost_usd: inputCost, output_cost_usd: outputCost,
      pricing_input_per_1m: source === "openai_model_pricing" ? pricing.input : null,
      pricing_output_per_1m: source === "openai_model_pricing" ? pricing.output : null,
      credits_used: credits,
      credit_cost_usd: source === "runway_configured_credit_rate" ? creditRate : null,
    },
  };
}

export async function logAIUsage({
  userId = null, shopId = null, productId = null,
  operation, provider = null, model = null, status = "success",
  inputTokens = null, outputTokens = null, totalTokens = null,
  estimatedCost = null, creditsUsed = null, creditCostUsd = null,
  metadata = null,
} = {}) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
      console.error("AI usage configuration missing");
      return { success: false };
    }
    if (typeof operation !== "string" || !operation.trim()) return { success: false };
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const usage = calculateAIUsage({ provider, model, inputTokens, outputTokens, totalTokens, estimatedCost, creditsUsed, creditCostUsd });
    const { error } = await supabase.from("ai_usage").insert({
      user_id: userId, shop_id: shopId, product_id: productId,
      operation, provider: usage.provider, model, status,
      input_tokens: usage.input, output_tokens: usage.output, total_tokens: usage.total,
      estimated_cost: usage.cost, credits_used: usage.credits,
      metadata: { ...(metadata || {}), ...usage.metadata },
    });
    if (error) {
      console.error("AI usage logging error:", error.code);
      return { success: false };
    }
    return { success: true, estimatedCost: usage.cost };
  } catch (error) {
    console.error("AI usage logging failed");
    return { success: false };
  }
}
