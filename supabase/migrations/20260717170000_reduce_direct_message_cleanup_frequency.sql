-- Messages remain available for at most 24 hours. Running cleanup hourly
-- reduces database wakeups by ~98% while keeping worst-case ciphertext
-- retention below 25 hours.
select cron.alter_job(
  job_id := (
    select jobid
    from cron.job
    where jobname = 'delete-expired-direct-messages'
  ),
  schedule := '17 * * * *'
);
