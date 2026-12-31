-- The system gives out new rings by itself, as it does repairs. A ring that is made again still needs a Manager.
ALTER TABLE production.work_orders
  DROP CONSTRAINT work_orders_assigned_ck,
  ADD CONSTRAINT work_orders_assigned_ck CHECK (assigned_by_user_id IS NOT NULL OR work_type <> 'REWORK');
