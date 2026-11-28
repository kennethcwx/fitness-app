-- Garmin's summarized exercise sets give a set count and total volume per exercise.
alter table lift_sets add column if not exists sets int;
alter table lift_sets add column if not exists volume_kg numeric;
