import { db } from "../db/db.js";
import {
  topicAnchors,
  topics,
  games,
  gamePlayers,
} from "../db/schema.js";
import { eq, desc, count, and } from "drizzle-orm";
import type { Request, Response } from "express";
import { Redis } from "ioredis";
import { createHash } from "node:crypto";
import { cosineSimilarity, embedTexts } from "../ai/embeddingJudge.js";

const wordTopicCache = new Redis(process.env.REDIS_URL!, { lazyConnect: true, maxRetriesPerRequest: 1 });
wordTopicCache.on("error", () => {});

export const getProfileRadar = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(400).json({ error: "Invalid user ID" });
  }
  try {
    const anchors = await db
      .select({
        subject: topics.name,
      })
      .from(topicAnchors)
      .innerJoin(topics, eq(topicAnchors.topicId, topics.id))
      .where(eq(topicAnchors.userId, userId));

    if (anchors.length === 0) {
      return res.json({ radarData: [] });
    }

    const analyzedGames = await db
      .select({ anchorScores: gamePlayers.anchorScores })
      .from(gamePlayers)
      .where(and(eq(gamePlayers.userId, userId), eq(gamePlayers.analysisVersion, 2)));
    const totals = new Map<string, number>();
    const anchorNames = new Set(anchors.map((anchor) => anchor.subject));
    analyzedGames.forEach(({ anchorScores }) => {
      Object.entries(anchorScores ?? {}).forEach(([subject, score]) => {
        if (!anchorNames.has(subject)) return;
        totals.set(subject, (totals.get(subject) ?? 0) + score);
      });
    });
    const totalScore = [...totals.values()].reduce((sum, score) => sum + score, 0);
    const radarData = anchors.map((a) => ({
      subject: a.subject,
      score: totalScore > 0 ? Math.round(((totals.get(a.subject) ?? 0) / totalScore) * 10) : 0,
      fullMark: 10,
    }));

    res.json({ radarData });
  } catch (error) {
    console.error("Failed to fetch radar data", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getProfileStats = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const userId = req.user?.id;
  if (!userId) {
    return res.status(400).json({ error: "Invalid user ID" });
  }

  try {
    // Fetch all games this user participated in, most recent first
    const [totalRows, winRows, playerGames] = await Promise.all([
      db.select({ total: count() }).from(gamePlayers).where(eq(gamePlayers.userId, userId)),
      db.select({ total: count() }).from(gamePlayers)
        .innerJoin(games, eq(gamePlayers.gameId, games.id))
        .where(and(eq(gamePlayers.userId, userId), eq(games.winnerId, userId))),
      db
      .select({
        gameId: gamePlayers.gameId,
        isEliminated: gamePlayers.isEliminated,
        wordsContributed: gamePlayers.wordsContributed,
        rank: gamePlayers.rank,
        roomId: games.roomId,
        winnerId: games.winnerId,
        wordChain: games.wordChain,
        playedAt: games.playedAt,
      })
      .from(gamePlayers)
      .innerJoin(games, eq(gamePlayers.gameId, games.id))
      .where(eq(gamePlayers.userId, userId))
      .orderBy(desc(games.playedAt))
      .limit(10),
    ]);

    const totalGames = totalRows[0]?.total ?? 0;
    const wins = winRows[0]?.total ?? 0;
    const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

    const recentGames = playerGames.slice(0, 5).map((g) => ({
      roomId: g.roomId,
      won: g.winnerId === userId,
      wordsContributed: g.wordsContributed ?? 0,
      wordCount: g.wordChain?.length ?? 0,
      playedAt: g.playedAt,
    }));

    res.json({ totalGames, wins, winRate, recentGames });
  } catch (error) {
    console.error("Failed to fetch profile stats", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getProfileInsights = async (
  req: Request,
  res: Response,
): Promise<any> => {
  const userId = req.user?.id;
  if (!userId) return res.status(400).json({ error: "Invalid user ID" });

  try {
    const history = await db
      .select({
        wordTrail: gamePlayers.wordTrail,
        anchorScores: gamePlayers.anchorScores,
        offMapScores: gamePlayers.offMapScores,
        analysisVersion: gamePlayers.analysisVersion,
        measuredMoves: gamePlayers.measuredMoves,
        acceptedLinks: gamePlayers.acceptedLinks,
        exploratoryLinks: gamePlayers.exploratoryLinks,
      })
      .from(gamePlayers)
      .innerJoin(games, eq(gamePlayers.gameId, games.id))
      .where(eq(gamePlayers.userId, userId))
      .orderBy(desc(games.playedAt));

    const anchors = await db
      .select({ subject: topics.name })
      .from(topicAnchors)
      .innerJoin(topics, eq(topicAnchors.topicId, topics.id))
      .where(eq(topicAnchors.userId, userId));

    const analyzed = history.filter((game) => game.analysisVersion === 2 && game.anchorScores !== null);
    const anchorNames = new Set(anchors.map((anchor) => anchor.subject));
    const totals = new Map<string, number>();
    const offMap = new Map<string, number>();
    for (const game of analyzed) {
      for (const [topic, score] of Object.entries(game.anchorScores ?? {})) {
        if (!anchorNames.has(topic)) continue;
        totals.set(topic, (totals.get(topic) ?? 0) + score);
      }
      for (const [topic, count] of Object.entries(game.offMapScores ?? {})) {
        if (!anchorNames.has(topic)) offMap.set(topic, (offMap.get(topic) ?? 0) + count);
      }
    }

    const totalScore = [...totals.values()].reduce((sum, score) => sum + score, 0);
    const interests = [...totals.entries()]
      .map(([subject, score]) => ({
        subject,
        score: totalScore > 0 ? Math.round((score / totalScore) * 100) : 0,
      }))
      .sort((a, b) => b.score - a.score);

    const totalWords = history.reduce((sum, game) => sum + (game.wordTrail?.length ?? 0), 0);
    const acceptedLinks = history.reduce((sum, game) => sum + game.acceptedLinks, 0);
    const exploratoryLinks = history.reduce((sum, game) => sum + game.exploratoryLinks, 0);
    const measuredWords = analyzed.reduce((sum, game) => sum + game.measuredMoves, 0);
    const recentWords = history.flatMap((game) => game.wordTrail ?? []).slice(0, 10);
    const nextToExplore = anchors
      .map((anchor) => ({ subject: anchor.subject, score: totals.get(anchor.subject) ?? 0 }))
      .sort((a, b) => a.score - b.score)[0]?.subject ?? null;

    const strongest = interests[0]?.subject;
    const headline = measuredWords < 30
      ? "Your interest map is taking shape"
      : strongest
        ? `Your word choices lean toward ${strongest}`
        : "Your interest map is taking shape";
    const detail = measuredWords < 30
      ? `${measuredWords} of 30 words analyzed. Your fingerprint is still forming.`
      : `${analyzed.length} matches and ${measuredWords} accepted words shape this map.`;

    res.json({
      analyzedGames: analyzed.length,
      totalWords,
      measuredWords,
      confidence: measuredWords < 30 ? "still forming" : "established",
      linkStyle: { acceptedLinks, exploratoryLinks },
      offMap: [...offMap.entries()].map(([subject, count]) => ({ subject, count })).sort((a, b) => b.count - a.count),
      interests,
      nextToExplore,
      recentWords,
      headline,
      detail,
    });
  } catch (error) {
    console.error("Failed to fetch profile insights", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

export const getProfileGames = async (req: Request, res: Response): Promise<any> => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const rows = await db.select({ gameId: games.id, roomId: games.roomId, winnerId: games.winnerId, wordChain: games.wordChain, playedAt: games.playedAt, wordsContributed: gamePlayers.wordsContributed })
      .from(gamePlayers).innerJoin(games, eq(gamePlayers.gameId, games.id))
      .where(eq(gamePlayers.userId, userId)).orderBy(desc(games.playedAt));
    return res.json({ games: rows.map((row) => ({ id: row.gameId, roomId: row.roomId, won: row.winnerId === userId, wordChain: row.wordChain ?? [], playedAt: row.playedAt, wordsContributed: row.wordsContributed ?? 0 })) });
  } catch (error) {
    console.error("Failed to fetch profile games", error);
    return res.status(500).json({ error: "Could not load games" });
  }
};

export const getProfileWords = async (req: Request, res: Response): Promise<any> => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const [history, anchors] = await Promise.all([
      db.select({ wordTrail: gamePlayers.wordTrail }).from(gamePlayers).innerJoin(games, eq(gamePlayers.gameId, games.id)).where(eq(gamePlayers.userId, userId)).orderBy(desc(games.playedAt)),
      db.select({ subject: topics.name, vector: topics.embeddingVector }).from(topicAnchors).innerJoin(topics, eq(topicAnchors.topicId, topics.id)).where(eq(topicAnchors.userId, userId)),
    ]);
    const words = history.flatMap((game) => game.wordTrail ?? []);
    const unique = [...new Set(words)];
    if (!anchors.length) return res.json({ words: words.map((word) => ({ word, topic: null })) });
    const signature = createHash("sha256").update(JSON.stringify(anchors.map((a) => a.subject).sort())).digest("hex").slice(0, 16);
    const labels = new Map<string, string>();
    const missing: string[] = [];
    const cacheKey = (word: string) => `profile:word-topic:${userId}:${signature}:${createHash("sha256").update(word).digest("hex")}`;
    const cachedLabels = await Promise.all(unique.map((word) => wordTopicCache.get(cacheKey(word)).catch(() => null)));
    unique.forEach((word, index) => { const cached = cachedLabels[index]; if (cached) labels.set(word, cached); else missing.push(word); });
    for (let index = 0; index < missing.length; index += 40) {
      const batch = missing.slice(index, index + 40);
      try {
        const vectors = await embedTexts(batch);
        await Promise.all(batch.map(async (word, i) => {
          const scores = anchors.filter((a) => a.vector?.length === vectors[i]?.length).map((a) => ({ subject: a.subject, score: cosineSimilarity(vectors[i]!, a.vector!) })).sort((a, b) => b.score - a.score);
          const label = scores[0] && scores[0].score > 0.35 ? scores[0].subject : "Other";
          labels.set(word, label);
          await wordTopicCache.set(cacheKey(word), label, "EX", 30 * 86400).catch(() => {});
        }));
      } catch (error) { console.error("Could not classify profile words", error); }
    }
    return res.json({ words: words.map((word) => ({ word, topic: labels.get(word) ?? null })) });
  } catch (error) {
    console.error("Failed to fetch profile words", error);
    return res.status(500).json({ error: "Could not load words" });
  }
};
