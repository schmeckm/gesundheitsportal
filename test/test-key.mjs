// Nur für isolierte Testprozesse, vor dem ersten Import der Datenbank laden.
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString('base64');
