ALTER TABLE "User"
ADD COLUMN "username" VARCHAR(32),
ADD COLUMN "recoveryPinHash" VARCHAR(255);

UPDATE "User"
SET "username" = CASE
  WHEN "email" = 'admin@gardavolt.id' THEN 'admin'
  WHEN "email" = 'building-admin@gardavolt.id' THEN 'admin_hq'
  WHEN "email" = 'operator@gardavolt.id' THEN 'operator_hq'
  ELSE LEFT(
    COALESCE(
      NULLIF(
        REGEXP_REPLACE(
          REGEXP_REPLACE(
            LOWER(SPLIT_PART("email", '@', 1)),
            '[^a-z0-9_]+',
            '_',
            'g'
          ),
          '(^_+|_+$)',
          '',
          'g'
        ),
        ''
      ),
      'user'
    ),
    23
  ) || '_' || SUBSTRING(MD5("id"), 1, 8)
END;

ALTER TABLE "User"
ALTER COLUMN "username" SET NOT NULL;

DROP INDEX "User_email_key";
ALTER TABLE "User"
DROP COLUMN "email";

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
ALTER TABLE "User"
ADD CONSTRAINT "User_username_format_check"
CHECK ("username" ~ '^[a-z0-9_]{1,32}$');

ALTER TABLE "AuthAuditLog"
ADD COLUMN "actorUsername" VARCHAR(32);

UPDATE "AuthAuditLog" AS audit
SET "actorUsername" = COALESCE(
  account."username",
  NULLIF(
    REGEXP_REPLACE(
      REGEXP_REPLACE(
        LOWER(SPLIT_PART(audit."actorEmail", '@', 1)),
        '[^a-z0-9_]+',
        '_',
        'g'
      ),
      '(^_+|_+$)',
      '',
      'g'
    ),
    ''
  ),
  'unknown'
)
FROM "User" AS account
WHERE audit."userId" = account."id";

UPDATE "AuthAuditLog"
SET "actorUsername" = COALESCE(
  NULLIF(
    REGEXP_REPLACE(
      REGEXP_REPLACE(
        LOWER(SPLIT_PART("actorEmail", '@', 1)),
        '[^a-z0-9_]+',
        '_',
        'g'
      ),
      '(^_+|_+$)',
      '',
      'g'
    ),
    ''
  ),
  'unknown'
)
WHERE "actorUsername" IS NULL;

ALTER TABLE "AuthAuditLog"
ALTER COLUMN "actorUsername" SET NOT NULL,
DROP COLUMN "actorEmail";
