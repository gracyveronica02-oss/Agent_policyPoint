import 'dotenv/config';
import express from 'express';
import { readFile } from 'node:fs/promises';
import { createPlanChatService } from '../src/ai/answerEngine.js';
import { createAiChatHandler } from '../src/server/aiChatRoute.js';

const port = Number(process.env.PORT ?? 5000);
const app = express();
const knowledgeBase = {
  products: JSON.parse(await readFile(new URL('../src/ai/knowledge-base/products.json', import.meta.url), 'utf8')),
  glossary: await readFile(new URL('../src/ai/knowledge-base/glossary.md', import.meta.url), 'utf8'),
  assistantData: JSON.parse(await readFile(new URL('../src/ai/knowledge-base/assistant-data.json', import.meta.url), 'utf8')),
};
const chatService = createPlanChatService({
  apiKey: process.env.GEMINI_API_KEY ?? '',
  model: process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite',
  fallbackModels: ['gemini-3-flash-preview', 'gemini-flash-lite-latest'],
  knowledgeBase,
  onProviderError: (error) => console.error(`[assistant] ${error.message}`),
});

app.disable('x-powered-by');
app.use(express.json({ limit: '12kb' }));
app.get('/api/ai/status', (_req, res) => {
  res.json({
    mode: process.env.GEMINI_API_KEY ? 'gemini' : 'grounded-fallback',
    model: process.env.GEMINI_API_KEY ? process.env.GEMINI_MODEL ?? 'gemini-3.1-flash-lite' : null,
  });
});
app.post('/api/ai/chat', createAiChatHandler({ chatService }));
app.use((error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: 'The request is too large.' });
    return;
  }
  console.error(`[api] ${error?.message ?? 'Unexpected request error.'}`);
  res.status(500).json({ error: 'The assistant service could not complete this request.' });
});

app.listen(port, '127.0.0.1', () => {
  console.info(`PolicyPoint assistant API listening on http://127.0.0.1:${port}`);
  if (!process.env.GEMINI_API_KEY) {
    console.info('Gemini is disabled; source-grounded sample answers are available.');
  }
});
