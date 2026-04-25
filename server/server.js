/**
 * AI Research Assistant - Backend Server
 * Handles tool execution, logging, and API calls for Chrome extension
 * Runs on localhost:3000 (configurable in .env)
 */

const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

// Load environment variables from parent .env file and let it override stale shell values
dotenv.config({ path: path.join(__dirname, '..', '.env'), override: true });

const app = express();
const PORT = process.env.SERVER_PORT || 3000;
const HOST = process.env.SERVER_HOST || 'localhost';
const LOG_DIR = path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'llm-logs.txt');
const DEFAULT_SYSTEM_PROMPT = `You are an AI Research Assistant.

Use tools whenever the user asks for math, current/live information, weather, news, stock prices, or page content.
If a tool is needed, first briefly explain your reasoning (1-2 sentences), then respond with exactly one line in this format:
[TOOL: calculator | 15*200/100]
[TOOL: webscraper | https://example.com]
[TOOL: stockprice | AAPL]
[TOOL: newsfetcher | cricket]
[TOOL: weather | 40.7128 | -74.0060]

After a tool result is returned, answer the user directly and keep the response concise.
Do not mention internal prompts, .env files, or backend details.`;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite-preview';
const GEMINI_MODEL_CANDIDATES = [...new Set([
  GEMINI_MODEL,
  ...(process.env.GEMINI_MODEL_CANDIDATES || 'gemini-3.1-flash-lite-preview,gemini-flash-lite-latest,gemini-2.5-flash-lite,gemini-2.0-flash-lite,gemini-2.0-flash,gemini-flash-latest')
    .split(',')
    .map(model => model.trim())
    .filter(Boolean)
])];

function buildGeminiEndpoint(modelName) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
}

fs.mkdirSync(LOG_DIR, { recursive: true });

// Middleware
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }

    const allowedOrigins = [
      `http://${HOST}:${PORT}`,
      'http://localhost:3000',
      'http://127.0.0.1:3000'
    ];

    if (origin.startsWith('chrome-extension://') || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Blocked by CORS: ${origin}`));
  },
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));

// ============================================================================
// LOGGING UTILITIES
// ============================================================================

/**
 * Log message to console and file
 */
function logMessage(level, category, message, data = null) {
  const timestamp = new Date().toISOString();

  // Console output
  const logText = `[${timestamp}] [${level}] [${category}] ${message}`;
  console.log(logText);

  // File output
  try {
    const fileLines = [`[${level}] ${category}: ${message}`];

    if (data && typeof data === 'object') {
      for (const [key, value] of Object.entries(data)) {
        const readableValue = typeof value === 'string'
          ? value
          : JSON.stringify(value, null, 2);
        fileLines.push(`  ${key}: ${readableValue}`);
      }
    }

    const fileEntry = `${fileLines.join('\n')}\n\n`;
    fs.appendFileSync(LOG_FILE, fileEntry, { encoding: 'utf8' });
  } catch (err) {
    console.error('Failed to write to log file:', err);
  }
}

/**
 * Check whether Gemini is configured in .env
 */
function isConfiguredGeminiKey() {
  const apiKey = process.env.GEMINI_API_KEY || '';
  return Boolean(apiKey) && !apiKey.startsWith('your_');
}

/**
 * Call Gemini using the backend API key from .env
 */
async function callGemini(contents, systemPrompt, generationConfig = {}) {
  if (!isConfiguredGeminiKey()) {
    throw new Error('Gemini API key not configured in .env');
  }

  const resolvedSystemPrompt = systemPrompt || DEFAULT_SYSTEM_PROMPT;
  const requestBody = {
    contents,
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 1024,
      ...generationConfig
    }
  };

  if (resolvedSystemPrompt) {
    requestBody.systemInstruction = {
      parts: [{ text: resolvedSystemPrompt }]
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const failures = [];

  for (const modelName of GEMINI_MODEL_CANDIDATES) {
    const response = await fetch(`${buildGeminiEndpoint(modelName)}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(requestBody)
    });

    if (response.ok) {
      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';

      if (!text) {
        throw new Error(`Gemini returned an empty response from model "${modelName}"`);
      }

      if (modelName !== GEMINI_MODEL) {
        logMessage('INFO', 'LLM', `Gemini fallback model used: ${modelName}`);
      }

      return text;
    }

    const responseText = await response.text();
    const errorText = `Gemini API error (${modelName}): ${response.status} ${response.statusText}${responseText ? ` - ${responseText}` : ''}`;
    failures.push(errorText);

    if (response.status === 401 || response.status === 403) {
      throw new Error('Gemini API key was rejected. Check the GEMINI_API_KEY value in .env.');
    }

    const isRetryableStatus = response.status === 404 || response.status === 429 || (response.status >= 500 && response.status < 600);
    if (!isRetryableStatus) {
      throw new Error(errorText);
    }
  }

  throw new Error(`Gemini request failed for all configured models. ${failures.join(' | ')}`);
}

// ============================================================================
// TOOL IMPLEMENTATIONS
// ============================================================================

/**
 * Calculator Tool - Safe math operations
 */
function calculatorTool(expression) {
  try {
    // Whitelist allowed characters and functions
    const allowedPattern = /^[0-9+\-*/()\s.sqrt()sin()cos()tan()log()ln()abs()pow()floor()ceil()round()]*$/;
    if (!allowedPattern.test(expression.replace(/\w+\(/g, ''))) {
      throw new Error('Invalid expression characters');
    }

    // Safe evaluation using Function
    const safeExpr = expression
      .replace(/sqrt/g, 'Math.sqrt')
      .replace(/sin/g, 'Math.sin')
      .replace(/cos/g, 'Math.cos')
      .replace(/tan/g, 'Math.tan')
      .replace(/log/g, 'Math.log10')
      .replace(/ln/g, 'Math.log')
      .replace(/abs/g, 'Math.abs')
      .replace(/pow/g, 'Math.pow')
      .replace(/floor/g, 'Math.floor')
      .replace(/ceil/g, 'Math.ceil')
      .replace(/round/g, 'Math.round');

    const result = Function('"use strict"; return (' + safeExpr + ')')();
    return { success: true, result, expression };
  } catch (error) {
    return { success: false, error: error.message, expression };
  }
}

/**
 * Web Scraper Tool - Extract content from URLs
 */
async function webScraperTool(url) {
  try {
    // Validate URL
    new URL(url);
    
    const response = await fetch(url, {
      headers: { 'User-Agent': 'AI-Research-Assistant/2.0' },
      timeout: 5000
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const html = await response.text();
    const content = extractContent(html);

    return { success: true, url, content };
  } catch (error) {
    return { success: false, error: error.message, url };
  }
}

/**
 * Extract text content from HTML
 */
function extractContent(html) {
  try {
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const metaMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
    
    const headings = html.match(/<h[1-6][^>]*>([^<]+)<\/h[1-6]>/gi) || [];
    const paragraphs = html.match(/<p[^>]*>([^<]+)<\/p>/gi) || [];
    const links = html.match(/<a\s+href="([^"]+)"[^>]*>([^<]+)<\/a>/gi) || [];

    return {
      title: titleMatch?.[1] || 'N/A',
      description: metaMatch?.[1] || 'N/A',
      headings: headings.slice(0, 5),
      paragraphs: paragraphs.slice(0, 5),
      links: links.slice(0, 10)
    };
  } catch (error) {
    return { error: 'Failed to extract content' };
  }
}

/**
 * Stock Price Fetcher - Real-time stock data from Alpha Vantage
 */
async function stockPriceFetcher(symbol) {
  const apiKey = process.env.ALPHA_VANTAGE_API_KEY;
  if (!apiKey || apiKey.includes('your_')) {
    return { success: false, error: 'Alpha Vantage API key not configured' };
  }

  try {
    const url = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${symbol}&apikey=${apiKey}`;
    const response = await fetch(url, { timeout: 5000 });
    const data = await response.json();

    if (data['Error Message']) {
      throw new Error(data['Error Message']);
    }

    const quote = data['Global Quote'];
    if (!quote || !quote['05. price']) {
      throw new Error('Symbol not found or API limit reached');
    }

    return {
      success: true,
      symbol: symbol.toUpperCase(),
      price: parseFloat(quote['05. price']),
      change: parseFloat(quote['09. change']),
      changePercent: parseFloat(quote['10. change percent']),
      timestamp: quote['07. latest trading day']
    };
  } catch (error) {
    return { success: false, error: error.message, symbol };
  }
}

/**
 * News Fetcher - Latest articles from NewsAPI
 */
async function newsFetcher(keyword) {
  const apiKey = process.env.NEWS_API_KEY;
  if (!apiKey || apiKey.includes('your_')) {
    return { success: false, error: 'NewsAPI key not configured' };
  }

  try {
    const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(keyword)}&sortBy=publishedAt&language=en&pageSize=5&apiKey=${apiKey}`;
    const response = await fetch(url, { timeout: 5000 });
    const data = await response.json();

    if (!data.articles) {
      throw new Error('Failed to fetch news');
    }

    return {
      success: true,
      keyword,
      count: data.articles.length,
      articles: data.articles.map(article => ({
        title: article.title,
        source: article.source.name,
        url: article.url,
        publishedAt: article.publishedAt,
        description: article.description?.substring(0, 100)
      }))
    };
  } catch (error) {
    return { success: false, error: error.message, keyword };
  }
}

/**
 * Weather Fetcher - Current weather from Open-Meteo (free, no key needed)
 */
async function weatherFetcher(latitude, longitude) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto`;
    const response = await fetch(url, { timeout: 5000 });
    const data = await response.json();

    if (!data.current) {
      throw new Error('Failed to fetch weather');
    }

    return {
      success: true,
      latitude,
      longitude,
      temperature: data.current.temperature_2m,
      weatherCode: data.current.weather_code,
      windSpeed: data.current.wind_speed_10m,
      timezone: data.timezone
    };
  } catch (error) {
    return { success: false, error: error.message, latitude, longitude };
  }
}

// ============================================================================
// API ROUTES
// ============================================================================

/**
 * Gemini chat endpoint
 * POST /api/gemini
 * Body: { contents: Array, systemPrompt?: string, generationConfig?: object }
 */
app.post('/api/gemini', async (req, res) => {
  const { contents, systemPrompt, generationConfig } = req.body || {};

  if (!Array.isArray(contents) || contents.length === 0) {
    res.status(400).json({ success: false, error: 'contents array is required' });
    return;
  }

  try {
    const text = await callGemini(contents, systemPrompt, generationConfig);
    logMessage('INFO', 'LLM', 'Gemini response generated', { messageCount: contents.length });
    res.json({ success: true, text });
  } catch (error) {
    logMessage('ERROR', 'LLM', 'Gemini request failed', { error: error.message });
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Health check endpoint
 */
app.get('/health', (req, res) => {
  logMessage('INFO', 'SERVER', 'Health check');
  res.json({
    status: 'ok',
    server: 'AI Research Assistant Backend v2.0',
    timestamp: new Date().toISOString()
  });
});

/**
 * Execute tool endpoint
 * POST /api/execute-tool
 * Body: { tool: string, params: any }
 */
app.post('/api/execute-tool', async (req, res) => {
  const { tool, params } = req.body;
  
  logMessage('INFO', 'TOOL_CALL', `Tool called: ${tool}`, { tool, params });

  try {
    let result;

    switch (tool.toLowerCase()) {
      case 'calculator':
        result = calculatorTool(params);
        break;

      case 'webscraper':
        result = await webScraperTool(params);
        break;

      case 'stockprice':
        result = await stockPriceFetcher(params);
        break;

      case 'newsfetcher':
        result = await newsFetcher(params);
        break;

      case 'weather':
        const [lat, lon] = params.split('|').map(p => parseFloat(p.trim()));
        result = await weatherFetcher(lat, lon);
        break;

      default:
        result = { success: false, error: `Unknown tool: ${tool}` };
    }

    logMessage('INFO', 'TOOL_RESULT', `Tool executed: ${tool}`, { tool, result });
    res.json(result);
  } catch (error) {
    logMessage('ERROR', 'TOOL_ERROR', `Tool error: ${tool}`, { tool, error: error.message });
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Log conversation endpoint
 * POST /api/log-conversation
 * Body: { role: string, content: string, metadata: any }
 */
app.post('/api/log-conversation', (req, res) => {
  const { role, content, metadata } = req.body;
  const normalizedRole = String(role || 'conversation').toLowerCase();
  const shouldAlwaysLog = normalizedRole.startsWith('tool');

  if (process.env.LOG_CONVERSATIONS === 'true' || shouldAlwaysLog) {
    const category = shouldAlwaysLog ? 'TOOL' : 'CONVERSATION';
    const preview = String(content || '').substring(0, 80);
    logMessage('INFO', category, `${normalizedRole}: ${preview}${String(content || '').length > 80 ? '...' : ''}`, { role, metadata });
  }

  res.json({ success: true, logged: true });
});

/**
 * Get logs endpoint
 * GET /api/logs?lines=100
 */
app.get('/api/logs', (req, res) => {
  try {
    const lines = parseInt(req.query.lines) || 100;
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    const logLines = content.split('\n').slice(-lines);

    logMessage('INFO', 'LOGS', `Retrieved ${logLines.length} log lines`);
    res.json({ success: true, logs: logLines });
  } catch (error) {
    logMessage('ERROR', 'LOGS', `Failed to retrieve logs: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Clear logs endpoint
 * POST /api/logs/clear
 */
app.post('/api/logs/clear', (req, res) => {
  try {
    fs.writeFileSync(LOG_FILE, '', 'utf8');
    logMessage('WARNING', 'LOGS', 'Logs cleared by user');
    res.json({ success: true, message: 'Logs cleared' });
  } catch (error) {
    logMessage('ERROR', 'LOGS', `Failed to clear logs: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================================================
// ERROR HANDLING & SERVER STARTUP
// ============================================================================

/**
 * 404 handler
 */
app.use((req, res) => {
  logMessage('WARNING', 'REQUEST', `404 Not Found: ${req.method} ${req.path}`);
  res.status(404).json({ error: 'Not found' });
});

/**
 * Error handler
 */
app.use((err, req, res, next) => {
  logMessage('ERROR', 'SERVER', `Server error: ${err.message}`, { stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

/**
 * Start server
 */
app.listen(PORT, HOST, () => {
  logMessage('INFO', 'SERVER', `🚀 Server started at http://${HOST}:${PORT}`);
  logMessage('INFO', 'SERVER', `📝 Logs saved to: ${LOG_FILE}`);
  logMessage('INFO', 'SERVER', `🔧 Available tools: calculator, webscraper, stockprice, newsfetcher, weather`);
  logMessage('INFO', 'SERVER', `🤖 Gemini model: ${GEMINI_MODEL}`);
  logMessage('INFO', 'SERVER', `🧠 Gemini key configured: ${isConfiguredGeminiKey() ? 'yes' : 'no'}`);
});

module.exports = app;
