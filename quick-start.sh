#!/bin/bash

# =============================================================================
# Quick Start Script for Secure Notes System
# =============================================================================
# This script automates the entire setup process
# =============================================================================

set -e

echo "🔒 Secure Notes System - Quick Start"
echo "===================================="
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Error: Docker is not running. Please start Docker Desktop."
    exit 1
fi

echo "✅ Docker is running"

# Check if .env exists
if [ ! -f .env ]; then
    echo "📝 Creating .env file from template..."
    cp .env.example .env
    echo "⚠️  WARNING: Please edit .env with secure passwords before production use!"
fi

# Generate SSL certificates if they don't exist
if [ ! -d ./ssl ] || [ ! -f ./ssl/ca.crt ]; then
    echo "🔐 Generating SSL certificates..."
    bash generate-ssl-certs.sh
else
    echo "✅ SSL certificates already exist"
fi

# Start services
echo "🚀 Starting Docker services..."
docker-compose down -v  # Clean start
docker-compose up -d postgres-primary

echo "⏳ Waiting for primary database to be ready..."
sleep 10

# Setup replication user
echo "👤 Creating replication user..."
docker exec -i notes_db_primary psql -U notes_admin -d notes_db <<EOF
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'replicator') THEN
        CREATE ROLE replicator WITH REPLICATION PASSWORD 'Repl1c@teP@ss' LOGIN;
    END IF;
END
\$\$;

SELECT pg_create_physical_replication_slot('replication_slot')
WHERE NOT EXISTS (
    SELECT 1 FROM pg_replication_slots WHERE slot_name = 'replication_slot'
);
EOF

# Configure pg_hba.conf
echo "🔧 Configuring replication access..."
docker exec notes_db_primary bash -c "
grep -q 'host replication replicator' /var/lib/postgresql/data/pg_hba.conf || \
echo 'host replication replicator all md5' >> /var/lib/postgresql/data/pg_hba.conf
"

# Restart primary
echo "🔄 Restarting primary database..."
docker-compose restart postgres-primary
sleep 5

# Start all services
echo "🚀 Starting all services..."
docker-compose up -d

echo "⏳ Waiting for services to be ready..."
sleep 15

# Check replication status
echo "🔍 Checking replication status..."
docker exec notes_db_primary psql -U notes_admin -d notes_db -c "SELECT application_name, state, sync_state FROM pg_stat_replication;" || echo "⚠️  Replication check failed - may need more time to connect"

# Check service health
echo ""
echo "🏥 Checking service health..."
echo "- Primary DB: $(docker ps --filter name=notes_db_primary --format '{{.Status}}')"
echo "- Replica DB: $(docker ps --filter name=notes_db_replica --format '{{.Status}}')"
echo "- Backend: $(docker ps --filter name=notes_backend --format '{{.Status}}')"
echo "- Frontend: $(docker ps --filter name=notes_frontend --format '{{.Status}}')"

echo ""
echo "✅ Setup complete!"
echo ""
echo "📋 Access the application:"
echo "   Frontend:  http://localhost:3000"
echo "   Backend:   http://localhost:3001"
echo "   Health:    http://localhost:3001/health"
echo ""
echo "👤 Test accounts:"
echo "   Username: alice    Password: password123"
echo "   Username: bob      Password: password123"
echo "   Username: admin    Password: admin123"
echo ""
echo "⚠️  IMPORTANT: Change passwords in .env before production deployment!"
echo ""
echo "📖 See README.md for detailed documentation"
