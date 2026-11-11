/**
 * The Workspace add-on switch: `company_subscriptions.operator_enabled`.
 * Off when there is no subscription row — an absent row grants nothing new.
 */
export function hasOperatorFeature(sub: { operator_enabled: boolean } | null | undefined): boolean {
  return sub?.operator_enabled === true;
}
