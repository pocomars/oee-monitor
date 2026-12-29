ALTER TABLE live_production
  DROP CONSTRAINT live_status_valid,
  ADD CONSTRAINT live_status_valid CHECK (machine_status IN ('Running', 'Stop', 'Setup', 'Selesai'));
