import { useState, useEffect, useCallback } from "react";
import {
  ComposedChart, Area, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";

/* ══════════════════════════════════════
   UTILITIES
══════════════════════════════════════ */

/** Box-Muller → standard normal */
function randn() {
  let u, v;
  do { u = Math.random(); } while (u === 0);
  do { v = Math.random(); } while (v === 0);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function formatYen(v) {
  if (v == null || isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e8) return `${(v / 1e8).toFixed(2)}億円`;
  if (a >= 1e4) return `${Math.round(v / 1e4).toLocaleString()}万円`;
  return `${Math.round(v).toLocaleString()}円`;
}

function axisYen(v) {
  if (v >= 1e8) return `${(v / 1e8).toFixed(0)}億`;
  if (v >= 1e4) return `${Math.round(v / 1e4)}万`;
  return `${v}`;
}

function pctOf(sorted, p) {
  const pos = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/* ══════════════════════════════════════
   SIMULATION ENGINE
══════════════════════════════════════ */

function runMonteCarlo(params, N = 1000) {
  const {
    initialAssets, startAge, maxAge,
    monthlyWithdrawal, annualReturn, annualVolatility, inflationRate,
  } = params;

  const mu     = annualReturn / 12;
  const sigma  = annualVolatility / Math.sqrt(12);
  const infl   = Math.pow(1 + inflationRate, 1 / 12) - 1;
  const years  = maxAge - startAge + 1;

  const byYear  = Array.from({ length: years }, () => []);
  let nDepleted = 0;

  for (let s = 0; s < N; s++) {
    let assets = initialAssets;
    let w      = monthlyWithdrawal;
    let gone   = false;

    for (let y = 0; y < years; y++) {
      for (let m = 0; m < 12; m++) {
        if (!gone) {
          assets = assets * (1 + mu + sigma * randn()) - w;
          if (assets <= 0) { assets = 0; gone = true; }
        }
        w *= (1 + infl);
      }
      byYear[y].push(assets);
    }
    if (gone) nDepleted++;
  }

  const chartData = byYear.map((ya, i) => {
    const s = [...ya].sort((a, b) => a - b);
    const [p5, p10, p25, p50, p75, p90, p95] = [5,10,25,50,75,90,95].map(p => pctOf(s, p));
    return {
      age: startAge + i,
      p5, p10, p25, p50, p75, p90, p95,
      /* stacked band rendering */
      lo90: p10, hi90: p90 - p10,
      lo50: p25, hi50: p75 - p25,
    };
  });

  return { chartData, successRate: (N - nDepleted) / N * 100, nDepleted, N };
}

/* ══════════════════════════════════════
   DESIGN TOKENS
══════════════════════════════════════ */
const T = {
  bgPage  : "#060c1e",
  bgCard  : "#0c1530",
  bgDeep  : "#050a18",
  border  : "#1a2b55",
  borderHi: "#2a4070",
  txtPri  : "#dde6f8",
  txtSec  : "#6b85b8",
  txtMut  : "#2f4470",
  gold    : "#f0b429",
  teal    : "#22d3ee",
  indigo  : "#818cf8",
  sky     : "#38bdf8",
  green   : "#34d399",
  amber   : "#fb923c",
  red     : "#f87171",
};

const successColor = (sc) =>
  sc >= 90 ? T.green : sc >= 70 ? T.amber : T.red;

const successLabel = (sc) =>
  sc >= 95 ? "非常に安全" : sc >= 85 ? "ほぼ安全" : sc >= 70 ? "やや危険" : "要見直し";

/* ══════════════════════════════════════
   TOOLTIP
══════════════════════════════════════ */
function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  const rows = [
    { lbl: "上位10%", val: d.p90, col: T.sky   },
    { lbl: "上位25%", val: d.p75, col: "#7dd3fc" },
    { lbl: "中央値",  val: d.p50, col: T.teal, bold: true },
    { lbl: "下位25%", val: d.p25, col: "#a5b4fc" },
    { lbl: "下位10%", val: d.p10, col: T.indigo },
  ];
  return (
    <div style={{
      background: T.bgDeep, border: `1px solid ${T.borderHi}`,
      borderRadius: 10, padding: "10px 14px",
      boxShadow: "0 8px 32px #00000066", fontSize: 12,
    }}>
      <div style={{ color: T.txtSec, fontWeight: 700, marginBottom: 8, letterSpacing: "0.05em" }}>
        {label} 歳
      </div>
      {rows.map(r => (
        <div key={r.lbl} style={{ display: "flex", justifyContent: "space-between",
          gap: 16, color: r.col, fontWeight: r.bold ? 700 : 400, lineHeight: 1.9 }}>
          <span>{r.lbl}</span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>{formatYen(r.val)}</span>
        </div>
      ))}
    </div>
  );
}

/* ══════════════════════════════════════
   SLIDER
══════════════════════════════════════ */
function Slider({ label, value, min, max, step, fmt, onChange }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 5 }}>
        <span style={{ fontSize: 11, color: T.txtSec, letterSpacing: "0.02em" }}>{label}</span>
        <span style={{
          fontSize: 13.5, fontWeight: 700, color: T.teal,
          fontVariantNumeric: "tabular-nums", fontFamily: "monospace",
        }}>
          {fmt(value)}
        </span>
      </div>
      <div style={{ position: "relative" }}>
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(Number(e.target.value))}
          style={{
            width: "100%", height: 3, appearance: "none", WebkitAppearance: "none",
            background: `linear-gradient(to right, #38bdf8 ${pct}%, #1a2b55 ${pct}%)`,
            borderRadius: 9999, cursor: "pointer", accentColor: T.sky, outline: "none",
          }}
        />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, color: T.txtMut, marginTop: 3 }}>
        <span>{fmt(min)}</span><span>{fmt(max)}</span>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════
   KPI CARD
══════════════════════════════════════ */
function KpiCard({ label, value, color, sub }) {
  return (
    <div style={{
      flex: "1 1 110px", background: T.bgCard, borderRadius: 10,
      border: `1px solid ${T.border}`, padding: "13px 12px", textAlign: "center",
    }}>
      <div style={{ fontSize: 10, color: T.txtSec, marginBottom: 5, letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color, fontVariantNumeric: "tabular-nums", lineHeight: 1.3 }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: 9.5, color: T.txtMut, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

/* ══════════════════════════════════════
   DEFAULT PARAMS
══════════════════════════════════════ */
const INIT = {
  initialAssets    : 30_000_000,
  startAge         : 55,
  maxAge           : 90,
  monthlyWithdrawal: 150_000,
  annualReturn     : 0.05,
  annualVolatility : 0.15,
  inflationRate    : 0.02,
};

/* ══════════════════════════════════════
   APP
══════════════════════════════════════ */
export default function App() {
  const [p, setP]     = useState(INIT);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = k => v => setP(prev => ({ ...prev, [k]: v }));

  const run = useCallback(() => {
    setBusy(true);
    setTimeout(() => { setRes(runMonteCarlo(p, 1000)); setBusy(false); }, 20);
  }, [p]);

  useEffect(() => { run(); }, []); // auto-run on mount

  const last = res?.chartData ? res.chartData[res.chartData.length - 1] : null;
  const sc   = res?.successRate ?? 0;
  const scC  = successColor(sc);
  const swr  = (p.monthlyWithdrawal * 12 / p.initialAssets * 100).toFixed(2);

  /* Milestone rows (every 5 years + start + end) */
  const milestones = res?.chartData
    ? res.chartData.filter(d =>
        d.age === p.startAge || d.age % 5 === 0 || d.age === p.maxAge
      )
    : [];

  const sectionHead = (icon, text) => (
    <div style={{ fontSize: 10, fontWeight: 700, color: T.txtMut,
      letterSpacing: "0.1em", textTransform: "uppercase",
      marginBottom: 14, display: "flex", alignItems: "center", gap: 6 }}>
      <span>{icon}</span><span>{text}</span>
    </div>
  );

  return (
    <div style={{
      background: T.bgPage, minHeight: "100vh",
      fontFamily: "'Inter', 'Hiragino Sans', 'Yu Gothic', system-ui, sans-serif",
      color: T.txtPri, padding: "24px 16px 48px",
    }}>
      <style>{`
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none; appearance: none;
          width: 14px; height: 14px; border-radius: 50%;
          background: #38bdf8; cursor: pointer;
          box-shadow: 0 0 0 3px #38bdf820;
        }
        input[type=range]::-moz-range-thumb {
          width: 14px; height: 14px; border-radius: 50%;
          background: #38bdf8; border: none; cursor: pointer;
        }
      `}</style>

      <div style={{ maxWidth: 1140, margin: "0 auto" }}>

        {/* ── Header ── */}
        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 10, color: T.txtMut, letterSpacing: "0.14em",
            textTransform: "uppercase", marginBottom: 6 }}>
            Monte Carlo Simulation
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800,
            letterSpacing: "-0.02em", color: T.txtPri }}>
            資産取り崩し シミュレーター
          </h1>
          <p style={{ margin: "5px 0 0", fontSize: 12, color: T.txtSec }}>
            1,000回の試行で資産寿命を確率的に分析 ／ 取り崩し額は物価上昇率に連動
          </p>
        </div>

        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>

          {/* ── LEFT: inputs ── */}
          <div style={{
            flex: "0 0 272px",
            background: T.bgCard,
            borderRadius: 14,
            border: `1px solid ${T.border}`,
            padding: "20px 18px",
          }}>
            {sectionHead("📊", "基本設定")}

            <Slider label="元金（初期資産）" value={p.initialAssets}
              min={5_000_000} max={200_000_000} step={1_000_000}
              fmt={formatYen} onChange={set("initialAssets")} />

            <Slider label="毎月の取り崩し額" value={p.monthlyWithdrawal}
              min={50_000} max={500_000} step={5_000}
              fmt={v => `月 ${(v / 10_000).toFixed(1)}万円`}
              onChange={set("monthlyWithdrawal")} />

            <Slider label="取り崩し開始年齢" value={p.startAge}
              min={45} max={75} step={1}
              fmt={v => `${v}歳`} onChange={set("startAge")} />

            <Slider label="想定寿命" value={p.maxAge}
              min={75} max={105} step={1}
              fmt={v => `${v}歳（${v - p.startAge}年間）`} onChange={set("maxAge")} />

            <div style={{ height: 1, background: T.border, margin: "6px 0 18px" }} />
            {sectionHead("📈", "運用設定")}

            <Slider label="期待利回り（年率）" value={p.annualReturn}
              min={0} max={0.15} step={0.005}
              fmt={v => `${(v * 100).toFixed(1)}%`} onChange={set("annualReturn")} />

            <Slider label="リスク ＝ 標準偏差（年率）" value={p.annualVolatility}
              min={0.01} max={0.50} step={0.01}
              fmt={v => `${(v * 100).toFixed(0)}%`} onChange={set("annualVolatility")} />

            <Slider label="物価上昇率（年率）" value={p.inflationRate}
              min={0} max={0.08} step={0.005}
              fmt={v => `${(v * 100).toFixed(1)}%`} onChange={set("inflationRate")} />

            <button onClick={run} disabled={busy} style={{
              width: "100%", marginTop: 6, padding: "11px 0",
              background: busy
                ? T.border
                : "linear-gradient(135deg, #1d4ed8 0%, #4f46e5 60%, #7c3aed 100%)",
              border: "none", borderRadius: 9, color: busy ? T.txtSec : "#fff",
              fontSize: 13.5, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer",
              letterSpacing: "0.02em", transition: "all 0.2s",
            }}>
              {busy ? "⏳ 計算中…" : "🎲 シミュレーション実行"}
            </button>

            {/* SWR badge */}
            <div style={{
              marginTop: 14, padding: "10px 13px",
              background: T.bgDeep, borderRadius: 8,
              border: `1px solid ${T.border}`,
              fontSize: 11, color: T.txtSec, lineHeight: 1.7,
            }}>
              <span style={{ color: T.txtMut, fontWeight: 700, fontSize: 9.5,
                letterSpacing: "0.08em", textTransform: "uppercase" }}>
                年間取り崩し率（SWR）
              </span><br />
              <span style={{ color: T.gold, fontSize: 14, fontWeight: 800 }}>{swr}%</span>
              <span style={{ color: T.txtMut }}> / 年</span>
              <span style={{ color: T.txtSec }}>（{formatYen(p.monthlyWithdrawal * 12)}/年）</span>
            </div>
          </div>

          {/* ── RIGHT: results ── */}
          <div style={{ flex: "1 1 520px", display: "flex", flexDirection: "column", gap: 14 }}>

            {res ? (
              <>
                {/* KPI row */}
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "stretch" }}>

                  {/* Big success rate */}
                  <div style={{
                    flex: "0 0 auto", background: T.bgCard,
                    border: `1px solid ${scC}44`,
                    borderRadius: 12, padding: "16px 22px", textAlign: "center", minWidth: 140,
                  }}>
                    <div style={{ fontSize: 10, color: T.txtSec, marginBottom: 8, letterSpacing: "0.06em" }}>
                      資産維持 成功率
                    </div>
                    <div style={{
                      fontSize: 44, fontWeight: 900, color: scC,
                      lineHeight: 1, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums",
                    }}>
                      {sc.toFixed(1)}<span style={{ fontSize: 20 }}>%</span>
                    </div>
                    <div style={{ fontSize: 9.5, color: T.txtMut, marginTop: 5 }}>
                      {res.N}回中 {res.N - res.nDepleted}回 成功
                    </div>
                    <div style={{
                      marginTop: 8, display: "inline-block",
                      fontSize: 10, color: scC, fontWeight: 700,
                      background: `${scC}18`, borderRadius: 5, padding: "2px 8px",
                    }}>
                      {successLabel(sc)}
                    </div>
                  </div>

                  {/* Three KPIs */}
                  <div style={{ flex: 1, display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <KpiCard label={`中央値（${p.maxAge}歳時点）`}
                      value={formatYen(last?.p50)} color={T.teal}
                      sub="50%の確率でこれ以上残る" />
                    <KpiCard label={`上位10%（${p.maxAge}歳）`}
                      value={formatYen(last?.p90)} color={T.sky}
                      sub="楽観シナリオ" />
                    <KpiCard label={`下位10%（${p.maxAge}歳）`}
                      value={formatYen(last?.p10)} color={T.indigo}
                      sub="悲観シナリオ" />
                  </div>
                </div>

                {/* Chart */}
                <div style={{
                  background: T.bgCard, borderRadius: 14,
                  border: `1px solid ${T.border}`, padding: "18px 8px 14px",
                }}>
                  <div style={{ fontSize: 11, color: T.txtSec, marginLeft: 14,
                    marginBottom: 10, fontWeight: 700, letterSpacing: "0.04em" }}>
                    資産残高の確率分布（年齢別）
                  </div>
                  <ResponsiveContainer width="100%" height={300}>
                    <ComposedChart data={res.chartData}
                      margin={{ top: 4, right: 22, bottom: 20, left: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={T.border} opacity={0.7} />
                      <XAxis dataKey="age"
                        tick={{ fill: T.txtMut, fontSize: 10.5 }} tickLine={false}
                        label={{ value: "年齢（歳）", position: "insideBottom",
                          offset: -8, fill: T.txtMut, fontSize: 10.5 }} />
                      <YAxis tickFormatter={axisYen}
                        tick={{ fill: T.txtMut, fontSize: 10.5 }} tickLine={false}
                        width={54} />
                      <Tooltip content={<ChartTip />} />

                      {/* 10–90% band (stacked) */}
                      <Area type="monotone" dataKey="lo90" stackId="a"
                        fill="transparent" stroke="none" legendType="none" />
                      <Area type="monotone" dataKey="hi90" stackId="a"
                        fill="#3b82f6" fillOpacity={0.09} stroke="none" name="10〜90%帯" />

                      {/* 25–75% band (stacked) */}
                      <Area type="monotone" dataKey="lo50" stackId="b"
                        fill="transparent" stroke="none" legendType="none" />
                      <Area type="monotone" dataKey="hi50" stackId="b"
                        fill="#4f46e5" fillOpacity={0.20} stroke="none" name="25〜75%帯" />

                      {/* Lines */}
                      <Line type="monotone" dataKey="p90"
                        stroke={T.sky} strokeWidth={1.2} dot={false}
                        strokeDasharray="6 3" name="上位10%" />
                      <Line type="monotone" dataKey="p50"
                        stroke={T.teal} strokeWidth={2.8} dot={false} name="中央値" />
                      <Line type="monotone" dataKey="p10"
                        stroke={T.indigo} strokeWidth={1.2} dot={false}
                        strokeDasharray="6 3" name="下位10%" />

                      <Legend wrapperStyle={{ fontSize: 11, color: T.txtSec, paddingTop: 6 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                {/* Milestone table */}
                <div style={{
                  background: T.bgCard, borderRadius: 14,
                  border: `1px solid ${T.border}`, padding: "16px 16px 4px",
                }}>
                  <div style={{ fontSize: 11, color: T.txtSec, fontWeight: 700,
                    letterSpacing: "0.04em", marginBottom: 12 }}>
                    年齢別 資産残高（パーセンタイル）
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ borderBottom: `1px solid ${T.borderHi}` }}>
                          {[
                            { h: "年齢", c: T.txtSec },
                            { h: "下位10%", c: T.indigo },
                            { h: "下位25%", c: "#a5b4fc" },
                            { h: "中央値", c: T.teal },
                            { h: "上位25%", c: "#7dd3fc" },
                            { h: "上位10%", c: T.sky },
                          ].map(({ h, c }) => (
                            <th key={h} style={{
                              padding: "6px 10px", color: c, fontWeight: 600,
                              textAlign: h === "年齢" ? "center" : "right",
                              fontSize: 10.5, letterSpacing: "0.03em",
                            }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {milestones.map((d, i) => (
                          <tr key={d.age} style={{
                            borderBottom: `1px solid ${T.border}`,
                            background: i % 2 === 0 ? "transparent" : "#ffffff04",
                          }}>
                            <td style={{ padding: "7px 10px", textAlign: "center",
                              color: T.txtSec, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
                              {d.age}歳
                            </td>
                            {[d.p10, d.p25, d.p50, d.p75, d.p90].map((v, j) => {
                              const cols = [T.indigo, "#a5b4fc", T.teal, "#7dd3fc", T.sky];
                              const bold = j === 2;
                              return (
                                <td key={j} style={{
                                  padding: "7px 10px", textAlign: "right",
                                  color: v === 0 ? T.txtMut : cols[j],
                                  fontWeight: bold ? 700 : 400,
                                  fontVariantNumeric: "tabular-nums",
                                }}>
                                  {v === 0 ? "枯渇" : formatYen(v)}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ height: 12 }} />
                </div>

                {/* Disclaimer */}
                <div style={{
                  fontSize: 10.5, color: T.txtMut, lineHeight: 1.8,
                  borderLeft: `2px solid ${T.border}`, paddingLeft: 10,
                }}>
                  ※ 月次リターンを正規分布で生成するシミュレーションです。実際の相場はファットテール分布であり、
                  下位シナリオはさらに悪化する可能性があります。税・信託報酬・為替は未考慮です。
                  投資判断は自己責任で行ってください。
                </div>
              </>
            ) : (
              <div style={{
                background: T.bgCard, border: `1px solid ${T.border}`,
                borderRadius: 14, padding: 48, textAlign: "center", color: T.txtMut,
              }}>
                <div style={{ fontSize: 48, marginBottom: 14 }}>🎲</div>
                <p style={{ margin: 0, fontSize: 13 }}>
                  左のパラメータを設定して<br />「シミュレーション実行」を押してください
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
