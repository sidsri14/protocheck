const ALLOWED = new Set(["name", "theme", "locale"]);
function sanitize(input) {
  const out = Object.create(null);
  for (const key of Object.keys(input || {})) {
    if (ALLOWED.has(key)) out[key] = input[key];
  }
  return out;
}
