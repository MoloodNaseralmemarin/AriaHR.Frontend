// Verifies the server-side camelRun integration: creates a cloud environment, an agent
// and a session, checks a test reply and a follow-up in the same session.
// Usage: npm run camelrun:verify (reads CAMELRUN_API_KEY from the environment).

import { CAMELRUN_BASE_URL, createCamelRunClient, verifyCamelRunSession } from "./camelrun.mjs";

function scrub(text) {
  return String(text).replace(/cr_[A-Za-z0-9_]+/g, "[redacted]");
}

const apiKey = process.env.CAMELRUN_API_KEY;
if (!apiKey) {
  console.error("CAMELRUN_API_KEY is not set. Set it in your environment or in .env (see .env.example).");
  process.exit(1);
}

console.log(`camelRun base URL: ${CAMELRUN_BASE_URL}`);

try {
  const client = createCamelRunClient(apiKey);
  const result = await verifyCamelRunSession(client, { log: (line) => console.log(line) });
  console.log(`PASS: test reply and follow-up succeeded in session ${result.sessionId}`);
} catch (error) {
  console.error(`FAIL: ${scrub(error?.message ?? error)}`);
  process.exitCode = 1;
}
