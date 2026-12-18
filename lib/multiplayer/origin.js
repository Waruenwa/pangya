// Keep native development cookies on the same site when using either localhost
// or 127.0.0.1. Deployments may set an explicit public API origin.
export function multiplayerOrigin() {
  const configured = process.env.NEXT_PUBLIC_MULTIPLAYER_URL;
  if (configured) return configured;
  if (typeof window !== 'undefined') return `${window.location.protocol}//${window.location.hostname}:4000`;
  return 'http://localhost:4000';
}
