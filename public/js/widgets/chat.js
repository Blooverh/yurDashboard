import { setHidden } from '../dom.js';

const chatSummary = document.getElementById('chat-summary');
const chatNew = document.getElementById('chat-new');
const chatClearAll = document.getElementById('chat-clear-all');
const chatConversations = document.getElementById('chat-conversations');
const chatModel = document.getElementById('chat-model');
const chatModelsRefresh = document.getElementById('chat-models-refresh');
const chatMessages = document.getElementById('chat-messages');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const chatError = document.getElementById('chat-error');

// Everything here lives in memory only — no localStorage, sessionStorage, or server-side transcript.
let conversations = [];
let activeId = null;
let models = [];
let selectedModel = '';
let streaming = false;

function createSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ses_${crypto.randomUUID()}`;
  }
  return `ses_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getActiveConversation() {
  return conversations.find((conversation) => conversation.id === activeId) ?? null;
}

function showError(message) {
  if (message) {
    chatError.textContent = message;
    setHidden(chatError, false);
  } else {
    chatError.textContent = '';
    setHidden(chatError, true);
  }
}

function autoResizeInput() {
  chatInput.style.height = 'auto';
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 96)}px`;
}

function updateComposer() {
  const hasModel = Boolean(selectedModel) && models.length > 0;
  const hasText = chatInput.value.trim().length > 0;
  chatInput.disabled = streaming || !hasModel;
  chatSend.disabled = streaming || !hasModel || !hasText;
  chatModel.disabled = streaming || models.length === 0;
  chatModelsRefresh.disabled = streaming;
  chatNew.disabled = streaming;
  chatClearAll.disabled = streaming || conversations.length === 0;
}

function renderConversations() {
  chatConversations.replaceChildren();

  if (!conversations.length) {
    const empty = document.createElement('li');
    empty.className = 'chat-sidebar-empty';
    empty.textContent = 'No conversations yet';
    chatConversations.append(empty);
    return;
  }

  for (const conversation of conversations) {
    const item = document.createElement('li');
    item.className = 'chat-conversation';
    if (conversation.id === activeId) item.classList.add('is-active');

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'chat-conversation-title';
    select.textContent = conversation.title || 'New chat';
    select.title = conversation.title || 'New chat';
    select.disabled = streaming;
    select.addEventListener('click', () => {
      if (streaming || activeId === conversation.id) return;
      activeId = conversation.id;
      showError('');
      renderConversations();
      renderMessages();
      updateComposer();
      chatInput.focus();
    });

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'chat-conversation-delete';
    remove.textContent = '×';
    remove.title = 'Delete conversation';
    remove.setAttribute('aria-label', `Delete conversation ${conversation.title || 'New chat'}`);
    remove.disabled = streaming;
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      if (streaming) return;
      conversations = conversations.filter((entry) => entry.id !== conversation.id);
      if (activeId === conversation.id) activeId = null;
      showError('');
      renderConversations();
      renderMessages();
      updateComposer();
    });

    item.append(select, remove);
    chatConversations.append(item);
  }
}

function renderMessages() {
  chatMessages.replaceChildren();
  const conversation = getActiveConversation();

  if (!conversation || !conversation.messages.length) {
    const empty = document.createElement('p');
    empty.className = 'muted chat-empty';
    empty.textContent = 'Start a temporary chat. Messages stay in this browser tab only.';
    chatMessages.append(empty);
    return;
  }

  for (const message of conversation.messages) {
    const bubble = document.createElement('div');
    bubble.className = `chat-message is-${message.role}`;
    bubble.textContent = message.content;
    chatMessages.append(bubble);
  }
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function loadModels(force = false) {
  chatModelsRefresh.disabled = true;

  try {
    const response = await fetch(`/api/integrations/opencode/chat/models${force ? '?refresh=1' : ''}`);
    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (response.status === 503 && payload.code === 'NOT_CONFIGURED') {
        throw new Error('Add OPENCODE_API_KEY to .env to use OpenCode Go chat.');
      }
      throw new Error(payload.error ?? `Could not load Go models (HTTP ${response.status})`);
    }

    const list = Array.isArray(payload.models) ? payload.models : [];
    if (!list.length) {
      throw new Error('No OpenCode Go chat models are available for this key.');
    }

    models = list;
    chatModel.replaceChildren();
    for (const model of models) {
      const option = document.createElement('option');
      option.value = model.id;
      option.textContent = model.name;
      chatModel.append(option);
    }

    if (!selectedModel || !models.some((model) => model.id === selectedModel)) {
      selectedModel = models.some((model) => model.id === 'deepseek-v4.1-flash')
        ? 'deepseek-v4.1-flash'
        : models[0].id;
    }
    chatModel.value = selectedModel;
    chatSummary.textContent = `Temporary · ${models.length} Go models`;
    showError('');
  } catch (error) {
    models = [];
    selectedModel = '';
    chatModel.replaceChildren();
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Models unavailable';
    chatModel.append(option);
    chatSummary.textContent = 'Temporary · not saved';
    showError(error.message);
  } finally {
    chatModelsRefresh.disabled = false;
    updateComposer();
  }
}

async function sendMessage() {
  if (streaming) return;
  const text = chatInput.value.trim();
  if (!text || !selectedModel) return;

  showError('');
  let conversation = getActiveConversation();
  if (!conversation) {
    conversation = { id: createSessionId(), title: '', messages: [] };
    conversations.push(conversation);
    activeId = conversation.id;
  }
  if (!conversation.title) {
    conversation.title = text.replace(/\s+/g, ' ').slice(0, 40) || 'New chat';
  }

  conversation.messages.push({ role: 'user', content: text });
  const requestMessages = conversation.messages.map(({ role, content }) => ({ role, content }));

  chatInput.value = '';
  autoResizeInput();
  streaming = true;
  updateComposer();

  const assistantMessage = { role: 'assistant', content: '' };
  conversation.messages.push(assistantMessage);
  renderConversations();
  renderMessages();

  const assistantBubble = chatMessages.lastElementChild;
  assistantBubble.classList.add('is-streaming');
  let receivedText = false;

  try {
    const response = await fetch('/api/integrations/opencode/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: selectedModel,
        conversationId: conversation.id,
        messages: requestMessages,
      }),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error ?? `Chat request failed (HTTP ${response.status})`);
    }
    if (!response.body) {
      throw new Error('No response stream received.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const consumeEvent = (rawEvent) => {
      const dataLines = rawEvent
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trimStart());
      if (!dataLines.length) return;

      const data = dataLines.join('\n').trim();
      if (!data || data === '[DONE]') return;

      let payload;
      try {
        payload = JSON.parse(data);
      } catch {
        return;
      }

      if (payload?.error) {
        throw new Error(payload.error.message ?? 'Chat stream error');
      }

      const delta = payload?.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta) {
        receivedText = true;
        assistantMessage.content += delta;
        assistantBubble.textContent = assistantMessage.content;
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let match;
      const boundary = /\r?\n\r?\n/;
      while ((match = boundary.exec(buffer))) {
        const rawEvent = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        consumeEvent(rawEvent);
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) consumeEvent(buffer);
  } catch (error) {
    if (!receivedText) {
      const index = conversation.messages.indexOf(assistantMessage);
      if (index !== -1) conversation.messages.splice(index, 1);
    }
    showError(error.message || 'Could not complete the chat request.');
  } finally {
    streaming = false;
    updateComposer();
    renderConversations();
    renderMessages();
    chatInput.focus();
  }
}

chatNew.addEventListener('click', () => {
  if (streaming) return;
  activeId = null;
  showError('');
  renderConversations();
  renderMessages();
  updateComposer();
  chatInput.focus();
});

chatClearAll.addEventListener('click', () => {
  if (streaming) return;
  conversations = [];
  activeId = null;
  showError('');
  renderConversations();
  renderMessages();
  updateComposer();
});

chatModel.addEventListener('change', () => {
  selectedModel = chatModel.value;
});

chatModelsRefresh.addEventListener('click', () => {
  if (!streaming) loadModels(true);
});

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage();
});

chatInput.addEventListener('input', () => {
  autoResizeInput();
  updateComposer();
});

chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    if (!chatSend.disabled) chatForm.requestSubmit();
  }
});

export function initChat() {
  renderConversations();
  renderMessages();
  updateComposer();
  loadModels();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !models.length && !streaming) {
      loadModels();
    }
  });
}
