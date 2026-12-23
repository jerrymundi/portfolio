-- NSE weekday holidays, from 25 Dec 2026 to the end of 2027. Safe to run more than once.
insert into public.holidays values
  ('2026-12-25'),
  ('2027-01-26'),
  ('2027-03-10'),
  ('2027-03-22'),
  ('2027-03-26'),
  ('2027-04-14'),
  ('2027-04-15'),
  ('2027-04-19'),
  ('2027-05-17'),
  ('2027-06-16'),
  ('2027-10-29')
on conflict do nothing;
