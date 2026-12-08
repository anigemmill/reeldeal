import { beforeAll, describe, expect, it } from "vitest";
import { getTemplate } from "@/lib/templates/catalogue";
import { createMockProvider, type GenerateRequest } from "../ai/provider";
import type { Ctx } from "../context";
import type { AppError } from "../errors";
import { createTestPlatform } from "../testing";
import { parseCsv, signalsFromCsv, type TrendSource } from "../trends/sources";
import { addTrendSignal, draftFromTrendSignal, importTrendCsv, linkTrendSignal, listTrendSignals, setTrendSignalStatus, syncTrendSource } from "./trend-signals";
import { saveTrendTemplate } from "./trends";

/* Trend signals inbox: staff only. Aroha (Lakeside Lodge) is made staff; Dev is not. */
let t: Awaited<ReturnType<typeof createTestPlatform>>;
let staff: Ctx, dev: Ctx;
const prompts: GenerateRequest<unknown>[] = [];
const err = async (p: Promise<unknown>) => (await p.catch((e) => e)) as AppError;

const CSV = `Platform,Kind,Title,Region,URL,Posts,Growth %,Description
tiktok,hashtag,#slowtravel,NZ,https://www.tiktok.com/tag/slowtravel,"12,400",35%,"Calm, slow-paced travel clips"
Instagram,format,"""Things I'd tell a first-timer"" lists",AU,,,,
tiktok,sound,Upbeat whistle loop,US,,900,,
tiktok,hashtag,,NZ,,,,
youtube,hashtag,#roadtripnz,nz,http://insecure.example/x,,,
`;

beforeAll(async () => {
  t = await createTestPlatform({
    clips: 0,
    ai: createMockProvider((req) => {
      prompts.push(req);
      return {
        id: "Slow Travel Reel", name: "Slow travel", summary: "Calm, slow shots of one place.", description: "Long, calm shots and one line of text, ending on the call to action.",
        industries: ["accommodation"], goals: ["awareness"], formats: ["9:16"], cut_grid: "4", music_mood: "Calm", bpm_min: 70, bpm_max: 90,
        caption_style: "minimal", caption_position: "bottom", note: null,
        fields: [
          { key: "business", label: "Business name", example: "Lakeside Lodge", help: null, required: true, max: 30, default: null, is_business_name: true },
          { key: "cta", label: "Call to action", example: "Book now", help: null, required: true, max: 20, default: "Book now", is_business_name: false },
        ],
        slots: [
          { role: "Open", seconds: 4, want: "A calm wide view", keywords: ["wide", "view", "calm"], text: "Slow down", fallback: null, transition: "dissolve" },
          { role: "Detail", seconds: 3, want: "A quiet detail", keywords: ["detail", "close-up"], text: null, fallback: null, transition: "dissolve" },
          { role: "Call to action", seconds: 2.5, want: null, keywords: [], text: "{cta} · {business}", fallback: null, transition: "fade" },
        ],
      };
    }),
  });
  staff = await t.ctxFor(t.demo.tokens.aroha_owner_full);
  dev = await t.ctxFor(t.demo.tokens.dev_harbour_full);
  await t.p.db.system((sql) => sql.query("insert into public.platform_staff (user_id) values ($1)", [t.demo.ids.aroha]));
}, 120_000);

describe("trend signals", () => {
  it("parses CSV with quotes, commas and number columns", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
    const rows = signalsFromCsv(CSV);
    expect(rows[0]).toEqual({ line: 2, input: { platform: "tiktok", kind: "hashtag", title: "#slowtravel", region: "NZ", url: "https://www.tiktok.com/tag/slowtravel", description: "Calm, slow-paced travel clips", metrics: { posts: 12400, growth: 35 } } });
    expect(rows[1].input).toMatchObject({ platform: "instagram", title: '"Things I\'d tell a first-timer" lists' });
  });

  it("is staff-only", async () => {
    expect((await err(listTrendSignals(dev))).code).toBe("forbidden");
    expect((await err(importTrendCsv(dev, { csv: CSV }))).code).toBe("forbidden");
    const direct = await err(t.p.db.asUser(t.demo.ids.dev, (sql) => sql.query("insert into public.trend_signals (source, external_id, platform, kind, title, region) values ('csv', 'x', 'tiktok', 'hashtag', 'x', 'NZ')")));
    expect(String(direct.message ?? direct)).toMatch(/row-level security/);
    expect(await t.p.db.asUser(t.demo.ids.dev, (sql) => sql.query("select * from public.trend_signals"))).toEqual([]);
  });

  it("imports NZ, AU and global signals, skips the rest with reasons, and updates on re-import", async () => {
    const r = await importTrendCsv(staff, { csv: CSV });
    expect(r).toMatchObject({ added: 2, updated: 0 });
    expect(r.skipped.map((s) => s.line)).toEqual([4, 5, 6]);
    expect(r.skipped[0].reason).toMatch(/region US/);
    expect(r.skipped[1].reason).toMatch(/title/);
    expect(r.skipped[2].reason).toMatch(/url/);
    const again = await importTrendCsv(staff, { csv: CSV.replace("12,400", "20,000") });
    expect(again).toMatchObject({ added: 0, updated: 2 });
    const list = await listTrendSignals(staff);
    expect(list.counts).toEqual({ new: 2, used: 0, dismissed: 0 });
    expect(list.signals.find((s) => s.title === "#slowtravel")?.metrics).toEqual({ posts: 20000, growth: 35 });
    expect((await listTrendSignals(staff, { region: "au" })).signals).toHaveLength(1);
    expect((await importTrendCsv(staff, { csv: CSV, all_regions: true })).added).toBe(1);
  });

  it("adds a signal by hand", async () => {
    await addTrendSignal(staff, { platform: "instagram", kind: "format", title: "Room tour in one take", region: "GLOBAL" });
    expect((await err(addTrendSignal(staff, { platform: "instagram", kind: "format", title: "x", region: "New Zealand" }))).code).toBe("invalid_input");
  });

  it("syncs a connected vendor source, and says plainly when none is connected", async () => {
    expect((await err(syncTrendSource(staff, "acme"))).message).toMatch(/No trend-data vendor is connected/);
    const fake: TrendSource = {
      id: "acme",
      label: "Acme (test double)",
      fetch: async ({ regions }) => [
        { external_id: "h1", platform: "tiktok", kind: "hashtag", title: `#hotpools (${regions.join("/")})`, region: "NZ", metrics: { views: 5 } },
        { external_id: "h2", platform: "tiktok", kind: "hashtag", title: "#nyc", region: "US" },
      ],
    };
    const r = await syncTrendSource(staff, "acme", [fake]);
    expect(r).toMatchObject({ source: "acme", added: 1, updated: 0 });
    expect(r.skipped).toHaveLength(1);
    expect((await listTrendSignals(staff, {}, [fake])).sources).toEqual([{ id: "acme", label: "Acme (test double)" }]);
    expect((await err(syncTrendSource(dev, "acme", [fake]))).code).toBe("forbidden");
  });

  it("dismisses, drafts a template from a signal, and links it", async () => {
    const list = await listTrendSignals(staff);
    const slow = list.signals.find((s) => s.title === "#slowtravel")!;
    const other = list.signals.find((s) => s.title.startsWith('"Things'))!;
    expect((await setTrendSignalStatus(staff, other.id, "dismissed")).status).toBe("dismissed");
    expect((await listTrendSignals(staff, { status: "dismissed" })).signals.map((s) => s.id)).toEqual([other.id]);

    const d = await draftFromTrendSignal(staff, { signal_id: slow.id, notes: "Long, calm shots; one line of text." });
    expect(d.valid).toBe(true);
    expect(d.example_links).toEqual(["https://www.tiktok.com/tag/slowtravel"]);
    const prompt = String(prompts.at(-1)?.user);
    expect(prompt).toContain('"#slowtravel"');
    expect(prompt).toContain("posts: 12400"); // the all-regions import refreshed it
    expect(prompt).toContain("Long, calm shots");

    const saved = await saveTrendTemplate(staff, { definition: d.definition, example_links: d.example_links });
    const linked = await linkTrendSignal(staff, slow.id, saved.id);
    expect(linked).toMatchObject({ status: "used", template_id: "slow-travel-reel" });
    expect((await err(linkTrendSignal(staff, slow.id, "no-such-template"))).code).toBe("not_found");
    expect(getTemplate("pov-arrival")).toBeTruthy();
  });
});
