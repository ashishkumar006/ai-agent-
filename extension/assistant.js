const BACKEND_URL = 'http://localhost:3000';

const state = {
  conversationHistory: []
};

const ui = {
  query: null,
  researchButton: null,
  clearButton: null,
  composerForm: null,
  reasoningChain: null,
  status: null,
  connectionStatus: null,
  toolsInfoButton: null,
  toolsInfoPanel: null
};

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = String(value ?? '');
  return element.innerHTML;
}

function renderInlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>');
}

function renderMarkdownBlocks(value) {
  const normalized = String(value ?? '').replace(/\r\n/g, '\n').trim();

  if (!normalized) {
    return '<p class="message-paragraph message-empty">(empty response)</p>';
  }

  const blocks = [];
  let paragraphLines = [];
  let listType = null;
  let listItems = [];

  const flushParagraph = () => {
    if (!paragraphLines.length) {
      return;
    }

    blocks.push(`<p class="message-paragraph">${paragraphLines.map(renderInlineMarkdown).join('<br>')}</p>`);
    paragraphLines = [];
  };

  const flushList = () => {
    if (!listItems.length) {
      return;
    }

    const listTag = listType === 'ol' ? 'ol' : 'ul';
    blocks.push(`<${listTag} class="message-list">${listItems.map(item => `<li>${renderInlineMarkdown(item)}</li>`).join('')}</${listTag}>`);
    listItems = [];
    listType = null;
  };

  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }

    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    const orderedMatch = line.match(/^\d+\.\s+(.*)$/);

    if (bulletMatch || orderedMatch) {
      flushParagraph();

      const nextListType = bulletMatch ? 'ul' : 'ol';
      if (listType && listType !== nextListType) {
        flushList();
      }

      listType = nextListType;
      listItems.push((bulletMatch || orderedMatch)[1]);
      continue;
    }

    if (listType) {
      flushList();
    }

    paragraphLines.push(line);
  }

  flushParagraph();
  flushList();

  return blocks.join('') || '<p class="message-paragraph message-empty">(empty response)</p>';
}

function stringifyToolValue(value) {
  if (value === null || value === undefined) {
    return '—';
  }

  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (typeof value === 'number') {
    return String(value);
  }

  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    return `${value.length} item${value.length === 1 ? '' : 's'}`;
  }

  return JSON.stringify(value);
}

function renderToolResult(payload) {
  if (!payload || typeof payload !== 'object') {
    return renderMarkdownBlocks(String(payload ?? ''));
  }

  const summaryFields = [];
  const addField = (label, value) => {
    if (value === undefined) {
      return;
    }

    summaryFields.push(`
      <div class="tool-summary-row">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(stringifyToolValue(value))}</strong>
      </div>
    `);
  };

  addField('Success', payload.success);
  addField('Result', payload.result);
  addField('Expression', payload.expression);
  addField('Symbol', payload.symbol);
  addField('Price', payload.price);
  addField('Change', payload.change);
  addField('Change %', payload.changePercent);
  addField('Topic', payload.keyword);
  addField('Location', payload.latitude !== undefined && payload.longitude !== undefined ? `${payload.latitude}, ${payload.longitude}` : undefined);
  addField('Error', payload.error);

  let extraMarkup = '';

  if (Array.isArray(payload.articles)) {
    const articleMarkup = payload.articles.slice(0, 4).map((article) => {
      const title = escapeHtml(article?.title || 'Untitled');
      const source = escapeHtml(article?.source || '');

      return `
        <li>
          <strong>${title}</strong>
          ${source ? `<span>${source}</span>` : ''}
        </li>
      `;
    }).join('');

    extraMarkup = `
      <div class="tool-headline-label">Top headlines</div>
      <ul class="tool-headline-list">
        ${articleMarkup || '<li><strong>No articles returned.</strong></li>'}
      </ul>
    `;
  }

  const rawPayload = JSON.stringify(payload, null, 2);

  return `
    <div class="tool-summary">
      ${summaryFields.join('')}
      ${extraMarkup}
      <details class="tool-raw">
        <summary>Raw payload</summary>
        <pre>${escapeHtml(rawPayload)}</pre>
      </details>
    </div>
  `;
}

function renderStepContent(kind, content) {
  if (kind === 'tool-result') {
    return renderToolResult(content);
  }

  const text = String(content ?? '');

  if (kind === 'tool-call') {
    // For tool calls, check if content has both readable and raw versions
    if (content && typeof content === 'object' && content.readable && content.raw) {
      return `
        <p class="message-paragraph">${renderInlineMarkdown(content.readable)}</p>
        <details class="tool-raw tool-raw-inline">
          <summary>Raw request</summary>
          <pre>${escapeHtml(content.raw)}</pre>
        </details>
      `;
    }
    return `<p class="message-paragraph">${renderInlineMarkdown(text)}</p>`;
  }

  if (content && typeof content === 'object') {
    return `
      <details class="tool-raw tool-raw-inline">
        <summary>Raw payload</summary>
        <pre>${escapeHtml(JSON.stringify(content, null, 2))}</pre>
      </details>
    `;
  }

  return renderMarkdownBlocks(text);
}

function setStatus(message, tone = 'neutral') {
  if (!ui.status) {
    return;
  }

  ui.status.textContent = message;
  ui.status.dataset.tone = tone;
}

function setConnectionStatus(message, tone = 'pending') {
  if (!ui.connectionStatus) {
    return;
  }

  ui.connectionStatus.textContent = message;
  ui.connectionStatus.className = `status-pill status-${tone}`;
}

function setBusy(isBusy) {
  ui.researchButton.disabled = isBusy;
  ui.clearButton.disabled = isBusy;
  ui.researchButton.textContent = isBusy ? 'Thinking…' : 'Send';
}

function clearPanels() {
  ui.reasoningChain.innerHTML = `
    <div class="welcome-card">
      <div class="welcome-copy">
        <p class="welcome-kicker">Chat-ready workspace</p>
        <h2>Ask like you would in ChatGPT or Gemini.</h2>
        <p>Use live tools for math, weather, stocks, news, and web pages. The conversation stays in context until you clear it.</p>
      </div>
      <div class="prompt-grid">
        <button type="button" class="prompt-chip" data-prompt="What is 15% of 2840?">Calculate a percentage</button>
        <button type="button" class="prompt-chip" data-prompt="What is the current stock price of AAPL?">Check AAPL stock</button>
        <button type="button" class="prompt-chip" data-prompt="Summarize the latest AI news.">Summarize AI news</button>
      </div>
    </div>
  `;
}

function appendStep(kind, title, content, toolName = null) {
  const welcomeCard = ui.reasoningChain.querySelector('.welcome-card');
  if (welcomeCard) {
    welcomeCard.remove();
  }

  const step = document.createElement('article');
  step.className = `reasoning-step step-${kind}`;

  const avatar = kind === 'user'
    ? 'Me'
    : kind === 'tool-call' || kind === 'tool-result'
      ? 'Tool'
      : kind === 'error'
        ? '!'
        : 'AI';

  const toolLabelHtml = toolName ? `<div class="tool-label">${escapeHtml(toolName)}</div>` : '';

  step.innerHTML = `
    <div class="message-avatar">${escapeHtml(avatar)}</div>
    <div class="message-body">
      <div class="message-meta">${escapeHtml(title)}</div>
      <div class="message-bubble">
        <div class="message-content">${renderStepContent(kind, content)}</div>
      </div>
      ${toolLabelHtml}
    </div>
  `;

  ui.reasoningChain.appendChild(step);
  ui.reasoningChain.scrollTop = ui.reasoningChain.scrollHeight;
}

function isLikelyToolRequest(query) {
  return /(calculate|math|percent|weather|temperature|forecast|news|headline|stock|price|scrape|website|web page|current|latest|today|now)/i.test(query);
}

function parseToolCall(responseText) {
  const match = responseText.match(/\[TOOL:\s*(\w+)\s*\|\s*([^\]]+)\]/i);

  if (!match) {
    return null;
  }

  return {
    tool: match[1].toLowerCase(),
    params: match[2].trim(),
    fullMatch: match[0]
  };
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const rawText = await response.text();
  let payload = null;

  if (rawText) {
    try {
      payload = JSON.parse(rawText);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    throw new Error(payload?.error || rawText || `Request failed with status ${response.status}`);
  }

  if (payload && payload.success === false) {
    throw new Error(payload.error || 'Request failed');
  }

  return payload || {};
}

async function logToBackend(role, content) {
  try {
    await requestJson(`${BACKEND_URL}/api/log-conversation`, {
      method: 'POST',
      body: JSON.stringify({
        role,
        content,
        metadata: {
          page: 'assistant',
          timestamp: new Date().toISOString()
        }
      })
    });
  } catch (error) {
    console.warn('Failed to write log entry:', error);
  }
}

async function callGemini(contents) {
  const payload = await requestJson(`${BACKEND_URL}/api/gemini`, {
    method: 'POST',
    body: JSON.stringify({
      contents,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 1024
      }
    })
  });

  return payload.text || '';
}

async function executeTool(toolCall, rawToolRequest) {
  const toolNameDisplay = toolCall.tool.replace(/([A-Z])/g, ' $1').trim().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  
  // Display the human-readable tool request with raw request collapsible
  const toolCallContent = {
    readable: `Using ${toolCall.tool} with ${toolCall.params}`,
    raw: rawToolRequest
  };
  appendStep('tool-call', 'Tool Request', toolCallContent, toolNameDisplay);
  
  // Log the raw tool request to backend
  await logToBackend('tool-request', rawToolRequest);

  const payload = await requestJson(`${BACKEND_URL}/api/execute-tool`, {
    method: 'POST',
    body: JSON.stringify({
      tool: toolCall.tool,
      params: toolCall.params
    })
  });

  // Log the tool response
  await logToBackend('tool-response', JSON.stringify(payload, null, 2));
  
  appendStep('tool-result', 'Tool Result', payload, toolNameDisplay);
  return payload;
}

async function runAgent(query) {
  const trimmedQuery = query.trim();

  if (!trimmedQuery) {
    setStatus('Enter a query before starting.', 'error');
    return;
  }

  setBusy(true);
  setStatus('Sending query to Gemini…', 'pending');

  appendStep('user', 'You', trimmedQuery);
  state.conversationHistory.push({
    role: 'user',
    parts: [{ text: trimmedQuery }]
  });
  ui.query.value = '';
  await logToBackend('user', trimmedQuery);

  try {
    let retriedForTool = false;
    let usedTool = false;

    for (let turn = 1; turn <= 5; turn += 1) {
      setStatus(`Thinking… turn ${turn}`, 'pending');

      const llmResponse = await callGemini(state.conversationHistory);
      const toolCall = parseToolCall(llmResponse);

      state.conversationHistory.push({
        role: 'model',
        parts: [{ text: llmResponse }]
      });

      await logToBackend('model', llmResponse || '');

      if (toolCall) {
        // Extract reasoning before the tool call
        const toolCallIndex = llmResponse.indexOf(toolCall.fullMatch);
        const reasoning = llmResponse.substring(0, toolCallIndex).trim();
        
        // Display reasoning if present
        if (reasoning) {
          appendStep('llm', 'Assistant', reasoning);
        }
      } else {
        appendStep('llm', 'Assistant', llmResponse || '(empty response)');

        if (!usedTool && !retriedForTool && isLikelyToolRequest(trimmedQuery)) {
          retriedForTool = true;
          appendStep('tool-call', 'Tool Reminder', 'The model did not request a tool. Retrying once with a stricter tool instruction.');
          state.conversationHistory.push({
            role: 'user',
            parts: [{ text: 'Respond with exactly one tool call in the form [TOOL: name | params] and do not answer yet.' }]
          });
          await logToBackend('tool', 'Retrying with a stricter tool instruction');
          continue;
        }
        setStatus('Answer ready.', 'success');
        return;
      }

      const toolResult = await executeTool(toolCall, toolCall.fullMatch);
      usedTool = true;
      const followUpMessage = toolResult.success
        ? `Tool "${toolCall.tool}" returned:\n${JSON.stringify(toolResult, null, 2)}\nUse this result to answer the original question.`
        : `Tool "${toolCall.tool}" failed with error: ${toolResult.error}. Try another approach.`;

      state.conversationHistory.push({
        role: 'user',
        parts: [{ text: followUpMessage }]
      });
      await logToBackend('tool', followUpMessage);
    }

    appendStep('error', 'Max Turns Reached', 'The assistant stopped after 5 turns to avoid an infinite loop.');
    setStatus('Stopped after 5 turns.', 'warning');
  } catch (error) {
    appendStep('error', 'Fatal Error', error.message);
    setStatus('Error', 'error');
  } finally {
    setBusy(false);
  }
}

function toggleToolsPanel(forceOpen = null) {
  const shouldOpen = typeof forceOpen === 'boolean'
    ? forceOpen
    : ui.toolsInfoPanel.hidden;

  ui.toolsInfoPanel.hidden = !shouldOpen;
  ui.toolsInfoButton.setAttribute('aria-expanded', String(shouldOpen));
}

async function checkBackendConnection() {
  try {
    const response = await fetch(`${BACKEND_URL}/health`);
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload?.error || 'Backend is unavailable');
    }

    setConnectionStatus('Backend connected', 'connected');
    setStatus('Backend is online and ready.', 'success');
  } catch (error) {
    setConnectionStatus('Backend offline', 'error');
    setStatus('Start the server with npm start before researching.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  ui.query = document.getElementById('query');
  ui.researchButton = document.getElementById('research-btn');
  ui.clearButton = document.getElementById('clear-btn');
  ui.composerForm = document.getElementById('composerForm');
  ui.reasoningChain = document.getElementById('reasoning-chain');
  ui.status = document.getElementById('status');
  ui.connectionStatus = document.getElementById('connectionStatus');
  ui.toolsInfoButton = document.getElementById('toolsInfoButton');
  ui.toolsInfoPanel = document.getElementById('toolsInfoPanel');

  ui.composerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    runAgent(ui.query.value);
  });

  ui.clearButton.addEventListener('click', () => {
    state.conversationHistory = [];
    ui.query.value = '';
    clearPanels();
    setStatus('Cleared.', 'pending');
  });

  ui.query.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      ui.composerForm.requestSubmit();
    }
  });

  ui.reasoningChain.addEventListener('click', (event) => {
    const promptChip = event.target.closest('.prompt-chip');

    if (!promptChip) {
      return;
    }

    const prompt = promptChip.dataset.prompt || '';
    ui.query.value = prompt;
    ui.query.focus();
  });

  ui.toolsInfoButton.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleToolsPanel();
  });

  document.addEventListener('click', (event) => {
    if (ui.toolsInfoPanel.hidden) {
      return;
    }

    if (ui.toolsInfoPanel.contains(event.target) || ui.toolsInfoButton.contains(event.target)) {
      return;
    }

    toggleToolsPanel(false);
  });

  checkBackendConnection();
});
