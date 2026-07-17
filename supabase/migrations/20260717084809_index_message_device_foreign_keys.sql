-- Cover the device foreign keys used during message decryption and cascades.
create index direct_messages_sender_device_idx
  on public.direct_messages (sender_device_id);
create index direct_messages_recipient_device_idx
  on public.direct_messages (recipient_device_id);
