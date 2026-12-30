-- A memory keeps its template the way it was when it was chosen, and its owner decides whether the
-- engraving of the ring is shown on it (docs/plans/active/after-sales-v3.md, section 6).
ALTER TABLE memory.memories
  ADD COLUMN IF NOT EXISTS template_copy JSONB,
  ADD COLUMN IF NOT EXISTS show_signature BOOLEAN NOT NULL DEFAULT false;

UPDATE memory.memories m
SET template_copy = t.config || jsonb_build_object('name', t.name)
FROM memory.memory_templates t
WHERE t.id = m.memory_template_id AND m.template_copy IS NULL;

ALTER TABLE memory.memories DROP CONSTRAINT IF EXISTS memories_template_copy_ck;
ALTER TABLE memory.memories ADD CONSTRAINT memories_template_copy_ck CHECK (
  (memory_template_id IS NULL) = (template_copy IS NULL)
  AND (template_copy IS NULL OR coalesce(jsonb_typeof(template_copy->'slots'), '') = 'array'));
