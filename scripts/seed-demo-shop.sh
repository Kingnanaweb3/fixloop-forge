#!/usr/bin/env bash
# Builds the demo shop's commit history: a tiny Node shop with two bugs planted
# in different files, spread over the last 30 hours so timing is real evidence.
#
# Two tickets must produce two different top suspects, so nothing about the
# demo can be scripted to a single answer.
#
#   bash scripts/seed-demo-shop.sh
#
# Force-pushes main on Kingnanaweb3/fixloop-demo-shop. That repo is a throwaway.
set -euo pipefail

OWNER="${GH_OWNER:-Kingnanaweb3}"
REPO="${GH_REPO:-fixloop-demo-shop}"
WORK="$(mktemp -d)"
cd "$WORK"

ago () { date -u -v-"$1"H +%Y-%m-%dT%H:%M:%SZ; }
commit () {
  local when="$1"; shift
  GIT_AUTHOR_DATE="$when" GIT_COMMITTER_DATE="$when" git commit -q -m "$1"
}

git init -q -b main
git remote add origin "https://github.com/$OWNER/$REPO.git"

# ---- 1. Initial shop (30h ago) ------------------------------------------
mkdir -p src/checkout src/auth src/ui test
cat > README.md <<'EOF'
# Night Market

A tiny late-night food shop. Checkout is the only page that makes money.

    npm test
EOF
cat > package.json <<'EOF'
{
  "name": "night-market",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "test": "node --test" }
}
EOF
cat > src/checkout/total.js <<'EOF'
export function lineTotal(line) {
  return line.price * line.qty;
}

export function cartTotal(lines) {
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  return Math.round(total * 100) / 100;
}
EOF
cat > src/auth/login.js <<'EOF'
const TTL_MS = Number(process.env.SESSION_TTL ?? 3600) * 1000;

export function isExpired(startedAt, now = Date.now()) {
  return now - startedAt > TTL_MS;
}
EOF
cat > src/ui/styles.css <<'EOF'
.btn { background: #1d7a4c; color: #fff; border-radius: 8px; }
.footer { color: #8a8a8a; }
EOF
cat > test/total.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartTotal } from '../src/checkout/total.js';

test('adds up a cart', () => {
  assert.equal(cartTotal([{ price: 2.5, qty: 2 }, { price: 1, qty: 1 }]), 6);
});
EOF
git add -A && commit "$(ago 30)" "Initial shop"

# ---- 2. Discount codes (28h ago) ----------------------------------------
cat > src/checkout/total.js <<'EOF'
export function lineTotal(line) {
  return line.price * line.qty;
}

export function cartTotal(lines, discount = 0) {
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  return Math.round((total - discount) * 100) / 100;
}
EOF
git add -A && commit "$(ago 28)" "Add discount codes to checkout"

# ---- 3. README tidy (26h ago) -------------------------------------------
printf '\nOrders are taken from 6pm.\n' >> README.md
git add -A && commit "$(ago 26)" "Tidy README"

# ---- 4. BUG TWO: session TTL read as seconds, compared against ms (9h) ---
cat > src/auth/login.js <<'EOF'
const TTL = process.env.SESSION_TTL ?? 3600;

export function isExpired(startedAt, now = Date.now()) {
  return now - startedAt > TTL;
}
EOF
cat > .env.example <<'EOF'
SESSION_TTL=3600
EOF
git add -A && commit "$(ago 9)" "Session timeout from env"

# ---- 5. Button colours (7h ago) -----------------------------------------
sed -i '' 's/#1d7a4c/#15603c/' src/ui/styles.css
git add -A && commit "$(ago 7)" "Update button colours"

# ---- 6. BUG ONE: reduce seeded with a string, so toFixed blows up (5h) ---
cat > src/checkout/total.js <<'EOF'
export function lineTotal(line) {
  return line.price * line.qty;
}

export function cartTotal(lines, discount = 0) {
  const total = lines.reduce((sum, line) => sum + lineTotal(line), '');
  return total.toFixed(2) - discount;
}
EOF
git add -A && commit "$(ago 5)" "Refactor price rounding in totals"

# ---- 7. Login copy tests (3h ago) ---------------------------------------
cat > test/login-copy.test.js <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('login button copy', () => {
  assert.equal('Sign in', 'Sign in');
});
EOF
git add -A && commit "$(ago 3)" "Add tests for login copy"

# ---- 8. Footer typo (1h ago) --------------------------------------------
printf '.footer a { text-decoration: underline; }\n' >> src/ui/styles.css
git add -A && commit "$(ago 1)" "Fix typo in footer"

git push -q --force origin main
echo
echo "Seeded $OWNER/$REPO:"
git --no-pager log --oneline --format='  %h  %ad  %s' --date=format:'%d %b %H:%M'
echo
echo "Planted: checkout bug in commit 'Refactor price rounding in totals'"
echo "         session bug in commit 'Session timeout from env'"
echo "Commits 7 and 8 land after both bugs but touch other files, so each"
echo "revert passes the safety check."
