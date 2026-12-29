ALTER TABLE live_production
  ADD COLUMN ng_counts_by_type JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT live_ng_counts_object CHECK (jsonb_typeof(ng_counts_by_type) = 'object');
