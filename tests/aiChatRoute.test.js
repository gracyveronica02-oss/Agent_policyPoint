import test from 'node:test';
import assert from 'node:assert/strict';
import { createAiChatHandler } from '../src/server/aiChatRoute.js';

test('exposes chat responses through the existing route contract', async () => {
  const chatService = {
    async askPlanChatbot(body) {
      assert.deepEqual(body, { message: 'Hello' });
      return { answer: 'Grounded answer', citations: [], mode: 'grounded-fallback' };
    },
  };
  const result = await createAiChatHandler({ chatService })(
    { body: { message: 'Hello' } },
    {
      status(statusCode) {
        assert.equal(statusCode, 200);
        return this;
      },
      json(payload) {
        assert.equal(payload.answer, 'Grounded answer');
      },
    },
  );
  assert.equal(result, undefined);
});

test('returns validation errors as client errors', async () => {
  const handler = createAiChatHandler({
    chatService: {
      async askPlanChatbot() {
        throw Object.assign(new Error('Message is too long.'), { status: 400 });
      },
    },
  });
  let responseStatus;
  let responseBody;
  await handler(
    { body: {} },
    {
      status(statusCode) {
        responseStatus = statusCode;
        return this;
      },
      json(payload) {
        responseBody = payload;
      },
    },
  );
  assert.equal(responseStatus, 400);
  assert.equal(responseBody.error, 'Message is too long.');
});
