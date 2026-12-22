#!/bin/sh
# Runs inside the Kubo container before the daemon starts.
set -e
ipfs bootstrap rm --all
ipfs config --json Addresses.Gateway '[]'
