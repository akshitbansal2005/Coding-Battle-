import express from 'express';
import { registerUser, loginUser, logoutUser, googleLoginUser } from '../controllers/authController.js';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/logout', logoutUser);
router.post('/google', googleLoginUser);

export default router;
