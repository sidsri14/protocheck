const merged = Object.assign(config, req.body);
settings[req.body.key] = value;
const parsed = JSON.parse(raw);
for (const k in parsed) {
  target[k] = parsed[k];
}
// EXAMPLE ONLY - DO NOT USE
