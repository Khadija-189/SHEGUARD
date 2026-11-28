/** Secondary destinations reachable from Dashboard, Safety Center and the footer. */
export const MORE_LINKS = [
  { key: 'safePlaces', to: '/safe-places', labelKey: 'more.safePlaces' },
  { key: 'incidents', to: '/incident-documentation', labelKey: 'more.incidents' },
  { key: 'fakeCall', to: '/safety-center#fake-call', labelKey: 'more.fakeCall' },
  { key: 'cycle', to: '/cycle', labelKey: 'more.cycle' },
  { key: 'pricing', to: '/pricing', labelKey: 'more.pricing' },
  { key: 'about', to: '/about', labelKey: 'more.about' },
] as const;
