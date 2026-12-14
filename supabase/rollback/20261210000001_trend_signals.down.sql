/*
  Rollback for 20261210000001_trend_signals.sql. Run by hand, only with approval.
  DATA EFFECT: deletes every trend signal (the staff inbox). Trend templates are not affected.
*/
begin;
drop table if exists public.trend_signals;
commit;
