// Results view (recruitment read): a dashboard for one round plus the list of
// rated CVs. Screeners without recruitment access never see this - the
// database only returns all reviews to recruitment viewers (migration 0015).
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminBanner from "@components/admin/AdminBanner";
import { applications as applicationsConfig } from "@config/applications";
import { HARD_SKILL_RUBRIC } from "@config/screening";
import { useAsyncData } from "@hooks/useAsyncData";
import {
  adminFetchApplicationRounds,
  adminFetchScreeningResults,
  isScreeningSetupMissing,
} from "@data";
import { RoundSelect, SetupMissing, Stat, ToggleChip } from "./screeningUi";

const SKIPPED_STATUSES = ["rejected", "withdrawn"];
const MAX_SCORE = HARD_SKILL_RUBRIC.length * 3;
const ALL = "";

const SORTS = [
  { id: "score", label: "Highest score" },
  { id: "newest", label: "Newest review" },
  { id: "name", label: "Name" },
];

const totalScore = (scores) =>
  HARD_SKILL_RUBRIC.reduce((sum, c) => sum + (Number(scores?.[c.key]) || 0), 0);

const average = (values) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

const formatAvg = (value, digits = 1) => (value == null ? "–" : value.toFixed(digits));

/** Count how often each string appears across rows; most frequent first. */
function countValues(lists, limit = 8) {
  const counts = new Map();
  for (const list of lists) {
    for (const value of list ?? []) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([label, value]) => ({ label, value }));
}

async function loadResults(round) {
  if (!round) return null;
  try {
    return { rows: await adminFetchScreeningResults(round), setupMissing: false };
  } catch (err) {
    if (isScreeningSetupMissing(err)) return { rows: [], setupMissing: true };
    throw err;
  }
}

/** Labelled horizontal bars. The numbers are text; the bars are decoration. */
function BarList({ title, items, max, format = (v) => v, empty = "Nothing yet." }) {
  return (
    <section className="card-inset flex flex-col gap-3 p-5">
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-white/50">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {items.map((item) => {
            const pct = max > 0 && item.value != null ? Math.round((item.value / max) * 100) : 0;
            return (
              <li key={item.label} className="flex flex-col gap-1">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="truncate text-white/80">{item.label}</span>
                  <span className="whitespace-nowrap tabular-nums text-white/60">
                    {format(item.value)}
                    {item.note && <span className="text-white/40"> · {item.note}</span>}
                  </span>
                </div>
                <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function ResultsView() {
  const { data: rounds } = useAsyncData(adminFetchApplicationRounds, [], {
    errorMessage: "Couldn't load the application rounds.",
    initialData: [],
  });
  const [pickedRound, setPickedRound] = useState("");
  const roundOptions = rounds?.length ? rounds : [applicationsConfig.semester];
  const round = roundOptions.includes(pickedRound) ? pickedRound : roundOptions[0];

  const { data, loading, error } = useAsyncData(() => loadResults(round), [round], {
    errorMessage: "Couldn't load the screening results.",
  });

  const [area, setArea] = useState(ALL);
  const [gemsOnly, setGemsOnly] = useState(false);
  const [sort, setSort] = useState(SORTS[0].id);

  const stats = useMemo(() => {
    const rows = (data?.rows ?? []).filter(
      (r) => !SKIPPED_STATUSES.includes(r.application.status),
    );
    const rated = rows
      .filter((r) => r.assignment?.review?.submitted_at)
      .map((r) => ({ ...r, review: r.assignment.review, total: totalScore(r.assignment.review.scores) }));

    const areas = new Map();
    for (const r of rows) {
      const key = r.application.main_skill_area || "No skill area";
      const entry = areas.get(key) ?? { count: 0, totals: [] };
      entry.count += 1;
      if (r.assignment?.review?.submitted_at) {
        entry.totals.push(totalScore(r.assignment.review.scores));
      }
      areas.set(key, entry);
    }

    return {
      inPlay: rows.length,
      rated,
      open: rows.filter((r) => r.assignment && !r.assignment.review?.submitted_at).length,
      notAssigned: rows.filter((r) => !r.assignment).length,
      avgTotal: average(rated.map((r) => r.total)),
      gems: rated.filter((r) => r.review.hidden_gem).length,
      byArea: [...areas.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .map(([label, e]) => ({
          label,
          value: e.count,
          note: `${e.totals.length} rated · avg ${formatAvg(average(e.totals))}`,
        })),
      byCriterion: HARD_SKILL_RUBRIC.map((c) => ({
        label: c.label,
        value: average(
          rated.map((r) => Number(r.review.scores?.[c.key])).filter((n) => n >= 1),
        ),
      })),
      projectFits: countValues(rated.map((r) => r.review.project_fits)),
      skillTags: countValues(rated.map((r) => r.review.skill_tags)),
    };
  }, [data]);

  const areaOptions = useMemo(
    () => [...new Set(stats.rated.map((r) => r.application.main_skill_area).filter(Boolean))].sort(),
    [stats],
  );

  const visible = useMemo(() => {
    const list = stats.rated.filter(
      (r) =>
        (area === ALL || r.application.main_skill_area === area) &&
        (!gemsOnly || r.review.hidden_gem),
    );
    const name = (r) => `${r.application.first_name} ${r.application.last_name}`;
    const sorters = {
      score: (a, b) => b.total - a.total || name(a).localeCompare(name(b)),
      newest: (a, b) => String(b.review.submitted_at).localeCompare(String(a.review.submitted_at)),
      name: (a, b) => name(a).localeCompare(name(b)),
    };
    return [...list].sort(sorters[sort]);
  }, [stats, area, gemsOnly, sort]);

  if (data?.setupMissing) return <SetupMissing />;

  return (
    <div className="flex flex-col gap-6">
      <AdminBanner message={error} />

      <RoundSelect id="results-round" rounds={roundOptions} value={round} onChange={setPickedRound} />

      {loading || !data ? (
        <p className="text-sm text-white/60">Loading…</p>
      ) : (
        <>
          {/* Dashboard */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Stat label="Applications" value={stats.inPlay} />
            <Stat label="Rated" value={stats.rated.length} />
            <Stat label="Waiting for review" value={stats.open} />
            <Stat label="Not assigned" value={stats.notAssigned} />
            <Stat label="Average score" value={formatAvg(stats.avgTotal)} hint={`of ${MAX_SCORE}`} />
            <Stat label="Hidden gems" value={stats.gems} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <BarList
              title="Applications by skill area"
              items={stats.byArea}
              max={Math.max(0, ...stats.byArea.map((i) => i.value))}
              empty="No applications in this round yet."
            />
            <BarList
              title="Average per criterion"
              items={stats.byCriterion}
              max={3}
              format={(v) => (v == null ? "–" : `${formatAvg(v)} / 3`)}
              empty="No rated CVs yet."
            />
            <BarList
              title="Project fits (from reviewers)"
              items={stats.projectFits}
              max={Math.max(0, ...stats.projectFits.map((i) => i.value))}
              empty="No project fits yet."
            />
            <BarList
              title="Skill tags (from reviewers)"
              items={stats.skillTags}
              max={Math.max(0, ...stats.skillTags.map((i) => i.value))}
              empty="No skill tags yet."
            />
          </div>

          {/* Rated CVs */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">
                Rated CVs <span className="text-white/50">({visible.length})</span>
              </h2>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="results-area" className="text-xs text-white/60">
                    Skill area
                  </label>
                  <select
                    id="results-area"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="field-input"
                  >
                    <option value={ALL} className="bg-primary">All</option>
                    {areaOptions.map((a) => (
                      <option key={a} value={a} className="bg-primary">{a}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="results-sort" className="text-xs text-white/60">
                    Sort
                  </label>
                  <select
                    id="results-sort"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                    className="field-input"
                  >
                    {SORTS.map((s) => (
                      <option key={s.id} value={s.id} className="bg-primary">{s.label}</option>
                    ))}
                  </select>
                </div>
                <ToggleChip active={gemsOnly} onClick={() => setGemsOnly((v) => !v)}>
                  Hidden gems only
                </ToggleChip>
              </div>
            </div>

            {visible.length === 0 ? (
              <div className="card-inset p-6 text-sm text-white/60">
                {stats.rated.length === 0
                  ? "No CVs rated in this round yet."
                  : "No rated CVs match these filters."}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/10">
                <table className="w-full min-w-[52rem] text-left text-sm">
                  <thead className="bg-white/5 text-xs text-white/60">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 font-medium">Applicant</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Skill area</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Score</th>
                      {HARD_SKILL_RUBRIC.map((c) => (
                        <th key={c.key} scope="col" className="px-3 py-2.5 font-medium">
                          {c.label}
                        </th>
                      ))}
                      <th scope="col" className="px-4 py-2.5 font-medium">Project fits</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Reviewer</th>
                      <th scope="col" className="px-4 py-2.5 font-medium">Comment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {visible.map((r) => (
                      <tr key={r.application.id} className="align-top hover:bg-white/5">
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/admin/recruitment?tab=applications&id=${r.application.id}`}
                            className="rounded-sm font-medium text-white underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {r.application.first_name} {r.application.last_name}
                          </Link>
                          {r.review.hidden_gem && (
                            <span className="ml-2 text-xs text-amber-300">💎 hidden gem</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-white/70">
                          {r.application.main_skill_area || "–"}
                        </td>
                        <td className="px-4 py-2.5 font-semibold tabular-nums text-white">
                          {r.total} / {MAX_SCORE}
                        </td>
                        {HARD_SKILL_RUBRIC.map((c) => (
                          <td key={c.key} className="px-3 py-2.5 tabular-nums text-white/70">
                            {r.review.scores?.[c.key] ?? "–"}
                          </td>
                        ))}
                        <td className="px-4 py-2.5 text-white/70">
                          {r.review.project_fits?.join(", ") || "–"}
                        </td>
                        <td className="px-4 py-2.5 text-white/70">
                          {r.assignment.reviewerName || "–"}
                        </td>
                        <td className="max-w-xs px-4 py-2.5 text-white/70">
                          {r.review.comment ? (
                            <details>
                              <summary className="cursor-pointer rounded-sm text-white/80 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                                Show
                              </summary>
                              <p className="mt-1 whitespace-pre-wrap">{r.review.comment}</p>
                            </details>
                          ) : (
                            "–"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
