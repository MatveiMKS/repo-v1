#!/bin/bash
set -e

# This script sets up replication on the primary database
# It creates the replication user and configures the pg_hba.conf for replication

echo "Setting up replication on primary database..."

# Wait for PostgreSQL to be ready
until psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c '\q'; do
  >&2 echo "Postgres is unavailable - sleeping"
  sleep 1
done

echo "Creating replication user..."

# Create replication user with replication privileges
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    DO \$\$
    BEGIN
        IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'replicator') THEN
            CREATE ROLE replicator WITH REPLICATION PASSWORD '${REPLICATION_PASSWORD:-Repl1c@teP@ss}' LOGIN;
        END IF;
    END
    \$\$;
    
    -- Create replication slot if it doesn't exist
    SELECT pg_create_physical_replication_slot('replication_slot')
    WHERE NOT EXISTS (
        SELECT 1 FROM pg_replication_slots WHERE slot_name = 'replication_slot'
    );
EOSQL

echo "Replication setup complete!"
