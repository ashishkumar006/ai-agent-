# AI Research Assistant

A Chrome extension + Node.js backend for an AI-powered research assistant that integrates with Google's Gemini API and executes multiple tools to answer questions with real-time data.

## Features

- **Multi-Tool Integration**: Execute 5 different tools for comprehensive research
  - **Calculator**: Exact mathematical calculations
  - **Web Scraper**: Live page content retrieval
  - **Stock Price**: Real-time market data
  - **News Fetcher**: Current headlines and news
  - **Weather**: Live weather conditions

- **Agentic Reasoning**: Multi-turn conversations with tool orchestration
  - LLM reasoning before tool calls
  - Raw tool requests and responses visible
  - Full transparency into the decision process

- **Chat-Like Interface**: Modern, clean UI inspired by ChatGPT/Gemini
  - Stream-based message display
  - Collapsible raw payloads
  - Tool labels for quick identification
  - Real-time connection status

- **Comprehensive Logging**: Detailed logs of all operations
  - Human-readable format (no unnecessary timestamps in file)
  - Tool requests and responses captured
  - LLM reasoning and responses logged
  - Easy debugging and audit trail

## Prerequisites

- Node.js (v18 or higher)
- Chrome browser
- Google Gemini API key

## Installation

### 1. Clone or Extract the Project

```bash
cd assignment\ 3
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a `.env` file in the project root:

```env
GEMINI_API_KEY=your_actual_api_key_here
SERVER_PORT=3000
SERVER_HOST=localhost
LOG_CONVERSATIONS=false
GEMINI_MODEL=gemini-3.1-flash-lite-preview
```

**Note**: Replace `your_actual_api_key_here` with your actual Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 4. Load the Extension in Chrome

1. Open Chrome and go to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top-right corner)
3. Click "Load unpacked"
4. Select the `extension/` folder from this project
5. The extension should now appear in your Chrome toolbar

## Usage

### Starting the Backend Server

```bash
npm start
```

The server will start on `http://localhost:3000` and display:
- Server startup status
- Available tools
- Gemini model information
- Log file location

### Using the Extension

1. Click the extension icon in Chrome toolbar
2. The AI Research Assistant page opens in a new tab
3. Type your question or click a sample prompt
4. The assistant will:
   - Show its reasoning
   - Call appropriate tools if needed
   - Display tool requests and responses
   - Provide the final answer

### Example Queries

- "What is 30% of 1200?" → Uses Calculator
- "What is the current stock price of AAPL?" → Uses Stock Price
- "Summarize the latest AI news." → Uses News Fetcher
- "Summarize the content from https://example.com" → Uses Web Scraper
- "What's the weather in New York?" → Uses Weather

## Project Structure

```
assignment 3/
├── extension/                 # Chrome extension files
│   ├── manifest.json         # Extension configuration
│   ├── assistant.html        # Main chat interface
│   ├── assistant.css         # Chat UI styles
│   ├── assistant.js          # Chat logic & rendering
│   ├── popup.html            # Popup launcher
│   ├── popup.js              # Popup logic
│   ├── background.js         # Service worker (opens assistant)
├── server/
│   └── server.js             # Node.js backend server
├── logs/
│   └── llm-logs.txt          # Persistent logs of all operations
├── package.json              # npm dependencies
├── .env                       # Environment variables (not in git)
├── .gitignore                # Git ignore rules
└── README.md                 # This file
```

## API Endpoints

### POST /api/gemini
Call Gemini with conversation history
- Body: `{ contents: [], generationConfig: {} }`
- Returns: `{ text: "..." }`

### POST /api/execute-tool
Execute a specific tool
- Body: `{ tool: "calculator", params: "15*200/100" }`
- Returns: `{ success: true, result: "..." }`

### POST /api/log-conversation
Log a conversation entry
- Body: `{ role: "user|model|tool", content: "...", metadata: {} }`
- Returns: `{ success: true, logged: true }`

### GET /api/logs
Retrieve logs
- Query params: `?lines=100`
- Returns: `{ success: true, logs: [] }`

### GET /health
Health check
- Returns: `{ status: "ok" }`

## Logging

Logs are saved to `logs/llm-logs.txt` in a human-readable format:

```
[INFO] CONVERSATION: user: What is 30% of 1200?
  role: user
  metadata: { page: "assistant", timestamp: "..." }

[INFO] CONVERSATION: model: To calculate 30% of 1200, I will multiply...
  role: model
  metadata: { page: "assistant", timestamp: "..." }

[INFO] TOOL: tool-request: [TOOL: calculator | 1200 * 0.30]
  role: tool-request
  metadata: { page: "assistant", timestamp: "..." }

[INFO] TOOL: tool-response: { "success": true, "result": 360, ... }
  role: tool-response
  metadata: { page: "assistant", timestamp: "..." }
```

## Troubleshooting

### Port 3000 Already in Use
```bash
# Kill the existing process
Get-Process -Name node | Stop-Process -Force
npm start
```

### Extension Not Showing
1. Check that Developer mode is enabled at `chrome://extensions/`
2. Verify the `manifest.json` is valid
3. Try reloading the extension (refresh button)

### Backend Connection Failed
1. Ensure the server is running (`npm start`)
2. Check that port 3000 is not blocked by firewall
3. Verify the browser is on `localhost:3000`

### No Tool Execution
1. Check API key is set in `.env`
2. Verify Gemini API is accessible
3. Check backend logs in terminal for errors
4. Try a simpler query first (e.g., "What is 2+2?")

## Configuration

### System Prompt
Edit the `DEFAULT_SYSTEM_PROMPT` in `server/server.js` to customize assistant behavior:

```javascript
const DEFAULT_SYSTEM_PROMPT = `You are an AI Research Assistant.
Use tools whenever the user asks for math, current/live information...`
```

### Gemini Model
Change the model in `.env`:
```env
GEMINI_MODEL=gemini-3.1-flash-lite-preview
```

### Logging Level
Enable conversation logging in `.env`:
```env
LOG_CONVERSATIONS=true
```

## Development

### File Organization

- **Frontend** (`extension/`): Chrome extension UI and logic
- **Backend** (`server/`): Node.js server with Gemini integration
- **Logging** (`logs/`): Persistent operation logs

### Adding New Tools

1. Implement the tool in `server/server.js` (in the `/api/execute-tool` endpoint)
2. Add tool name to the system prompt
3. Add example prompt to `extension/assistant.html`
4. Update the tools list in `extension/popup.html`

### Modifying UI

Edit `extension/assistant.css` for styling and `extension/assistant.html` for structure.

## Git Workflow

The `.gitignore` file excludes:
- `node_modules/` (dependencies)
- `.env` (sensitive API keys)
- `docs/` (documentation)
- `logs/` (operation logs)

To push to git:
```bash
git add .
git commit -m "Your message"
git push origin master
```

## Performance Notes

- Max output tokens per response: 1024
- Temperature: 0.2 (deterministic)
- Max conversation turns: 5
- Tool execution timeout: Standard fetch timeout

## Security

- API keys stored in `.env` (not committed)
- CORS configured for localhost only
- Chrome extension restricted to specific origins
- No sensitive data logged to file

## License

Private project

## Support

For issues or questions, check:
1. Backend console output
2. `logs/llm-logs.txt`
3. Chrome DevTools (F12) for extension errors
4. `.env` configuration
