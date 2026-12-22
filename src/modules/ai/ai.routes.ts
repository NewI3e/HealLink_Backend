import { Router } from 'express';
import { AiController } from './ai.controller.js';

const router = Router();

// Public endpoint: guests and signed-in patients can both use the assistant.
// The LLM key stays on the server; the browser only ever sees triage output.
router.post('/chat', AiController.chat);

export const AiRoutes = router;
