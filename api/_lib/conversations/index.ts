import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import {
  createConversationHandler,
  deleteAllConversationsHandler,
  deleteConversationHandler,
  getConversationHandler,
  listConversationsHandler,
  listMessagesHandler,
  renameConversationHandler,
} from './conversations.js';

/** Saved Girl AI conversations, mounted at /api/conversations. */
export function conversationsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listConversationsHandler);
  router.post('/', createConversationHandler);
  router.delete('/', deleteAllConversationsHandler);
  router.get('/:id/messages', listMessagesHandler);
  router.get('/:id', getConversationHandler);
  router.patch('/:id', renameConversationHandler);
  router.delete('/:id', deleteConversationHandler);
  return router;
}
