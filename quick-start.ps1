# =============================================================================
# Quick Start Script for Secure Notes System (Windows PowerShell)
# =============================================================================
# This script automates the entire setup process on Windows
# =============================================================================

Write-Host "🔒 Secure Notes System - Quick Start (Windows)" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

# Check if Docker is running
try {
    docker info | Out-Null
    Write-Host "✅ Docker is running" -ForegroundColor Green
} catch {
    Write-Host "❌ Error: Docker is not running. Please start Docker Desktop." -ForegroundColor Red
    exit 1
}

# Check if .env exists
if (-not (Test-Path .env)) {
    Write-Host "📝 Creating .env file from template..." -ForegroundColor Yellow
    Copy-Item .env.example .env
    Write-Host "⚠️  WARNING: Please edit .env with secure passwords before production use!" -ForegroundColor Yellow
}

# Generate SSL certificates if they don't exist
if (-not (Test-Path ./ssl) -or -not (Test-Path ./ssl/ca.crt)) {
    Write-Host "🔐 Generating SSL certificates..." -ForegroundColor Yellow
    Write-Host "NOTE: This requires OpenSSL. If not installed, use Git Bash to run generate-ssl-certs.sh" -ForegroundColor Yellow
    
    # Try to generate certs using OpenSSL
    $opensslPath = Get-Command openssl -ErrorAction SilentlyContinue
    if ($opensslPath) {
        bash generate-ssl-certs.sh
    } else {
        Write-Host "⚠️  OpenSSL not found. Please install OpenSSL or run in Git Bash:" -ForegroundColor Yellow
        Write-Host "   bash generate-ssl-certs.sh" -ForegroundColor White
        Write-Host ""
        Write-Host "Or use WSL:" -ForegroundColor Yellow
        Write-Host "   wsl bash generate-ssl-certs.sh" -ForegroundColor White
        exit 1
    }
} else {
    Write-Host "✅ SSL certificates already exist" -ForegroundColor Green
}

# Start services
Write-Host "🚀 Starting Docker services..." -ForegroundColor Cyan
docker-compose down -v  # Clean start
docker-compose up -d postgres-primary

Write-Host "⏳ Waiting for primary database to be ready..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

# Setup replication user
Write-Host "👤 Creating replication user..." -ForegroundColor Cyan
$sqlCommands = @"
DO `$`$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'replicator') THEN
        CREATE ROLE replicator WITH REPLICATION PASSWORD 'Repl1c@teP@ss' LOGIN;
    END IF;
END
`$`$;

SELECT pg_create_physical_replication_slot('replication_slot')
WHERE NOT EXISTS (
    SELECT 1 FROM pg_replication_slots WHERE slot_name = 'replication_slot'
);
"@

$sqlCommands | docker exec -i notes_db_primary psql -U notes_admin -d notes_db

# Configure pg_hba.conf
Write-Host "🔧 Configuring replication access..." -ForegroundColor Cyan
docker exec notes_db_primary bash -c @"
grep -q 'host replication replicator' /var/lib/postgresql/data/pg_hba.conf || echo 'host replication replicator all md5' >> /var/lib/postgresql/data/pg_hba.conf
"@

# Restart primary
Write-Host "🔄 Restarting primary database..." -ForegroundColor Cyan
docker-compose restart postgres-primary
Start-Sleep -Seconds 5

# Start all services
Write-Host "🚀 Starting all services..." -ForegroundColor Cyan
docker-compose up -d

Write-Host "⏳ Waiting for services to be ready..." -ForegroundColor Yellow
Start-Sleep -Seconds 15

# Check replication status
Write-Host "🔍 Checking replication status..." -ForegroundColor Cyan
docker exec notes_db_primary psql -U notes_admin -d notes_db -c "SELECT application_name, state, sync_state FROM pg_stat_replication;" 2>&1 | Write-Host

# Check service health
Write-Host ""
Write-Host "🏥 Checking service health..." -ForegroundColor Cyan
$primaryStatus = docker ps --filter name=notes_db_primary --format '{{.Status}}'
$replicaStatus = docker ps --filter name=notes_db_replica --format '{{.Status}}'
$backendStatus = docker ps --filter name=notes_backend --format '{{.Status}}'
$frontendStatus = docker ps --filter name=notes_frontend --format '{{.Status}}'

Write-Host "- Primary DB: $primaryStatus" -ForegroundColor White
Write-Host "- Replica DB: $replicaStatus" -ForegroundColor White
Write-Host "- Backend:    $backendStatus" -ForegroundColor White
Write-Host "- Frontend:   $frontendStatus" -ForegroundColor White

Write-Host ""
Write-Host "✅ Setup complete!" -ForegroundColor Green
Write-Host ""
Write-Host "📋 Access the application:" -ForegroundColor Cyan
Write-Host "   Frontend:  http://localhost:3000" -ForegroundColor White
Write-Host "   Backend:   http://localhost:3001" -ForegroundColor White
Write-Host "   Health:    http://localhost:3001/health" -ForegroundColor White
Write-Host ""
Write-Host "👤 Test accounts:" -ForegroundColor Cyan
Write-Host "   Username: alice    Password: password123" -ForegroundColor White
Write-Host "   Username: bob      Password: password123" -ForegroundColor White
Write-Host "   Username: admin    Password: admin123" -ForegroundColor White
Write-Host ""
Write-Host "⚠️  IMPORTANT: Change passwords in .env before production deployment!" -ForegroundColor Yellow
Write-Host ""
Write-Host "📖 See README.md for detailed documentation" -ForegroundColor Cyan
