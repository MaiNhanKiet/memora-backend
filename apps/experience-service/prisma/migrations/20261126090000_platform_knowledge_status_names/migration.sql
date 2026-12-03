-- D-AI-03 (decided 2026-11-26): knowledge document statuses use the API names in the database.
--   status:           OBSOLETE   -> SUPERSEDED
--   ingestion_status: PROCESSING -> INDEXING
-- Prisma does not model CHECK constraints, so schema.prisma is unchanged.
-- Re-runnable: constraints are dropped with IF EXISTS and the updates only touch old values.

ALTER TABLE platform.lightrag_knowledge_documents
  DROP CONSTRAINT IF EXISTS platform_lightrag_knowledge_documents_ca45e10a_ck;
ALTER TABLE platform.lightrag_knowledge_documents
  DROP CONSTRAINT IF EXISTS platform_lightrag_knowledge_documents_02ed286e_ck;

UPDATE platform.lightrag_knowledge_documents SET status = 'SUPERSEDED' WHERE status = 'OBSOLETE';
UPDATE platform.lightrag_knowledge_documents SET ingestion_status = 'INDEXING' WHERE ingestion_status = 'PROCESSING';

ALTER TABLE platform.lightrag_knowledge_documents
  ADD CONSTRAINT platform_lightrag_knowledge_documents_ca45e10a_ck
  CHECK (status IN ('DRAFT','ACTIVE','INACTIVE','SUPERSEDED'));
ALTER TABLE platform.lightrag_knowledge_documents
  ADD CONSTRAINT platform_lightrag_knowledge_documents_02ed286e_ck
  CHECK (ingestion_status IN ('NOT_STARTED','QUEUED','INDEXING','INDEXED','FAILED','REMOVING','REMOVED'));
