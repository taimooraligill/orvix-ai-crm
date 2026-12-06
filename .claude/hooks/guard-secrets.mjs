#!/usr/bin/env node
// PreToolUse guard (Write | Edit | MultiEdit | Bash).
// Blocks writing secret files, writing content that looks like a live credential,
// and shell commands that read or print secret files. Exit 2 blocks the tool call;
// the stderr text is shown to Claude.
import { readFileSync } from "node:fs";

let input = {};
try {
  input = JSON.parse(readFileSync(0, "utf8") || "{}");
} catch {
  process.exit(0); // malformed input: don't block
}

const tool = input.tool_name ?? "";
const ti = input.tool_input ?? {};

const block = (msg) => {
  process.stderr.write(
    `[guard-secrets] BLOCKED: ${msg}\nSecrets are set by the owner via \`! wrangler secret put NAME\`. Document only variable NAMES in .dev.vars.example / docs/env.md.\n`,
  );
  process.exit(2);
};

const SECRET_FILE = /(^|\/)(\.dev\.vars|\.env(\.[^/]*)?)$/;
const isExample = (p) => /\.example$/.test(p);

if (tool === "Bash") {
  const cmd = String(ti.command ?? "");
  const touchesSecretFile =
    /(^|[\s'"=/])(\.dev\.vars|\.env(\.[\w.-]+)?)(?![\w.-]*\.example)\b/.test(cmd);
  const reads =
    /\b(cat|less|more|head|tail|bat|grep|rg|sed|awk|cp|mv|base64|xxd|strings|source)\b|(^|\s)\.\s/.test(
      cmd,
    );
  if (touchesSecretFile && reads)
    block(`shell command reads or copies a secret file: ${cmd.slice(0, 200)}`);
  if (/\bwrangler\s+secret\s+put\b/.test(cmd))
    block("`wrangler secret put` must be run by the owner, not Claude.");
  if (/\b(printenv|env)\b\s*($|\|)/.test(cmd)) block("dumping the environment can leak secrets.");
  process.exit(0);
}

const path = String(ti.file_path ?? "");
if (path && SECRET_FILE.test(path) && !isExample(path)) block(`writing to secret file ${path}`);

const texts = [
  ti.content,
  ti.new_string,
  ...(Array.isArray(ti.edits) ? ti.edits.map((e) => e?.new_string) : []),
]
  .filter((t) => typeof t === "string")
  .join("\n");

const PATTERNS = [
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Groq API key", /gsk_[0-9A-Za-z]{40,}/],
  ["GitHub token", /\bgh[pousr]_[0-9A-Za-z]{36,}\b/],
  ["GitHub fine-grained token", /github_pat_[0-9A-Za-z_]{40,}/],
  ["sk- style API key", /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[baprs]-[0-9A-Za-z-]{10,}/],
  ["Private key block", /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  // Postgres URL with an inline password that is not an obvious placeholder.
  [
    "Postgres URL with password",
    /postgres(?:ql)?:\/\/[^:\s/@]+:(?!<|\*|\$\{|password@|PASSWORD@|pass@|xxx)[^@\s]{6,}@(?!localhost|127\.0\.0\.1)/,
  ],
];

for (const [name, re] of PATTERNS) {
  if (re.test(texts))
    block(
      `content contains what looks like a ${name}${path ? ` (file: ${path})` : ""}. Use an env var / Wrangler secret instead.`,
    );
}
process.exit(0);
