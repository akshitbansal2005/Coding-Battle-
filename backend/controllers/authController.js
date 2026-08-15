import jwt from 'jsonwebtoken';
import User from '../models/User.js';

// Helper to generate JWT token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET || 'secret123', {
    expiresIn: '30d',
  });
};

/**
 * @desc    Register a new user
 * @route   POST /api/auth/register
 * @access  Public
 */
export const registerUser = async (req, res) => {
  const { username, email, password, codeforcesUsername, leetcodeUsername } = req.body;

  try {
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Please add all required fields' });
    }

    // Check if user exists (by email or username)
    const userExists = await User.findOne({ $or: [{ email }, { username }] });
    if (userExists) {
      return res.status(400).json({ error: 'User with this email or username already exists' });
    }

    // Create user
    const user = await User.create({
      username,
      email,
      password, // pre-save mongoose middleware hashes this
      codeforcesUsername: codeforcesUsername || '',
      leetcodeUsername: leetcodeUsername || '',
      profilePicture: `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(username)}`,
    });

    if (user) {
      res.status(201).json({
        _id: user._id,
        username: user.username,
        email: user.email,
        profilePicture: user.profilePicture,
        codeforcesUsername: user.codeforcesUsername,
        leetcodeUsername: user.leetcodeUsername,
        rating: user.rating,
        wins: user.wins,
        losses: user.losses,
        streak: user.streak,
        token: generateToken(user._id),
      });
    } else {
      res.status(400).json({ error: 'Invalid user data' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

/**
 * @desc    Authenticate user & get token
 * @route   POST /api/auth/login
 * @access  Public
 */
export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  try {
    if (!email || !password) {
      return res.status(400).json({ error: 'Please enter email and password' });
    }

    // Check for user by email OR username
    const user = await User.findOne({
      $or: [{ email: email.toLowerCase() }, { username: email }]
    });
    if (!user) {
      return res.status(400).json({ error: 'User not found. Please register or check your credentials.' });
    }

    // Check password
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      return res.status(400).json({ error: 'Invalid password. Please try again.' });
    }


    res.json({
      _id: user._id,
      username: user.username,
      email: user.email,
      profilePicture: user.profilePicture,
      codeforcesUsername: user.codeforcesUsername,
      leetcodeUsername: user.leetcodeUsername,
      rating: user.rating,
      wins: user.wins,
      losses: user.losses,
      streak: user.streak,
      token: generateToken(user._id),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

/**
 * @desc    Log out user
 * @route   POST /api/auth/logout
 * @access  Public
 */
export const logoutUser = async (req, res) => {
  // Stateless JWT doesn't require backend state changes, just return success
  res.json({ success: true, message: 'Logged out successfully' });
};

/**
 * @desc    Authenticate or register user via Google Access Token
 * @route   POST /api/auth/google
 * @access  Public
 */
export const googleLoginUser = async (req, res) => {
  const { access_token } = req.body;

  if (!access_token) {
    return res.status(400).json({ error: 'Google access token is required' });
  }

  try {
    const googleResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: {
        Authorization: `Bearer ${access_token}`,
      },
    });

    if (!googleResponse.ok) {
      const errText = await googleResponse.text();
      console.error('Google userinfo fetch failed:', errText);
      return res.status(400).json({ error: 'Failed to verify Google access token' });
    }

    const googleUser = await googleResponse.json();
    const { sub, email, name, picture } = googleUser;

    if (!email) {
      return res.status(400).json({ error: 'Google account has no email associated with it' });
    }

    // Try finding user by googleId or by email
    let user = await User.findOne({ $or: [{ googleId: sub }, { email: email.toLowerCase() }] });

    if (user) {
      let updated = false;
      if (!user.googleId) {
        user.googleId = sub;
        updated = true;
      }
      if (picture && (!user.profilePicture || user.profilePicture.includes('api.dicebear.com') || user.profilePicture.includes('/avatars/default.png'))) {
        user.profilePicture = picture;
        updated = true;
      }
      if (updated) {
        await user.save();
      }
    } else {
      let baseUsername = name 
        ? name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
        : email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
        
      if (baseUsername.length < 3) {
        baseUsername = 'user_' + baseUsername;
      }
      baseUsername = baseUsername.slice(0, 12);

      let username = baseUsername;
      let usernameExists = await User.findOne({ username });
      let counter = 1;
      
      while (usernameExists && counter < 1000) {
        const suffix = String(counter);
        username = baseUsername.slice(0, 15 - suffix.length) + suffix;
        usernameExists = await User.findOne({ username });
        counter++;
      }

      const randomPassword = Math.random().toString(36).slice(-10) + Math.random().toString(36).slice(-10);

      user = await User.create({
        username,
        email: email.toLowerCase(),
        password: randomPassword,
        googleId: sub,
        profilePicture: picture || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(username)}`,
      });
    }

    res.json({
      _id: user._id,
      username: user.username,
      email: user.email,
      profilePicture: user.profilePicture,
      codeforcesUsername: user.codeforcesUsername,
      leetcodeUsername: user.leetcodeUsername,
      rating: user.rating,
      wins: user.wins,
      losses: user.losses,
      streak: user.streak,
      token: generateToken(user._id),
    });
  } catch (error) {
    console.error('Google login controller error:', error);
    res.status(500).json({ error: error.message });
  }
};
