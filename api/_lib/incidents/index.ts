import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import {
  attachmentUrlHandler,
  deleteAttachmentHandler,
  downloadAttachmentHandler,
  listAttachmentsHandler,
  signedFileHandler,
  uploadAttachmentHandler,
} from './attachments.js';
import {
  createIncidentHandler,
  deleteIncidentHandler,
  getIncidentHandler,
  listIncidentsHandler,
  updateIncidentHandler,
} from './incidents.js';

/** Incident_Record and attachment routes, mounted at /api/incidents. */
export function incidentsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listIncidentsHandler);
  router.post('/', createIncidentHandler);
  router.post('/:id/attachments', uploadAttachmentHandler);
  router.get('/:id/attachments', listAttachmentsHandler);
  router.get('/:id/attachments/:attId/url', attachmentUrlHandler);
  router.get('/:id/attachments/:attId/file', signedFileHandler);
  router.get('/:id/attachments/:attId', downloadAttachmentHandler);
  router.delete('/:id/attachments/:attId', deleteAttachmentHandler);
  router.get('/:id', getIncidentHandler);
  router.patch('/:id', updateIncidentHandler);
  router.delete('/:id', deleteIncidentHandler);
  return router;
}
