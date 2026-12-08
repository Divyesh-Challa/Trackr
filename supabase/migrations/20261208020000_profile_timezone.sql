-- The user's IANA timezone, captured from their browser, so server-side callers (MCP, the
-- extension's receipts) can stamp dates in the user's local time. Null means America/Toronto.
alter table public.profiles
  add column timezone text check (char_length(timezone) between 1 and 64);
