import express from 'express';
import {
  getAiApproachCoach,
  getAiSmartHint,
  getUserRecommendations,
} from '../controllers/aiController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/coach', protect, getAiApproachCoach);
router.post('/hint', protect, getAiSmartHint);
router.get('/recommendations', protect, getUserRecommendations);

export default router;
