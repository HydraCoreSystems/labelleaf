#!/usr/bin/env bash
# Runs the typecheck and the full test suite before prebuild, and fails the workflow when either one
# fails. Each command is its own pipeline to tee under pipefail, so a later echo cannot hide its exit
# code, and each status is recorded before anything else runs.
#
# Usage: scripts/run-test-gate.sh <report folder>
#
# The production path has no command replacement hook. As called by the workflows this script always
# runs `npx tsc --noEmit` and `npx vitest run`; TYPECHECK_CMD and TEST_CMD are unset unread, so a
# value in the environment cannot replace either command. Flagged test seam, plainly: the machinery
# test stubs `npx` itself through a temporary folder at the front of PATH. The workflows pass no
# test only argument and set no such PATH.
#
# Raw output stays in the run log, in <report folder>/typecheck.txt and tests.txt, and in the step
# summary. Every write after the two commands is fatal: the summary file, the step summary append and
# the gate file each stop the script non-zero if they cannot be written. Exit 0 only when both
# commands passed and every record was written.
set -uo pipefail

OUT="${1:-}"
if [ -z "$OUT" ]; then
  echo "usage: run-test-gate.sh <report folder>" >&2
  exit 2
fi
if ! mkdir -p "$OUT"; then
  echo "FAIL: the report folder $OUT cannot be created" >&2
  exit 1
fi

# Ignored by construction: dropped before either command is chosen, and the commands below are
# written out, never read from the environment.
unset TYPECHECK_CMD TEST_CMD

TYPECHECK_STATUS=0
TEST_STATUS=0

echo "--- typecheck: npx tsc --noEmit"
npx tsc --noEmit 2>&1 | tee "$OUT/typecheck.txt" || TYPECHECK_STATUS=$?
echo "typecheck exit: $TYPECHECK_STATUS"

echo "--- test suite: npx vitest run"
npx vitest run 2>&1 | tee "$OUT/tests.txt" || TEST_STATUS=$?
echo "tests exit: $TEST_STATUS"

# One && chain inside the compound, so a failing cat is the compound status instead of being hidden
# by a later echo, and a redirection that cannot open the file is fatal too. This script runs
# without errexit on purpose, to run both commands, so each write checks its own status.
{
  echo "### Typecheck" &&
    echo '```' &&
    cat "$OUT/typecheck.txt" &&
    echo '```' &&
    echo "### Test suite" &&
    echo '```' &&
    cat "$OUT/tests.txt" &&
    echo '```'
} > "$OUT/tests-summary.md"
SUMMARY_STATUS=$?
if [ "$SUMMARY_STATUS" -ne 0 ]; then
  echo "FAIL: $OUT/tests-summary.md could not be written" >&2
  exit 1
fi

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  if ! cat "$OUT/tests-summary.md" >> "$GITHUB_STEP_SUMMARY"; then
    echo "FAIL: the step summary could not be written" >&2
    exit 1
  fi
fi

printf 'typecheck exit %s, test suite exit %s\n' "$TYPECHECK_STATUS" "$TEST_STATUS" | tee "$OUT/tests-gate.txt"
GATE_FILE_STATUS=$?
if [ "$GATE_FILE_STATUS" -ne 0 ]; then
  echo "FAIL: $OUT/tests-gate.txt could not be written" >&2
  exit 1
fi

if [ "$TYPECHECK_STATUS" -ne 0 ] || [ "$TEST_STATUS" -ne 0 ]; then
  echo "FAIL: the typecheck or the test suite failed, so prebuild must not start" >&2
  exit 1
fi

echo "PASS: the typecheck and the full test suite both passed"
