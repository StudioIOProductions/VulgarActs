-- Foul Balls replaced After Dark in the Launch Collection. Anyone who already has the collection gets it too, and keeps After Dark.
INSERT OR IGNORE INTO entitlements (account_id, sku, source, granted_at, expires_at)
  SELECT account_id, 'foulballs', source, granted_at, NULL FROM entitlements WHERE sku = 'patent' AND expires_at IS NULL;
