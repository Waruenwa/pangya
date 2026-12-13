// Native buttons own click and keyboard activation. Suppressing repeat keydown
// prevents held Enter from generating extra native clicks.
export function preventRepeatShotKey(event) {
  if (event.repeat && (event.key === 'Enter' || event.code === 'Space')) event.preventDefault();
}
