import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rallyPlan } from "../src/competition/game-plan.ts";
import { moderateText } from "../src/server/moderation.ts";

test("moderation normalizes and rejects profanity, abuse and contact information", async () => {
  assert.equal(
    moderateText("  A turtle   in a tiny hat! ", 1, 120).text,
    "A turtle in a tiny hat!",
  );
  assert.equal(moderateText("assistant class", 2, 24).text, "assistant class");
  for (const value of [
    "FUCK",
    "ｆｕｃｋ",
    "f\u200buck",
    "f.u.c.k",
    "https://example.com",
    "kkkkkkkkkkkk",
    "name@example.com",
    "<script>",
  ]) {
    assert.equal(moderateText(value, 1, 120).error, "moderation", value);
  }
  for (const value of [" ", "a".repeat(121)])
    assert.equal(moderateText(value, 1, 120).error, "length");
  const encoded = moderateText("&lt;img src=x&gt;", 1, 120).text;
  assert.equal(
    renderToStaticMarkup(createElement("button", null, encoded)),
    "<button>&amp;lt;img src=x&amp;gt;</button>",
  );
  process.env.TERPRALLY_BLOCKED_PHRASES = "terrible mascot";
  const { moderateText: configured } =
    await import("../src/server/moderation.ts?configuration");
  assert.equal(configured("A terrible mascot!", 1, 120).error, "moderation");
  assert.equal(configured("Terrible mascots", 1, 120).text, "Terrible mascots");
  delete process.env.TERPRALLY_BLOCKED_PHRASES;
});

test(
  "Full and Showcase allocate balanced 3/4/30-player vote pools and exclude hidden submissions",
  { timeout: 30_000 },
  async () => {
    const db = new PGlite();
    try {
      const root = new URL("../supabase/migrations/", import.meta.url);
      for (const name of (await readdir(root)).sort())
        await db.exec(await readFile(new URL(name, root), "utf8"));
      for (const [count, code, perVoter, mode] of [
        [3, "ABCDEF", 1, "standard"],
        [4, "ABCDFG", 3, "standard"],
        [30, "ABCDGH", 5, "standard"],
        [3, "SHWCSE", 1, "showcase"],
        [4, "SHWCSF", 3, "showcase"],
        [30, "SHWCSG", 3, "showcase"],
      ]) {
        const [{ id }] = (
          await db.query(
            "insert into rally.sessions(join_code, opponent, tipoff_at, venue, mode, reward_title, reward_note, trivia_seconds, game_plan) values($1,'Away',now(),'Arena',$2,'Example','Example',20,$3::jsonb) returning id",
            [
              code,
              mode,
              mode === "showcase"
                ? JSON.stringify(rallyPlan(mode, () => 0, "Prompt"))
                : null,
            ],
          )
        ).rows;
        await db.query(
          `with players as (
        insert into rally.session_participants(session_id, identity_hash, display_name)
        select $1, lpad(i::text,64,'0'), 'Player ' || i from generate_series(1,$2::int) i returning id
      ) insert into rally.takes_responses(session_id,participant_id,body)
        select $1,id,'An original take' from players`,
          [id, count],
        );
        await db.query("select rally.assign_takes($1, now())", [id]);
        await db.query("select rally.assign_takes($1, now())", [id]);
        const matches = (
          await db.query(
            `select m.*, l.participant_id as left_author, r.participant_id as right_author
        from rally.valid_takes_matches m join rally.takes_responses l on l.id = m.left_id
        join rally.takes_responses r on r.id = m.right_id where m.session_id = $1`,
            [id],
          )
        ).rows;
        assert.equal(matches.length, count * perVoter);
        const voters = new Map();
        for (const { voter_id } of matches)
          voters.set(voter_id, (voters.get(voter_id) ?? 0) + 1);
        assert.equal(voters.size, count);
        assert.ok([...voters.values()].every((total) => total === perVoter));
        assert.equal(
          new Set(
            matches.map(
              (row) =>
                `${row.voter_id}:${[row.left_id, row.right_id].sort().join(":")}`,
            ),
          ).size,
          matches.length,
        );
        assert.ok(
          matches.every(
            (row) =>
              row.left_author !== row.voter_id &&
              row.right_author !== row.voter_id,
          ),
        );
        const exposures = (
          await db.query(
            "select assigned from rally.takes_exposures where session_id = $1",
            [id],
          )
        ).rows.map((row) => row.assigned);
        assert.equal(
          exposures.reduce((sum, amount) => sum + amount, 0),
          2 * matches.length,
        );
        assert.ok(
          Math.max(...exposures) - Math.min(...exposures) <=
            (count <= 4 ? 0 : 2),
        );
        const hidden = matches[0].left_id;
        await db.query(
          "select rally.hide_take($1,$2,now()+interval '10 seconds')",
          [id, hidden],
        );
        const [remaining] = (
          await db.query(
            "select count(*)::int as total from rally.valid_takes_matches where session_id=$1 and $2 in (left_id,right_id)",
            [id, hidden],
          )
        ).rows;
        assert.equal(remaining.total, 0);
      }
    } finally {
      await db.close();
    }
  },
);

test(
  "finalization persists merit order, fallback, exact ties and a single reward",
  { timeout: 30_000 },
  async () => {
    const db = new PGlite();
    const root = new URL("../supabase/migrations/", import.meta.url);
    try {
      for (const name of (await readdir(root)).sort())
        await db.exec(await readFile(new URL(name, root), "utf8"));
      const fixture = async (
        code,
        full,
        contestants,
        mode = "standard",
        current = false,
      ) => {
        const plan =
          current || mode === "showcase"
            ? rallyPlan(mode, () => 0, "Prompt")
            : [
                {
                  game: "bucketBlitz",
                  scoring: "championship",
                  seconds: 25,
                  attempts: [0, 1, 2, 3, 4],
                },
                ...(full ? [{ game: "takesVote", seconds: 55 }] : []),
                {
                  game: "clutchTime",
                  seconds: 34,
                  sequences: [
                    [0, 1, 2, 3],
                    [0, 1, 2, 3, 4, 5],
                  ],
                },
              ];
        const [{ id }] = (
          await db.query(
            `insert into rally.sessions(join_code,opponent,tipoff_at,venue,mode,reward_title,reward_note,trivia_seconds,starts_at,game_plan)
        values($1,'Away',now(),'Arena',$3,'Example','Example',20,now()-interval '10 minutes',$2::jsonb) returning id`,
            [code, JSON.stringify(plan), mode],
          )
        ).rows;
        const people = [];
        for (const [index, data] of contestants.entries()) {
          const [{ id: player }] = (
            await db.query(
              `insert into rally.session_participants(session_id,identity_hash,display_name)
          values($1,lpad($2::text,64,'0'),$3) returning id`,
              [id, index + 1, data.name],
            )
          ).rows;
          people.push(player);
          if (data.baskets !== undefined) {
            await db.query(
              `insert into rally.bucket_shots(session_id, participant_id,ordinal,direction_x,direction_y,power,made,precision)
            select $1,$2,i,0,1,0.5,i<$3::int,case when i<$3::int then $4::int else 0 end
            from generate_series(0,greatest(0,$3::int-1)) i`,
              [id, player, data.baskets, data.precision ?? 500],
            );
          }
          for (const [ordinal, correct] of (data.prefix ?? []).entries()) {
            const body = JSON.stringify(
              current || mode === "showcase"
                ? plan.find(({ game }) => game === "clutchTime").sequences[
                    ordinal
                  ]
                : Array(ordinal ? 6 : 4).fill("free-throw"),
            );
            await db.query(
              "insert into rally.clutch_submissions(session_id,participant_id,ordinal,positions,correct_prefix) values($1,$2,$3,$4::jsonb,$5)",
              [id, player, ordinal, body, correct],
            );
          }
        }
        return { id, people };
      };
      const finish = async (id) => {
        await Promise.all(
          Array.from({ length: 3 }, () =>
            db.query("select rally.finalize_bucket($1)", [id]),
          ),
        );
        return (
          await db.query(
            `select p.display_name as name, c.numerator, c.denominator, c.reward_reference as reward,
        c.creative_performance::float8 as creative from rally.championship_results c
        join rally.session_participants p on p.id=c.participant_id where c.session_id=$1 order by c.rank`,
            [id],
          )
        ).rows;
      };

      const quick = await fixture("ABCDEH", false, [
        { name: "Baskets", baskets: 3, prefix: [0, 0] },
        { name: "Memory", baskets: 0, prefix: [2, 6] },
        { name: "Perfect", baskets: 1, prefix: [4, 0], precision: 100 },
        { name: "Split", baskets: 1, prefix: [2, 2], precision: 900 },
        { name: "Precise", baskets: 1, prefix: [1, 1], precision: 900 },
        { name: "Ordinary", baskets: 1, prefix: [1, 1], precision: 100 },
        { name: "Identical", baskets: 1, prefix: [1, 1], precision: 100 },
        { name: "Skipped", baskets: 2 },
      ]);
      const quickRows = await finish(quick.id);
      assert.deepEqual(
        quickRows.slice(0, 5).map((row) => row.name),
        ["Baskets", "Memory", "Perfect", "Split", "Precise"],
      );
      assert.deepEqual(
        new Set(quickRows.slice(5).map((row) => row.name)),
        new Set(["Ordinary", "Identical"]),
      );
      assert.equal(quickRows.filter((row) => row.reward).length, 1);
      assert.deepEqual(await finish(quick.id), quickRows);

      const full = await fixture("ABCDEJ", true, [
        { name: "Objective", baskets: 1, prefix: [2, 0] },
        { name: "Creative", baskets: 1, prefix: [0, 0] },
        { name: "Third", baskets: 0, prefix: [0, 0] },
        { name: "Fourth", baskets: 0, prefix: [0, 0] },
      ]);
      const answers = [];
      for (const person of full.people) {
        const [{ id }] = (
          await db.query(
            "insert into rally.takes_responses(session_id,participant_id,body) values($1,$2,'A take') returning id",
            [full.id, person],
          )
        ).rows;
        answers.push(id);
      }
      for (let i = 0; i < 6; i++) {
        await db.query(
          `insert into rally.takes_matches(session_id,voter_id,ordinal,left_id,right_id,vote)
        values($1,$2,$3,$4,$5,$6)`,
          [
            full.id,
            full.people[2 + (i % 2)],
            i,
            answers[0],
            answers[1],
            answers[i < 2 ? 0 : 1],
          ],
        );
      }
      for (let i = 0; i < 2; i++)
        await db.query(
          `insert into rally.takes_matches(session_id,voter_id,ordinal,left_id,right_id,vote)
        values($1,$2,0,$3,$4,$5)`,
          [full.id, full.people[i], answers[2], answers[3], answers[2 + i]],
        );
      const fullRows = await finish(full.id);
      assert.deepEqual(
        fullRows.slice(0, 2).map((row) => row.name),
        ["Objective", "Creative"],
      );
      assert.equal(fullRows[0].numerator, fullRows[1].numerator);
      assert.equal(fullRows[0].creative, 0.4);
      assert.equal(fullRows[1].creative, 0.6);

      for (const [mode, code, correct, total] of [
        ["standard", "SCFULL", 3, 21],
        ["showcase", "SCSHWX", 3, 8],
      ]) {
        const current = await fixture(
          code,
          true,
          [
            { name: "Top shooter", baskets: 4, prefix: [0] },
            { name: "Balanced", baskets: 2, prefix: [correct] },
            { name: "Third player", baskets: 0, prefix: [0] },
            { name: "Fourth player", baskets: 0, prefix: [0] },
            { name: "Skipped creativity", baskets: 5, prefix: [0] },
            { name: "Skipped memory", baskets: 6 },
          ],
          mode,
          true,
        );

        const responseIds = [];
        for (const participant of current.people.slice(0, 4)) {
          const [{ id }] = (
            await db.query(
              "insert into rally.takes_responses(session_id,participant_id,body) values($1,$2,'An original take') returning id",
              [current.id, participant],
            )
          ).rows;
          responseIds.push(id);
        }
        // Two exposures per take: the shooter loses both, the balanced player wins both.
        for (const [voter, left, right, vote] of [
          [2, 0, 1, 1],
          [3, 0, 1, 1],
          [0, 2, 3, 2],
          [1, 2, 3, 3],
        ]) {
          await db.query(
            `insert into rally.takes_matches(session_id,voter_id,ordinal,left_id,right_id,vote)
              values($1,$2,0,$3,$4,$5)`,
            [
              current.id,
              current.people[voter],
              responseIds[left],
              responseIds[right],
              responseIds[vote],
            ],
          );
        }
        const scored = await finish(current.id);
        assert.equal(scored.length, 4);
        assert.equal(scored[0].name, "Top shooter");
        assert.equal(scored[0].creative, 1 / 3);
        assert.equal(scored[0].numerator, 600_000_000);
        assert.equal(scored[0].denominator, 1_000_000_000);
        assert.equal(scored[1].name, "Balanced");
        assert.equal(scored[1].creative, 2 / 3);
        assert.equal(
          scored[1].numerator,
          Math.round(
            (0.45 / 2 + (0.1 * correct) / total + (0.45 * 2) / 3) * 1e9,
          ),
        );
        assert.equal(scored.filter((row) => row.reward).length, 1);
        assert.deepEqual(await finish(current.id), scored);
      }

      const fallback = await fixture("ABCDEK", true, [
        { name: "Only player", baskets: 1, prefix: [0, 0] },
      ]);
      const rows = await finish(fallback.id);
      assert.equal(rows[0].creative, null);
      assert.equal(rows[0].numerator, 40);
      assert.equal(rows[0].denominator, 350);
      assert.ok(rows[0].reward);
      const showcase = await fixture(
        "SHWCSH",
        true,
        [
          { name: "Showcase champion", baskets: 1, prefix: [8] },
          { name: "Second player", baskets: 0, prefix: [4] },
          { name: "Third player", baskets: 0, prefix: [2] },
        ],
        "showcase",
      );
      await db.query(
        `insert into rally.takes_responses(session_id, participant_id, body)
          select session_id, id, 'An original take' from rally.session_participants where session_id=$1`,
        [showcase.id],
      );
      await db.query("select rally.assign_takes($1, now())", [showcase.id]);
      const [match] = (
        await db.query(
          "select id from rally.takes_matches where session_id=$1 limit 1",
          [showcase.id],
        )
      ).rows;
      assert.ok(match);
      await db.query(
        "update rally.takes_matches set vote=left_id where id=$1",
        [match.id],
      );
      const showcaseRows = await finish(showcase.id);
      assert.equal(showcaseRows.length, 3);
      assert.ok(showcaseRows.every((row) => row.creative === null));
      assert.equal(showcaseRows[0].name, "Showcase champion");
      assert.ok(showcaseRows[0].reward);
      assert.equal(showcaseRows[0].numerator / showcaseRows[0].denominator, 1);
      assert.equal(
        showcaseRows[1].numerator / showcaseRows[1].denominator,
        5 / 55,
      );
      const single = await fixture("ABCEFG", false, [
        { name: "Solo", baskets: 1 },
      ]);
      const play = Array.from({ length: 9 }, (_, index) =>
        index % 2 ? "left-corner" : "right-corner",
      );
      const save = async (values, opens, closes, ordinal = 0) =>
        (
          await db.query(
            "select rally.save_clutch_play($1,$2,$3,$4::jsonb,$5,$6,$7) as outcome",
            [
              single.id,
              "1".padStart(64, "0"),
              ordinal,
              JSON.stringify(values),
              4,
              opens.toISOString(),
              closes.toISOString(),
            ],
          )
        ).rows[0].outcome;
      const before = new Date(Date.now() - 60_000);
      const after = new Date(Date.now() + 60_000);
      assert.deepEqual(
        await Promise.all([
          save(play, before, after),
          save(play, before, after),
        ]),
        ["ok", "ok"],
      );
      assert.equal(
        await save(["free-throw", ...play.slice(1)], before, after),
        "duplicate",
      );
      assert.equal(await save(play, new Date(0), before, 1), "closed");
      const soloResults = await finish(single.id);
      assert.equal(soloResults.length, 1);
      assert.ok(soloResults[0].reward);
      assert.equal(await save(play, new Date(0), before), "ok");
      assert.deepEqual(await finish(single.id), soloResults);
      const empty = await fixture("ABCDEQ", true, [{ name: "Skipped" }]);
      assert.deepEqual(await finish(empty.id), []);
    } finally {
      await db.close();
    }
  },
);
