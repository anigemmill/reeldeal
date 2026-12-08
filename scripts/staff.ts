/*
  Manage Reeldeal staff: the people who can draft, publish and retire trend templates
  (/templates/trends). Staff are listed in public.platform_staff, which no app role can
  read or write; this script uses the owner connection.

    npm run staff -- --list
    npm run staff -- --add you@example.com [--note "Trend curator"]
    npm run staff -- --remove you@example.com

  The user must already exist in Supabase Auth. This never creates or changes auth users.
*/
import { parseArgs } from "node:util";
import { createPlatform } from "../src/server/platform";

async function main() {
  const { values } = parseArgs({
    options: { list: { type: "boolean" }, add: { type: "string" }, remove: { type: "string" }, note: { type: "string" } },
  });
  const actions = [values.list, values.add, values.remove].filter(Boolean).length;
  if (actions !== 1) throw new Error("Usage: --list | --add <email> [--note text] | --remove <email>");

  const p = await createPlatform();
  try {
    await p.db.system(async (sql) => {
      if (values.list) {
        const rows = await sql.query<{ email: string; note: string | null; added_at: Date }>(
          "select u.email, s.note, s.added_at from public.platform_staff s join auth.users u on u.id = s.user_id order by s.added_at",
        );
        if (!rows.length) console.log("No staff yet.");
        for (const r of rows) console.log(`${r.email}  added ${new Date(r.added_at).toISOString().slice(0, 10)}${r.note ? `  (${r.note})` : ""}`);
        return;
      }
      const email = (values.add ?? values.remove)!;
      const [user] = await sql.query<{ id: string }>("select id from auth.users where lower(email) = lower($1)", [email]);
      if (!user) throw new Error("No Supabase Auth user with that email. Create the user in Supabase (Authentication → Add user) first.");
      if (values.add) {
        await sql.query(
          "insert into public.platform_staff (user_id, note) values ($1, $2) on conflict (user_id) do update set note = coalesce(excluded.note, public.platform_staff.note)",
          [user.id, values.note ?? null],
        );
        console.log(`${email} is now Reeldeal staff and can manage trend templates.`);
      } else {
        const rows = await sql.query("delete from public.platform_staff where user_id = $1 returning user_id", [user.id]);
        console.log(rows.length ? `${email} is no longer staff.` : `${email} was not staff.`);
      }
    });
  } finally {
    await p.db.close();
  }
}
main().catch((e) => {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
});
