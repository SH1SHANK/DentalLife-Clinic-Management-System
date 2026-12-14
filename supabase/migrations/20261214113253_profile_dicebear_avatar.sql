-- Allow DiceBear seed references alongside uploaded profile photos.
-- avatar_url either stays null, points at an owned storage object
-- ({staff_id}/{uuid}.jpg|png|webp), or holds a bounded-collection seed
-- reference (dicebear:dl-avatar-NN) persisted instead of SVG bytes.
alter table public.staff drop constraint staff_avatar_owner;
alter table public.staff add constraint staff_avatar_owner check (
  avatar_url is null
  or avatar_url ~ ('^' || (id)::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp)$'::text)
  or avatar_url ~ '^dicebear:dl-avatar-[0-9]{2}$'::text
);
