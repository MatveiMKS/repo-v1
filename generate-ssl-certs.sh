#!/bin/bash

# =============================================================================
# SSL Certificate Generation Script for Secure Note Management System
# =============================================================================
# REFUTATION: Generates SSL/TLS certificates to encrypt data in transit
# (Corrupt Data Replication abuse case)
# =============================================================================

set -e

SSL_DIR="./ssl"
mkdir -p "$SSL_DIR"

echo "=== Generating SSL Certificates for PostgreSQL Replication ==="

# Generate CA (Certificate Authority) private key
openssl genrsa -out "$SSL_DIR/ca.key" 4096

# Generate CA certificate
openssl req -new -x509 -days 3650 -key "$SSL_DIR/ca.key" -out "$SSL_DIR/ca.crt" \
    -subj "/C=US/ST=State/L=City/O=NotesApp/OU=Security/CN=NotesAppCA"

# Generate server private key
openssl genrsa -out "$SSL_DIR/server.key" 4096

# Generate server certificate signing request
openssl req -new -key "$SSL_DIR/server.key" -out "$SSL_DIR/server.csr" \
    -subj "/C=US/ST=State/L=City/O=NotesApp/OU=Database/CN=postgres-primary"

# Sign server certificate with CA
openssl x509 -req -days 3650 -in "$SSL_DIR/server.csr" \
    -CA "$SSL_DIR/ca.crt" -CAkey "$SSL_DIR/ca.key" -CAcreateserial \
    -out "$SSL_DIR/server.crt"

# Generate client private key
openssl genrsa -out "$SSL_DIR/client.key" 4096

# Generate client certificate signing request
openssl req -new -key "$SSL_DIR/client.key" -out "$SSL_DIR/client.csr" \
    -subj "/C=US/ST=State/L=City/O=NotesApp/OU=Application/CN=notes_client"

# Sign client certificate with CA
openssl x509 -req -days 3650 -in "$SSL_DIR/client.csr" \
    -CA "$SSL_DIR/ca.crt" -CAkey "$SSL_DIR/ca.key" -CAcreateserial \
    -out "$SSL_DIR/client.crt"

# Set proper permissions
chmod 600 "$SSL_DIR"/*.key
chmod 644 "$SSL_DIR"/*.crt

echo "=== SSL Certificates Generated Successfully ==="
echo "Files created in $SSL_DIR:"
ls -lh "$SSL_DIR"

echo ""
echo "NOTE: In production, use certificates from a trusted CA!"
