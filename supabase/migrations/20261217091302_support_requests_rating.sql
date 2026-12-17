ALTER TABLE public.support_requests ADD COLUMN rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5);
