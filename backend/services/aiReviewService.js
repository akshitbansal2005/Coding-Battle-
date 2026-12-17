/**
 * AI Coaching, Code Review & Recommendation Service
 * Uses Google Gemini (when GEMINI_API_KEY is configured) with intelligent
 * heuristic fallbacks so every AI feature works reliably in all environments.
 */

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

/**
 * Helper to call Gemini API and parse structured JSON responses.
 * Returns null if GEMINI_API_KEY is not set or if the request fails.
 */
const callGeminiJSON = async (prompt) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.35,
          },
        }),
      }
    );

    if (!res.ok) {
      console.warn(`Gemini API returned ${res.status}`);
      return null;
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    return JSON.parse(rawText);
  } catch (err) {
    console.warn('Gemini API fallback triggered:', err.message);
    return null;
  }
};

/**
 * Static code complexity & structure analyzer (also used as fallback).
 */
const analyzeStaticMetrics = (code = '') => {
  const cleanCode = code.trim();
  const lines = cleanCode.split('\n');
  let maxLoopDepth = 0;
  let currentDepth = 0;

  const loopRegex = /\b(for|while)\b/;
  const sortRegex = /\b(sort|\.sort|std::sort|Collections\.sort|Arrays\.sort|sorted)\b/i;
  const logRegex = /\b(log|Math\.log|binarySearch|mid\s*=|left\s*<=\s*right|low\s*<=\s*high|\/=\s*2|>>=)\b/i;
  const recursionRegex = /\b(solve|fn|function|def)\b.*?\b\1\s*\(/;

  const hasSorting = sortRegex.test(cleanCode);
  const hasLogarithm = logRegex.test(cleanCode);
  const hasRecursion = recursionRegex.test(cleanCode);

  lines.forEach((line) => {
    if (loopRegex.test(line)) {
      currentDepth++;
      if (currentDepth > maxLoopDepth) maxLoopDepth = currentDepth;
    }
    if (line.includes('}') && currentDepth > 0) {
      currentDepth--;
    }
  });

  let timeComplexity = 'O(1)';
  if (hasSorting && maxLoopDepth <= 1) {
    timeComplexity = 'O(N log N)';
  } else if (hasLogarithm && maxLoopDepth === 0) {
    timeComplexity = 'O(log N)';
  } else if (hasLogarithm && maxLoopDepth === 1) {
    timeComplexity = 'O(N log N)';
  } else if (maxLoopDepth === 1) {
    timeComplexity = 'O(N)';
  } else if (maxLoopDepth === 2) {
    timeComplexity = 'O(N²)';
  } else if (maxLoopDepth >= 3) {
    timeComplexity = 'O(N³)';
  } else if (hasRecursion) {
    timeComplexity = 'O(2^N)';
  }

  let spaceComplexity = 'O(1)';
  const memoryStructureRegex = /\b(new\s+Array|vector<|\[\]|\{\}|map<|unordered_map|set<|HashSet|HashMap|ArrayList|list\(|dict\()\b/i;
  const matrixRegex = /\[\s*\]\s*\[\s*\]|vector\s*<\s*vector/i;

  if (matrixRegex.test(cleanCode)) {
    spaceComplexity = 'O(N²)';
  } else if (memoryStructureRegex.test(cleanCode)) {
    spaceComplexity = 'O(N)';
  }

  let score = 85;
  if (maxLoopDepth >= 2) score -= 15;
  if (maxLoopDepth >= 3) score -= 20;
  if (cleanCode.length > 800) score -= 5;
  if (cleanCode.length > 50 && cleanCode.length < 400) score += 10;
  if (cleanCode.includes('//') || cleanCode.includes('/*') || cleanCode.includes('#')) score += 5;
  if (timeComplexity === 'O(N)' || timeComplexity === 'O(N log N)') score += 5;
  score = Math.min(98, Math.max(45, score));

  return { timeComplexity, spaceComplexity, score, maxLoopDepth, hasSorting, hasLogarithm, hasRecursion };
};

/**
 * 1. Post-Match AI Code Review & Performance Analysis
 */
export const analyzeCodeSubmission = async ({
  code = '',
  language = 'javascript',
  problemTitle = 'Problem',
  problemDescription = '',
  difficulty = 'Medium',
  topic = 'General',
}) => {
  const cleanCode = code.trim();

  if (!cleanCode) {
    return {
      timeComplexity: 'O(1)',
      spaceComplexity: 'O(1)',
      score: 0,
      strengths: ['No code submitted yet.'],
      recommendations: ['Write your solution logic in the editor before requesting analysis.'],
      optimalCode: '// Write your solution code first.\n',
      aiPowered: false,
    };
  }

  const aiResult = await callGeminiJSON(`
You are an expert competitive programming coach reviewing a player's solution after a 1v1 coding battle.
Problem: ${problemTitle} (${difficulty} | Topic: ${topic})
${problemDescription ? `Description: ${problemDescription}\n` : ''}
Language: ${language}
Submitted Code:
\`\`\`${language}
${cleanCode}
\`\`\`

Return strictly valid JSON with this exact shape:
{
  "timeComplexity": "e.g. O(N)",
  "spaceComplexity": "e.g. O(N)",
  "score": 85,
  "strengths": ["concise strength 1", "concise strength 2"],
  "recommendations": ["actionable optimization or edge-case fix 1", "recommendation 2"],
  "optimalCode": "clean, complete optimal ${language} solution for ${problemTitle} reading from stdin/stdout as needed"
}
`);

  if (aiResult && aiResult.timeComplexity && Array.isArray(aiResult.recommendations)) {
    return {
      timeComplexity: aiResult.timeComplexity,
      spaceComplexity: aiResult.spaceComplexity || 'O(1)',
      score: Math.min(100, Math.max(10, Number(aiResult.score) || 80)),
      strengths: aiResult.strengths || [],
      recommendations: aiResult.recommendations,
      optimalCode: aiResult.optimalCode || getOptimalTemplate(language, problemTitle, difficulty, topic),
      aiPowered: true,
    };
  }

  // Fallback static analysis
  const { timeComplexity, spaceComplexity, score, maxLoopDepth } = analyzeStaticMetrics(cleanCode);
  const strengths = [];
  const recommendations = [];

  if (timeComplexity === 'O(N)' || timeComplexity === 'O(1)' || timeComplexity === 'O(N log N)') {
    strengths.push(`Efficient Time Complexity (${timeComplexity}) suitable for competitive execution limits.`);
  } else {
    recommendations.push(`Optimize nested loops (${timeComplexity}) using Hash Maps, Prefix Sums, or Two-Pointer techniques.`);
  }

  if (spaceComplexity === 'O(1)') {
    strengths.push('Optimal memory footprint — running in O(1) auxiliary space.');
  } else {
    recommendations.push(`Auxiliary memory allocation (${spaceComplexity}). Check if updates can be done in-place.`);
  }

  if (score >= 80) {
    strengths.push('Clean code structure with readable control flow.');
  } else {
    recommendations.push('Refactor redundant variables and add early-exit guard clauses.');
  }

  if (maxLoopDepth === 0 && !cleanCode.includes('return') && !cleanCode.includes('console.log') && !cleanCode.includes('print')) {
    recommendations.push('Ensure your solution prints the final answer to stdout.');
  }

  return {
    timeComplexity,
    spaceComplexity,
    score,
    strengths,
    recommendations,
    optimalCode: getOptimalTemplate(language, problemTitle, difficulty, topic),
    aiPowered: false,
  };
};

/**
 * 2. Live Wrong-Answer / TLE / Runtime Error Approach Coach
 * Explains WHY the current submission failed and HOW to change the approach.
 */
export const diagnoseAndCoach = async ({
  code = '',
  language = 'javascript',
  problemTitle = 'Problem',
  problemDescription = '',
  constraints = '',
  difficulty = 'Medium',
  topic = 'General',
  verdict = 'Wrong Answer',
  failedCase = null,
}) => {
  const cleanCode = code.trim();
  if (!cleanCode) {
    return {
      diagnosis: 'Your editor is empty.',
      approachChange: 'Start by parsing stdin according to the Input Format and writing a baseline brute-force or direct solution.',
      edgeCasesToCheck: ['Verify you read all input tokens', 'Print output in the exact expected format'],
      stepByStepFix: ['Read the sample input/output carefully', 'Implement the core logic', 'Test with Run before Submit'],
      aiPowered: false,
    };
  }

  const failedSummary = failedCase
    ? `Failed Test Case:
- Input: ${failedCase.input ?? 'N/A'}
- Expected Output: ${failedCase.expectedOutput ?? 'N/A'}
- Actual Output: ${failedCase.actualOutput ?? 'N/A'}
- Stderr: ${failedCase.stderr || 'None'}`
    : 'No specific test case details provided.';

  const aiResult = await callGeminiJSON(`
You are an interactive AI competitive programming coach helping a player mid-match who just got "${verdict}".
Do NOT dump the entire solution code—instead, diagnose their current code, explain why it failed, and clearly tell them HOW to change their approach.

Problem: ${problemTitle} (${difficulty} | Topic: ${topic})
Description: ${problemDescription || 'N/A'}
Constraints: ${constraints || 'N/A'}
Language: ${language}
Verdict: ${verdict}
${failedSummary}

Player's Current Code:
\`\`\`${language}
${cleanCode}
\`\`\`

Return strictly valid JSON with this exact shape:
{
  "diagnosis": "1-2 sentences explaining the exact bug or bottleneck in their current code",
  "approachChange": "2-3 sentences explaining how to change their algorithm/approach to solve it properly",
  "edgeCasesToCheck": ["edge case 1", "edge case 2", "edge case 3"],
  "stepByStepFix": ["concrete step 1", "concrete step 2", "concrete step 3"]
}
`);

  if (aiResult && aiResult.diagnosis && aiResult.approachChange) {
    return {
      diagnosis: aiResult.diagnosis,
      approachChange: aiResult.approachChange,
      edgeCasesToCheck: Array.isArray(aiResult.edgeCasesToCheck) ? aiResult.edgeCasesToCheck : [],
      stepByStepFix: Array.isArray(aiResult.stepByStepFix) ? aiResult.stepByStepFix : [],
      aiPowered: true,
    };
  }

  // Smart heuristic fallback based on verdict, topic, and code patterns
  const metrics = analyzeStaticMetrics(cleanCode);
  let diagnosis = '';
  let approachChange = '';
  const edgeCasesToCheck = [];
  const stepByStepFix = [];

  if (verdict === 'Time Limit Exceeded') {
    diagnosis = `Your solution appears to run in ${metrics.timeComplexity} (loop nesting depth: ${metrics.maxLoopDepth}), which exceeds the 3-second execution limit on larger inputs.`;
    approachChange = getTopicPivotAdvice(topic, true);
    edgeCasesToCheck.push('Maximum constraint size (e.g., N = 10^5)', 'Worst-case sorted or duplicate inputs');
    stepByStepFix.push(
      'Eliminate inner nested loops by precomputing or storing seen values in a Hash Map / Set.',
      'Check if sorting + two pointers (O(N log N)) or a single pass (O(N)) works.',
      'Avoid repeated string concatenation or array slicing inside loops.'
    );
  } else if (verdict === 'Runtime Error') {
    const errText = failedCase?.stderr || '';
    diagnosis = errText
      ? `Execution crashed with: ${errText.split('\n')[0]}`
      : 'Your code threw an unhandled runtime exception during execution.';
    approachChange = 'Guard against undefined/null accesses, out-of-bounds indices, and malformed stdin parsing before running core logic.';
    edgeCasesToCheck.push('Empty or single-element input', 'Trailing newlines or extra spaces in stdin', 'Division by zero or invalid array index');
    stepByStepFix.push(
      'Trim stdin and split using regex /\\s+/ (JS) or .split() (Python) to avoid empty tokens.',
      'Add bounds checks (i >= 0 && i < n) before indexing arrays.',
      'Check for base cases at the top of your function.'
    );
  } else {
    // Wrong Answer
    const actual = failedCase?.actualOutput ?? '';
    const expected = failedCase?.expectedOutput ?? '';
    if (actual === '' && expected !== '') {
      diagnosis = 'Your program produced no output (empty stdout) on the failing test case.';
      approachChange = 'Make sure your final answer is printed to stdout (console.log / print) on all code paths, including base cases.';
    } else if (failedCase) {
      diagnosis = `Your code output "${actual.slice(0, 60)}" instead of "${expected.slice(0, 60)}". Your current logic misses a condition or handles an edge case differently.`;
      approachChange = getTopicPivotAdvice(topic, false);
    } else {
      diagnosis = 'Your current approach fails on one or more hidden test cases.';
      approachChange = getTopicPivotAdvice(topic, false);
    }
    edgeCasesToCheck.push(
      'Negative numbers, zeros, or duplicate values',
      'Minimum & maximum constraints (e.g., N = 1 or N = 2)',
      'Order of output / whitespace / case sensitivity'
    );
    stepByStepFix.push(
      `Trace your code line-by-line on input: ${failedCase?.input ? failedCase.input.replace(/\n/g, ' | ').slice(0, 80) : 'the sample case'}.`,
      'Verify loop boundaries (< vs <=, 0-indexed vs 1-indexed).',
      'Use Custom Input (stdin) to test edge cases before submitting.'
    );
  }

  return {
    diagnosis,
    approachChange,
    edgeCasesToCheck,
    stepByStepFix,
    aiPowered: false,
  };
};

/**
 * 3. Context-Aware Progressive Hint Generator
 */
export const generateSmartHint = async ({
  code = '',
  language = 'javascript',
  problemTitle = 'Problem',
  problemDescription = '',
  difficulty = 'Medium',
  topic = 'General',
  hintLevel = 1,
}) => {
  const levelDescriptions = {
    1: 'Level 1 (Intuition): Give a subtle nudge about the underlying pattern or observation without naming the full algorithm.',
    2: 'Level 2 (Approach): Recommend the ideal data structure or algorithmic technique and why it fits the constraints.',
    3: 'Level 3 (Step-by-Step Nudge): Outline the exact 3-4 logical steps to implement the solution, referencing what the player already wrote.',
  };

  const aiResult = await callGeminiJSON(`
You are an AI coding mentor giving a Level ${hintLevel} hint during a live coding match.
${levelDescriptions[hintLevel] || levelDescriptions[1]}

Problem: ${problemTitle} (${difficulty} | Topic: ${topic})
Description: ${problemDescription || 'N/A'}
Language: ${language}
Player's Current Code:
\`\`\`${language}
${code.trim() || '// No code written yet'}
\`\`\`

Return strictly valid JSON:
{
  "title": "short 3-5 word hint title",
  "hint": "clear, helpful hint text (2-4 sentences)",
  "patternTag": "e.g. Hash Map / Two Pointers / Sliding Window / DP"
}
`);

  if (aiResult && aiResult.hint) {
    return {
      level: hintLevel,
      title: aiResult.title || `Level ${hintLevel} Hint`,
      hint: aiResult.hint,
      patternTag: aiResult.patternTag || topic,
      aiPowered: true,
    };
  }

  // Fallback progressive hints
  const fallbackHints = {
    1: {
      title: 'Spot the Core Pattern',
      hint: `For ${difficulty} ${topic} problems like "${problemTitle}", look for repeated work you can avoid. Ask yourself: what information from earlier elements do I need when visiting the current element?`,
      patternTag: topic,
    },
    2: {
      title: `Recommended ${topic} Technique`,
      hint: getTopicPivotAdvice(topic, false),
      patternTag: topic,
    },
    3: {
      title: 'Step-by-Step Implementation Plan',
      hint: '1) Parse stdin cleanly into variables. 2) Initialize your state/data structure before the main loop. 3) Update the answer invariant at each step and handle edge cases (N=0, N=1, negatives). 4) Print the final result.',
      patternTag: topic,
    },
  };

  const picked = fallbackHints[hintLevel] || fallbackHints[1];
  return { level: hintLevel, ...picked, aiPowered: false };
};

/**
 * 4. Personalized Practice & Topic Recommendations
 */
export const getPersonalizedRecommendations = async ({
  user = {},
  recentMatches = [],
  availableProblems = [],
}) => {
  const rating = user.rating || 1200;
  const wins = user.wins || 0;
  const losses = user.losses || 0;
  const totalGames = wins + losses;
  const winRate = totalGames > 0 ? Math.round((wins / totalGames) * 100) : 0;

  // Compute topic & difficulty stats from recent matches
  const topicStats = {};
  recentMatches.forEach((m) => {
    const t = m.problem?.topic || 'General';
    if (!topicStats[t]) topicStats[t] = { played: 0, won: 0 };
    topicStats[t].played++;
    if (m.winner && m.winner.toString() === (user._id || user.id)?.toString()) {
      topicStats[t].won++;
    }
  });

  const targetDifficulty = rating < 1150 ? 'Easy' : rating < 1450 ? 'Medium' : 'Hard';

  const aiResult = await callGeminiJSON(`
You are an AI competitive programming coach creating a personalized training plan.
Player: ${user.username || 'Coder'} | ELO: ${rating} | Wins: ${wins} | Losses: ${losses} | Win Rate: ${winRate}%
Recent Topic Performance: ${JSON.stringify(topicStats)}
Available Problem Topics in Arena: ${JSON.stringify([...new Set(availableProblems.map((p) => `${p.title} (${p.topic}, ${p.difficulty})`))])}

Return strictly valid JSON:
{
  "summary": "2-sentence personalized coaching assessment of their current level and next milestone",
  "recommendedDifficulty": "Easy | Medium | Hard",
  "focusTopics": ["Topic1", "Topic2", "Topic3"],
  "actionableTips": ["specific training tip 1", "specific training tip 2", "specific training tip 3"],
  "recommendedProblemTitles": ["exact problem title 1 from Available Problem Topics", "exact problem title 2"]
}
`);

  // Match problem objects from DB
  const pickProblems = (titles = []) => {
    const matched = availableProblems.filter((p) =>
      titles.some((t) => p.title.toLowerCase() === String(t).toLowerCase())
    );
    if (matched.length >= 2) return matched.slice(0, 3);
    const byDiff = availableProblems.filter((p) => p.difficulty === targetDifficulty);
    return (byDiff.length ? byDiff : availableProblems).slice(0, 3);
  };

  if (aiResult && aiResult.summary && Array.isArray(aiResult.focusTopics)) {
    return {
      summary: aiResult.summary,
      recommendedDifficulty: aiResult.recommendedDifficulty || targetDifficulty,
      focusTopics: aiResult.focusTopics.slice(0, 3),
      actionableTips: Array.isArray(aiResult.actionableTips) ? aiResult.actionableTips.slice(0, 3) : [],
      recommendedProblems: pickProblems(aiResult.recommendedProblemTitles),
      aiPowered: true,
    };
  }

  // Smart heuristic fallback
  const weakTopics = Object.entries(topicStats)
    .filter(([, s]) => s.won / s.played < 0.5)
    .map(([t]) => t);

  const defaultTopics = weakTopics.length > 0
    ? weakTopics.slice(0, 3)
    : rating < 1200
      ? ['Arrays', 'Strings', 'Binary Search']
      : ['DP', 'Graph', 'Greedy'];

  const summary = totalGames === 0
    ? `Welcome to the arena! Start with ${targetDifficulty} problems against AlphaCode_AI to calibrate your speed and build an early ELO streak.`
    : `At ${rating} ELO (${winRate}% win rate across ${totalGames} matches), focusing on ${defaultTopics[0]} and ${targetDifficulty} problems will give you the fastest rating gain.`;

  return {
    summary,
    recommendedDifficulty: targetDifficulty,
    focusTopics: defaultTopics,
    actionableTips: [
      `Practice ${targetDifficulty} ${defaultTopics[0]} problems in Solo vs AI Bot mode to sharpen pattern recognition.`,
      'Before coding, write down time complexity and check N constraints (N ≤ 10^5 requires O(N) or O(N log N)).',
      'Use the AI Coach tab immediately after any Wrong Answer to catch edge cases early.',
    ],
    recommendedProblems: pickProblems([]),
    aiPowered: false,
  };
};

const getTopicPivotAdvice = (topic = 'General', isTLE = false) => {
  const map = {
    Arrays: isTLE
      ? 'Replace nested loops with a Hash Map, Prefix Sum array, or Two-Pointer scan to bring complexity down to O(N) or O(N log N).'
      : 'Check array index boundaries, duplicate elements, and whether sorting or a Hash Map simplifies tracking seen values.',
    Strings: isTLE
      ? 'Avoid building strings with += inside loops; use a character array, Sliding Window, or frequency map.'
      : 'Watch for case sensitivity, empty strings, and off-by-one substring slicing.',
    'Binary Search': isTLE
      ? 'Use binary search (mid = left + Math.floor((right - left) / 2)) instead of linear scanning to achieve O(log N).'
      : 'Check your loop condition (left <= right vs left < right) and ensure you update left = mid + 1 / right = mid - 1 to avoid infinite loops.',
    DP: isTLE
      ? 'Memoize overlapping subproblems or convert recursion to bottom-up tabulation to avoid exponential O(2^N) calls.'
      : 'Verify your DP base cases (dp[0]) and state transition order so subproblems are solved before they are read.',
    Graph: isTLE
      ? 'Ensure you mark nodes as visited BEFORE pushing them into the BFS/DFS queue to avoid revisiting nodes.'
      : 'Check for disconnected components, cycles, and 0-indexed vs 1-indexed vertex IDs.',
    Greedy: isTLE
      ? 'Sort the input once in O(N log N) and make a single linear pass instead of repeatedly scanning for the min/max.'
      : 'Test whether your greedy choice holds on counterexamples—sometimes sorting by end time or ratio is required.',
  };

  return (
    map[topic] ||
    (isTLE
      ? 'Your current approach is doing redundant work. Consider caching lookups in a Hash Map/Set or sorting first for an O(N log N) pass.'
      : 'Re-read the constraints and trace your algorithm on a small custom test case with negative numbers, zeros, or duplicates.')
  );
};

const getOptimalTemplate = (language, title, difficulty, topic) => {
  const lang = (language || 'cpp').toLowerCase();

  if (lang === 'cpp') {
    return `// Optimal Solution - ${title} (${difficulty})
// Topic: ${topic} | Time: O(N) | Space: O(1)

#include <bits/stdc++.h>
using namespace std;

void solve() {
    int n;
    if (!(cin >> n)) return;

    vector<int> a(n);
    for (int i = 0; i < n; i++) cin >> a[i];

    // Optimal Single-Pass Logic
    int ans = 0;
    int left = 0, right = n - 1;
    while (left < right) {
        ans = max(ans, min(a[left], a[right]) * (right - left));
        if (a[left] < a[right]) left++;
        else right--;
    }

    cout << ans << "\\n";
}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    solve();
    return 0;
}`;
  }

  if (lang === 'python') {
    return `# Optimal Solution - ${title} (${difficulty})
# Topic: ${topic} | Time: O(N) | Space: O(1)

import sys

def solve():
    input_data = sys.stdin.read().split()
    if not input_data:
        return

    n = int(input_data[0])
    a = list(map(int, input_data[1:n+1]))

    ans = 0
    left, right = 0, n - 1
    while left < right:
        ans = max(ans, min(a[left], a[right]) * (right - left))
        if a[left] < a[right]:
            left += 1
        else:
            right -= 1

    print(ans)

if __name__ == '__main__':
    solve()`;
  }

  return `// Optimal Solution - ${title} (${difficulty})
// Topic: ${topic} | Time: O(N) | Space: O(1)

const fs = require('fs');

function solve() {
  const input = fs.readFileSync(0, 'utf-8').trim().split(/\\s+/);
  if (!input[0]) return;

  const n = parseInt(input[0], 10);
  const a = input.slice(1, n + 1).map(Number);

  let ans = 0;
  let left = 0, right = n - 1;
  while (left < right) {
    ans = Math.max(ans, Math.min(a[left], a[right]) * (right - left));
    if (a[left] < a[right]) left++;
    else right--;
  }

  console.log(ans);
}

solve();`;
};
