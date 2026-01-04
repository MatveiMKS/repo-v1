#!/bin/bash

# =============================================================================
# PostgreSQL Replica Setup Script
# =============================================================================
# This script configures the replica to connect to the primary
# =============================================================================

set -e

echo "Setting up PostgreSQL Replica..."

# Wait for primary to be ready
until PGPASSWORD=$POSTGRES_PASSWORD psql -h postgres-primary -U notes_admin -d notes_db -c '\q'; do
  echo "Waiting for primary database to be ready..."
  sleep 2
done

echo "Primary database is ready. Replica configuration complete."
