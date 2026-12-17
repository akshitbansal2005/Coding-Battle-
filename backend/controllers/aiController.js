import Match from '../models/Match.js';
import Problem from '../models/Problem.js';
import {
  diagnoseAndCoach,
  generateSmartHint,
  getPersonalizedRecommendations,
} from '../services/aiReviewService.js';

/**
 * @desc    Live AI Coach for Wrong Answer / TLE / Runtime Error
 * @route   POST /api/ai/coach
 * @access  Private
 */
export const getAiApproachCoach = async (req, res) => {
  const {
    code,
    language,
    problemTitle,
    problemDescription,
    constraints,
    difficulty,
    topic,
    verdict,
    failedCase,
  } = req.body;

  try {
    const coaching = await diagnoseAndCoach({
      code,
      language,
      problemTitle,
      problemDescription,
      constraints,
      difficulty,
      topic,
      verdict,
      failedCase,
    });
    res.json(coaching);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

/**
 * @desc    Context-aware progressive AI hint based on current code
 * @route   POST /api/ai/hint
 * @access  Private
 */
export const getAiSmartHint = async (req, res) => {
  const {
    code,
    language,
    problemTitle,
    problemDescription,
    difficulty,
    topic,
    hintLevel = 1,
  } = req.body;

  try {
    const hint = await generateSmartHint({
      code,
      language,
      problemTitle,
      problemDescription,
      difficulty,
      topic,
      hintLevel,
    });
    res.json(hint);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

/**
 * @desc    Personalized practice & topic recommendations for the logged-in user
 * @route   GET /api/ai/recommendations
 * @access  Private
 */
export const getUserRecommendations = async (req, res) => {
  try {
    const userId = req.user._id;
    const [recentMatches, availableProblems] = await Promise.all([
      Match.find({
        status: 'finished',
        $or: [{ player1: userId }, { player2: userId }],
      })
        .populate('problem', 'title difficulty topic platform')
        .sort({ createdAt: -1 })
        .limit(15),
      Problem.find().select('title difficulty topic platform').limit(20),
    ]);

    const recommendations = await getPersonalizedRecommendations({
      user: req.user,
      recentMatches,
      availableProblems,
    });

    res.json(recommendations);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
