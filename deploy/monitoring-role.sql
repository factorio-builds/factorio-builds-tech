-- Prepares a production database for a tool that reads its query statistics from outside.
-- Run it as the owner of the database, after the migrations:
--
--     psql "$DATABASE" -v ON_ERROR_STOP=1 -v password="$PASSWORD" -f deploy/monitoring-role.sql
--
-- Needs PostgreSQL 18 or later, started with shared_preload_libraries=pg_stat_statements.

-- otherwise the password of the role ends up in the statistics
SET pg_stat_statements.track_utility = off;

BEGIN;

-- not in public, which belongs to the migrations
CREATE SCHEMA IF NOT EXISTS ext;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA ext;
-- fails if the library is not loaded
SELECT count(*) AS statements FROM ext.pg_stat_statements;

-- The planner's statistics contain values from the tables, and the role can read them. Don't collect any for
-- personal data and secrets. Add new columns of that kind here and run the block again.
DO $$
DECLARE
    col text[];
BEGIN
    FOREACH col SLICE 1 IN ARRAY ARRAY[
        ['Users', 'Email'],
        ['Users', 'NormalizedEmail'],
        ['Users', 'PasswordHash'],
        ['Users', 'SecurityStamp'],
        ['Users', 'PhoneNumber'],
        ['UserClaims', 'ClaimValue'],
        ['UserLogins', 'ProviderKey'],
        ['UserLogins', 'ProviderDisplayName'],
        ['UserTokens', 'Value'],
        ['OpenIddictApplications', 'ClientSecret'],
        ['OpenIddictTokens', 'Payload'],
        ['OpenIddictTokens', 'ReferenceId']
    ] LOOP
        EXECUTE format('ALTER TABLE identity.%I ALTER COLUMN %I SET STATISTICS 0', col[1], col[2]);
        PERFORM pg_clear_attribute_stats('identity', col[1], col[2], false);
    END LOOP;
END $$;

CREATE ROLE query_monitor LOGIN PASSWORD :'password' CONNECTION LIMIT 5;
-- the text of queries from other roles
GRANT pg_monitor TO query_monitor;
-- the planner's statistics; can read every table, but not write
GRANT pg_read_all_data TO query_monitor;
ALTER ROLE query_monitor SET default_transaction_read_only = on;
ALTER ROLE query_monitor SET statement_timeout = '30s';

COMMIT;
