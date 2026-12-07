BEGIN;

-- Prevent writes between the duplicate check and index creation.
-- Reads remain available.
LOCK TABLE public.candidates IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  duplicate_groups bigint;
BEGIN
  SELECT count(*)
  INTO duplicate_groups
  FROM (
    SELECT company_id, lower(btrim(email))
    FROM public.candidates
    GROUP BY company_id, lower(btrim(email))
    HAVING count(*) > 1
  ) AS duplicates;

  IF duplicate_groups > 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = format(
        'Cannot create candidates unique email index: found %s duplicate company/email group(s) after trimming spaces and ignoring case. No rows were changed.',
        duplicate_groups
      ),
      HINT = 'Review and resolve the duplicate candidates explicitly, then rerun this migration.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX candidates_company_normalized_email_uidx
  ON public.candidates (company_id, lower(btrim(email)));

COMMIT;