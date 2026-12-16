export function createAiChatHandler({ chatService }) {
  if (!chatService || typeof chatService.askPlanChatbot !== 'function') {
    throw new TypeError('createAiChatHandler requires a plan chat service.');
  }

  return async function aiChatHandler(req, res, next) {
    try {
      const result = await chatService.askPlanChatbot(req.body ?? {});
      res.status(200).json(result);
    } catch (error) {
      if (error.status === 400) {
        res.status(400).json({ error: error.message });
        return;
      }
      if (typeof next === 'function') {
        next(error);
        return;
      }
      res.status(500).json({ error: 'The plan assistant could not complete this request.' });
    }
  };
}
