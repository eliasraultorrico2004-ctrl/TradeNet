-- Bound the stored body itself, including whitespace, for direct Data API calls.
alter table public.messages add constraint messages_body_content
  check (char_length(body) between 1 and 2000 and body ~ '[^[:space:]]');
