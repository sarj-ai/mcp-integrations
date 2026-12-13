.PHONY: setup build check package
setup:
	npm ci --ignore-scripts --prefix packages/connector-core
	npm ci --ignore-scripts --prefix integrations/zapier
	npm ci --ignore-scripts --prefix integrations/make
build:
	npm run build --prefix packages/connector-core
	node scripts/sync-zapier-core.mjs
	node scripts/generate-make-app.mjs
check: build
	node scripts/sync-connector-contract.mjs --check
	npm test --prefix packages/connector-core
	node scripts/sync-zapier-core.mjs --check
	node scripts/generate-make-app.mjs --check
	node --test integrations/make/test/*.test.mjs
	npm test --prefix integrations/zapier
	npm run validate --prefix integrations/zapier
package: check
	npm run build --prefix integrations/zapier
