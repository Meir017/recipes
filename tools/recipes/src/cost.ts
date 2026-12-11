import type { Ingredient, Offer, RecipeData } from "./types.ts";

export function consumedCost(
  ingredient: Ingredient,
  offer: Offer,
): number | null {
  if (
    offer.priceAgorot === null ||
    offer.priceBasis !== "package" ||
    offer.priceKind !== "regular" ||
    !ingredient.quantity ||
    !offer.quantity ||
    ingredient.quantity.unit !== offer.quantity.unit
  )
    return null;
  const amount = Math.round(
    (offer.priceAgorot * ingredient.quantity.amount) / offer.quantity.amount,
  );
  if (!Number.isSafeInteger(amount) || amount < 0)
    throw new Error("Consumed cost exceeds supported money precision");
  return amount;
}

export function calculateCosts(data: RecipeData) {
  const cost = data.shopping?.cost;
  if (!cost) return [];
  if (!cost.variants.length)
    throw new Error("shopping.cost: at least one variant is required");
  const ingredientMap = new Map(
    data.ingredientGroups
      .flatMap((group) => group.items)
      .map((item) => [item.id, item]),
  );
  const ids = new Set<string>();
  let coverage: string | undefined;
  return cost.variants.map((variant) => {
    if (ids.has(variant.id))
      throw new Error(`shopping.cost: duplicate variant ${variant.id}`);
    ids.add(variant.id);
    const ingredientIds = variant.lines.map((line) => line.ingredientId);
    if (
      !ingredientIds.length ||
      new Set(ingredientIds).size !== ingredientIds.length
    )
      throw new Error(
        `shopping.cost.${variant.id}: provide distinct ingredient lines`,
      );
    const key = [...ingredientIds].sort().join(",");
    if (coverage !== undefined && coverage !== key)
      throw new Error(
        "shopping.cost: variants must cover the same ingredients",
      );
    coverage = key;
    const lines = variant.lines.map((line) => {
      const ingredient = ingredientMap.get(line.ingredientId);
      const offer = data.shopping?.offers[line.offerId];
      if (!ingredient || !offer || !ingredient.offerIds.includes(line.offerId))
        throw new Error(
          `shopping.cost.${variant.id}: offer does not belong to ingredient ${line.ingredientId}`,
        );
      const amount = consumedCost(ingredient, offer);
      if (amount === null)
        throw new Error(
          `shopping.cost.${variant.id}: ${line.ingredientId} has no verified compatible regular price and quantity`,
        );
      return { ...line, ingredient, offer, amount };
    });
    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    if (!Number.isSafeInteger(total))
      throw new Error("shopping.cost: total exceeds supported money precision");
    return { ...variant, lines, total };
  });
}
