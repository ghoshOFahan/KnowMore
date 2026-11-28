"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Download, Play, Share2, X } from "lucide-react";
import { Radar, RadarChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, ResponsiveContainer } from "recharts";
import Navbar from "../components/Navbar";
import FingerprintEmblem from "../components/FingerprintEmblem";
import CountUp from "../components/CountUp";
import ProtectedRoute from "../auth/ProtectedRoute";
import { authClient } from "../auth/authClient";
import { createIdentityCard, identityCardPng } from "../lib/shareIdentityCard";
import { getSocket } from "../hooks/useSocket";
import type { GameState } from "../types/game";

type RadarPoint = { subject: string; score: number; fullMark: number };
type Stats = { totalGames: number; wins: number; winRate: number };
type Insights = { analyzedGames: number; totalWords: number; measuredWords: number; confidence: string; interests: { subject: string; score: number }[]; nextToExplore: string | null; recentWords: string[] };
type Game = { id: number; roomId: string; won: boolean; wordChain: string[]; playedAt: string; wordsContributed: number };
type Word = { word: string; topic: string | null };
type Tab = "fingerprint" | "words" | "games";

export default function ProfilePage() {
  const { data: session } = authClient.useSession();
  const router = useRouter();
  const [radar, setRadar] = useState<RadarPoint[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [tab, setTab] = useState<Tab>("fingerprint");
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState("All");
  const [words, setWords] = useState<Word[] | null>(null);
  const [games, setGames] = useState<Game[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareName, setShareName] = useState(true);
  const [shareMap, setShareMap] = useState(true);
  const [shareStats, setShareStats] = useState(true);
  const [sharedWords, setSharedWords] = useState<string[]>([]);
  const [shareStatus, setShareStatus] = useState("");
  const [startingGame, setStartingGame] = useState(false);
  const startCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => startCleanup.current?.(), []);

  useEffect(() => {
    if (!session?.user?.id) return;
    const requests = [
      fetch("/api/profile/radar").then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((data) => setRadar(data.radarData ?? [])),
      fetch("/api/profile/stats").then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(setStats),
      fetch("/api/profile/insights").then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(setInsights),
    ];
    void Promise.allSettled(requests).then((results) => { if (results.some((result) => result.status === "rejected")) setLoadError("Some profile details could not be loaded. Refresh to try again."); });
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || tab === "fingerprint" || (tab === "words" ? words !== null : games !== null)) return;
    let cancelled = false;
    setLoadError("");
    fetch(`/api/profile/${tab}`).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((data) => {
      if (cancelled) return;
      if (tab === "words") setWords(data.words ?? []); else setGames(data.games ?? []);
    }).catch(() => { if (!cancelled) setLoadError(`Could not load your ${tab}. Try the tab again.`); });
    return () => { cancelled = true; };
  }, [tab, session?.user?.id, words, games, retry]);

  const topics = useMemo(() => radar.map(({ subject }) => ({ subject, score: insights?.interests.find((item) => item.subject === subject)?.score ?? 0 })).sort((a, b) => b.score - a.score), [radar, insights]);
  const shownWords = (words ?? []).filter((item) => filter === "All" || (item.topic ?? "Unclassified") === filter);
  const cardSvg = useMemo(() => createIdentityCard({ name: shareName ? session?.user?.name ?? "KnowMore player" : "KnowMore player", anchors: shareMap ? radar : [], leadingInterests: shareMap ? topics.map((topic) => topic.subject) : [], recentWords: sharedWords, matches: stats?.totalGames ?? 0, winRate: stats?.winRate ?? 0, words: insights?.totalWords ?? 0, showStats: shareStats }), [session?.user?.name, radar, topics, insights, stats, shareName, shareMap, shareStats, sharedWords]);

  async function shareCard(download = false) {
    try {
      const png = await identityCardPng(cardSvg);
      const file = new File([png], "knowmore-identity.png", { type: "image/png" });
      if (!download && navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: "My KnowMore identity", files: [file] });
        setShareStatus("Identity card shared.");
      } else {
        const url = URL.createObjectURL(png);
        const link = document.createElement("a"); link.href = url; link.download = "knowmore-identity.png"; link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setShareStatus("Identity card downloaded.");
      }
    } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setShareStatus("Could not create the identity card."); }
  }

  function startGame() {
    if (!session?.user?.id || startingGame) return;
    const socket = getSocket();
    setStartingGame(true);
    setLoadError("");
    const cleanup = () => { socket.off("gameStateUpdate", onState); socket.off("gameError", onError); window.clearTimeout(timer); startCleanup.current = null; };
    const onState = (state: GameState) => { cleanup(); router.push(`/game/${state.roomId}?mode=ai`); };
    const onError = (message: string) => { cleanup(); setStartingGame(false); setLoadError(message); };
    const timer = window.setTimeout(() => onError("The game is taking too long to start. Please try again."), 20000);
    startCleanup.current = cleanup;
    socket.on("gameStateUpdate", onState);
    socket.on("gameError", onError);
    socket.emit("createRoom", { username: session.user.name ?? "Player", maxPlayers: 2, clientId: session.user.id, mode: "ai" });
  }

  return <ProtectedRoute><div className="km-page"><Navbar /><main className="km-content km-profile-v2">
    <header className="km-profile-v2-head">
      <FingerprintEmblem anchors={radar} label="Your generated fingerprint emblem" size={84} />
      <div className="km-profile-v2-person"><p className="km-kicker">Your KnowMore profile</p><h1>{session?.user?.name ?? "Player"}</h1><div className="km-profile-tags"><span>Your word trail identity</span><span>{!insights ? "Loading map…" : insights.confidence === "still forming" ? `Still forming · ${insights.measuredWords}/30 analyzed moves` : `Based on ${insights.analyzedGames} ${insights.analyzedGames === 1 ? "game" : "games"}`}</span></div></div>
      <button className="km-button-secondary km-profile-share" type="button" onClick={() => setShareOpen(true)}><Share2 size={16} /> Share identity</button>
    </header>
    {loadError && <p className="km-error" role="alert">{loadError}{tab !== "fingerprint" && <button type="button" className="km-profile-v2-more" onClick={() => setRetry((value) => value + 1)}>Try again</button>}</p>}
    <section className="km-profile-v2-stats" aria-label="Your match statistics">
      {[{label:"Matches", value:stats?.totalGames}, {label:"Won", value:stats?.wins}, {label:"Win rate", value:stats?.winRate, suffix:"%"}, {label:"Words played", value:insights?.totalWords}].map((item) => <div key={item.label}><small>{item.label}</small><strong>{item.value === undefined ? "—" : <CountUp value={item.value} suffix={item.suffix} />}</strong></div>)}
    </section>
    <div className="km-profile-v2-tabs" role="tablist" aria-label="Profile sections">{(["fingerprint", "words", "games"] as const).map((item) => <button key={item} type="button" role="tab" id={`profile-tab-${item}`} aria-selected={tab === item} aria-controls={`profile-panel-${item}`} tabIndex={tab === item ? 0 : -1} onKeyDown={(event) => { const all: Tab[] = ["fingerprint", "words", "games"]; if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); const next = all[(all.indexOf(tab) + (event.key === "ArrowRight" ? 1 : 2)) % 3]!; setTab(next); document.getElementById(`profile-tab-${next}`)?.focus(); } }} onClick={() => setTab(item)}>{item[0]!.toUpperCase() + item.slice(1)}</button>)}</div>
    <section className="km-profile-v2-panel" role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`}>
      {tab === "fingerprint" && <><div className="km-profile-v2-map"><div className="km-profile-v2-chart">{radar.length ? <ResponsiveContainer width="100%" height={310}><RadarChart data={radar} outerRadius="66%"><PolarGrid stroke="var(--color-line)" /><PolarAngleAxis dataKey="subject" tick={{ fill: "var(--color-fg)", fontSize: 14 }} /><PolarRadiusAxis tick={false} axisLine={false} /><Radar name="Your fingerprint" dataKey="score" stroke="var(--color-purple)" fill="var(--color-purple)" fillOpacity={0.3} /></RadarChart></ResponsiveContainer> : <p className="km-muted">Your map will appear once you choose your anchors.</p>}</div><div className="km-profile-v2-topics"><p className="km-kicker">Where your moves lead</p>{topics.map((topic, index) => (showAll || index < 3) && <div className="km-profile-v2-topic" key={topic.subject}><div><b>{topic.subject}</b><span>{topic.score}%</span></div><div className="km-interest-track"><span style={{ width: `${topic.score}%` }} /></div></div>)}{topics.length > 3 && <button className="km-profile-v2-more" type="button" onClick={() => setShowAll(!showAll)}>{showAll ? "Show top 3" : `Show all ${topics.length}`} <ChevronDown size={16} className={showAll ? "rotate" : ""} /></button>}</div></div><div className="km-profile-v2-callout"><div><p className="km-kicker">Least explored</p><strong>{insights?.nextToExplore ?? "Still discovering"}</strong><small>Give this part of your map a little more attention.</small></div><button className="km-button-gold" type="button" disabled={startingGame} onClick={startGame}><Play size={16} fill="currentColor" /> {startingGame ? "Starting…" : "Play toward it"}</button></div></>}
      {tab === "words" && <><div className="km-profile-filters" aria-label="Filter words by topic">{["All", ...radar.map((topic) => topic.subject), ...(words?.some((word) => word.topic === "Other") ? ["Other"] : []), ...(words?.some((word) => word.topic === null) ? ["Unclassified"] : [])].map((topic) => <button type="button" key={topic} className={filter === topic ? "active" : ""} aria-pressed={filter === topic} onClick={() => setFilter(topic)}>{topic}</button>)}</div>{words === null ? <p className="km-muted">Finding the topics behind your words…</p> : shownWords.length ? <div className="km-profile-word-chips">{shownWords.map((item, index) => <span key={`${item.word}-${index}`}>{item.word}<small>{item.topic ?? "Unclassified"}</small></span>)}</div> : <p className="km-muted">{words.length ? "No words in this topic yet." : "Your words will appear here after your first match."}</p>}<p className="km-profile-note">Topics show the closest of your current anchors for each word.</p></>}
      {tab === "games" && (games === null ? <p className="km-muted">Loading your games…</p> : games.length ? <div className="km-profile-v2-games">{games.map((game) => <details key={game.id}><summary><span><b>Room {game.roomId}</b><small>{game.wordChain.length} {game.wordChain.length === 1 ? "word" : "words"} · {new Date(game.playedAt).toLocaleDateString()}</small></span><strong className={game.won ? "won" : "lost"}>{game.won ? "Won" : "Lost"}</strong><ChevronDown size={17} /></summary><div className="km-profile-game-trail">{game.wordChain.length ? game.wordChain.map((word, index) => <span key={`${index}-${word}`}>{index > 0 && <i aria-hidden="true">→</i>}<b>{word}</b></span>) : <p className="km-muted">No words were saved for this game.</p>}</div></details>)}</div> : <p className="km-muted">Your played games will appear here.</p>)}
    </section>
  </main>
  {shareOpen && <div className="km-modal-overlay" onClick={() => setShareOpen(false)}><section className="km-identity-modal" role="dialog" aria-modal="true" aria-labelledby="profile-share-title" onClick={(event) => event.stopPropagation()}><div className="km-identity-modal-head"><div><p className="km-kicker m-0">Ready to share</p><h2 id="profile-share-title">Your player portrait</h2></div><button className="km-button-secondary" type="button" onClick={() => setShareOpen(false)} aria-label="Close card preview"><X size={18} /></button></div><fieldset className="km-share-options"><legend>Choose what to share · up to 4 words</legend><label><input type="checkbox" checked={shareName} onChange={(event) => setShareName(event.target.checked)} /> Name</label><label><input type="checkbox" checked={shareMap} onChange={(event) => setShareMap(event.target.checked)} /> Fingerprint</label><label><input type="checkbox" checked={shareStats} onChange={(event) => setShareStats(event.target.checked)} /> Match stats</label>{[...new Set(insights?.recentWords ?? [])].slice(0, 8).map((word) => <label key={word}><input type="checkbox" disabled={!sharedWords.includes(word) && sharedWords.length >= 4} checked={sharedWords.includes(word)} onChange={(event) => setSharedWords((current) => event.target.checked ? [...current, word] : current.filter((item) => item !== word))} /> {word}</label>)}</fieldset><img className="km-identity-preview" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(cardSvg)}`} alt="Preview of your identity card with your selected details" /><div className="km-identity-actions"><button className="km-button-gold" type="button" onClick={() => void shareCard()}><Share2 size={16} /> Share image</button><button className="km-button-secondary" type="button" onClick={() => void shareCard(true)}><Download size={16} /> Download PNG</button></div><p className="km-share-status" role="status">{shareStatus}</p></section></div>}
  </div></ProtectedRoute>;
}
