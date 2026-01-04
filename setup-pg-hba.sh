#!/bin/bash
set -e

# Copy pg_hba.conf after initialization
echo "Configuring pg_hba.conf for replication..."
cp /docker-entrypoint-initdb.d/03-pg_hba.conf /var/lib/postgresql/data/pg_hba.conf
chown postgres:postgres /var/lib/postgresql/data/pg_hba.conf
chmod 600 /var/lib/postgresql/data/pg_hba.conf

echo "pg_hba.conf configured!"
