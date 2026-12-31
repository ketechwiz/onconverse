-- Let each account choose whether a new chat opens in voice or typing mode.
alter table public.profiles
  add column if not exists default_chat_mode text not null default 'type'
  check (default_chat_mode in ('voice', 'type'));
