import { Router } from "express";
import { getDailyOverview } from "../controllers/socket_controller.js";
import { insertData } from "../controllers/onboarding_controller.js";
import {
  getProfileRadar,
  getProfileStats,
  getProfileInsights,
  getProfileGames,
  getProfileWords,
} from "../controllers/profile_controller.js";
import { requireAuth } from "../middleware/authenticate.js";
import { db } from "../db/db.js";
import { eq } from "drizzle-orm";
import { topicAnchors } from "../db/schema.js";
import { judgeWords } from "../ai/judge.js";
import { getFunnyComment } from "../ai/aiCommentator.js";
import { connections, listReports, replaceAnchor, resolveReport, safetyAction } from "../controllers/social_controller.js";

const router = Router();

// Endpoint for Next.js to hit right after Google Auth -> Onboarding
router.post("/onboarding", requireAuth, insertData);

// Endpoint for the Dashboard to fetch the data formatted for Recharts
router.get("/profile/radar", requireAuth, getProfileRadar);
router.get("/profile/stats", requireAuth, getProfileStats);
router.get("/profile/insights", requireAuth, getProfileInsights);
router.get("/profile/games", requireAuth, getProfileGames);
router.get("/profile/words", requireAuth, getProfileWords);
router.post("/profile/anchors/replace", requireAuth, replaceAnchor);
router.get("/connections", requireAuth, connections);
router.post("/safety/report", requireAuth, (req, res) => safetyAction(req, res, "report"));
router.post("/safety/block", requireAuth, (req, res) => safetyAction(req, res, "block"));
router.get("/safety/reports", requireAuth, listReports);
router.post("/safety/reports/:id/resolve", requireAuth, resolveReport);
router.get("/daily", requireAuth, async (req, res) => {
  try { res.json(await getDailyOverview(req.user?.id)); }
  catch (error) { console.error("Could not load daily map:", error); res.status(500).json({ error: "Daily map unavailable" }); }
});
router.get("/onboarding/status", requireAuth, async (req, res) => {
  const userId = req.user?.id;
  const existing = await db
    .select()
    .from(topicAnchors)
    .where(eq(topicAnchors.userId, userId))
    .limit(1);

  res.json({ hasOnboarded: existing.length > 0 });
});
router.post("/game/judge", requireAuth, async (req, res) => {
  const { lastWord, newWord } = req.body;
  const result = await judgeWords(lastWord, newWord);
  res.json(result); // { isValid, score }
});

router.post("/game/comment", requireAuth, async (req, res) => {
  const { gameSummary } = req.body;
  const comment = await getFunnyComment(gameSummary);
  res.json({ comment });
});
export default router;
