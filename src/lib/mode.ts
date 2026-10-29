/**
 * Two builds of the same app:
 *  - live (default): staff sign in; data comes from the Worker API (D1 database + Twilio).
 *  - demo (`npm run build:demo`): everything is simulated in the browser, no sign-in.
 */
export const IS_LIVE = import.meta.env.VITE_APP_MODE !== "demo"
