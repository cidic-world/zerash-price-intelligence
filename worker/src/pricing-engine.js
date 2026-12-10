export function calculateRecommendation(input) {
  const currentPrice = Number(input.currentPrice);
  const cost = Number(input.cost);
  const competitorPrice = Number(input.competitorPrice);
  const minMargin = Number(input.minMargin ?? 0.25);
  const maxChangePct = Number(input.maxChangePct ?? 10);
  const currency = String(input.currency ?? "USD").toUpperCase();
  if (![currentPrice,cost,competitorPrice,minMargin,maxChangePct].every(Number.isFinite) ||
      currentPrice <= 0 || cost < 0 || competitorPrice <= 0 ||
      minMargin < 0 || minMargin >= 0.95 || maxChangePct <= 0 || maxChangePct > 50 ||
      !/^[A-Z]{3}$/.test(currency)) {
    return { status:"insufficient_data", reason:"invalid_or_missing_pricing_inputs" };
  }
  const floor = cost / (1 - minMargin);
  const maxDelta = currentPrice * maxChangePct / 100;
  const lower = Math.max(0.01, currentPrice - maxDelta, floor);
  const upper = currentPrice + maxDelta;
  if (lower > upper || floor > upper) {
    return { status:"insufficient_data", reason:"margin_floor_exceeds_change_limit" };
  }
  const proposedPrice = Math.round(Math.min(upper, Math.max(lower, competitorPrice)) * 100) / 100;
  const grossMargin = proposedPrice === 0 ? 0 : (proposedPrice - cost) / proposedPrice;
  return {
    status:"pending_approval",
    currency,
    currentPrice:Math.round(currentPrice*100)/100,
    proposedPrice,
    minimumPrice:Math.round(floor*100)/100,
    grossMargin:Math.round(grossMargin*10000)/100,
    changePct:Math.round(((proposedPrice-currentPrice)/currentPrice)*10000)/100,
    rationale:"Competitor reference adjusted for the configured gross-margin floor and maximum-change guardrail.",
    inputs:{ competitorPrice, minMargin, maxChangePct }
  };
}

export function assertManualApproval(record, actorUid, workspaceOwnerUid) {
  if (!record || record.status !== "pending_approval") throw new Error("recommendation_not_pending");
  if (!actorUid || actorUid !== workspaceOwnerUid) throw new Error("owner_approval_required");
  if (!Number.isFinite(Number(record.proposed_price)) || Number(record.proposed_price) <= 0) throw new Error("invalid_approved_price");
  return true;
}
