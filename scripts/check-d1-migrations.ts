// Fails unless every migration in database/migrations is already applied to
// the target D1 database. Deploy runs this with --remote before shipping code,
// so a release can never go live ahead of the schema it needs.
//
// Usage: node scripts/check-d1-migrations.ts --remote
//        node scripts/check-d1-migrations.ts --local --config <file> --persist-to <dir>
import { spawnSync } from "node:child_process";

const NONE_PENDING = "No migrations to apply";

const result = spawnSync(
  "./node_modules/.bin/wrangler",
  ["d1", "migrations", "list", "DB", ...process.argv.slice(2)],
  { encoding: "utf8" },
);
const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;

if (result.status !== 0) {
  console.error(output);
  console.error("Could not read D1 migration state; refusing to continue.");
  process.exit(1);
}

if (!output.includes(NONE_PENDING)) {
  console.error(output);
  console.error(
    "D1 has unapplied migrations. Approve and run the 'Migrate D1 (remote)' " +
      "workflow first; Deploy re-runs automatically when it succeeds.",
  );
  process.exit(1);
}

console.log("D1 schema is up to date: no pending migrations.");
