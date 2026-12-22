ALTER TABLE collector_users ADD COLUMN currency TEXT CHECK (currency IN ('USD', 'JPY', 'EUR', 'UAH'));
