.PHONY: setup build test check standards package
setup:
	npm ci --ignore-scripts
	npm ci --ignore-scripts --prefix extensions/call-explorer
	npm ci --ignore-scripts --prefix packages/ai-sdk-tools
	npm ci --ignore-scripts --prefix packages/connector-core
	npm ci --ignore-scripts --prefix integrations/zapier
	npm ci --ignore-scripts --prefix integrations/make
build:
	node --experimental-strip-types scripts/sync-connector-contract.mts
	npm run build --prefix packages/connector-core
	node --experimental-strip-types scripts/sync-zapier-core.mts
	node --experimental-strip-types scripts/generate-make-app.mts
standards:
	uvx --no-config --isolated --python 3.14 --from sarj-standards-bootstrap code-standards check --trust-repository-code
check: standards test
test: build
	node --experimental-strip-types scripts/sync-connector-contract.mts --check
	npm test --prefix packages/connector-core
	node --experimental-strip-types scripts/sync-zapier-core.mts --check
	node --experimental-strip-types scripts/generate-make-app.mts --check
	npx --no-install tsx --test integrations/make/test/*.test.mts
	npm test --prefix integrations/zapier
	npm run validate --prefix integrations/zapier
	npm test --prefix extensions/call-explorer
	npm run typecheck --prefix packages/ai-sdk-tools
	npm test --prefix packages/ai-sdk-tools
	npm run build --prefix packages/ai-sdk-tools
	npm run example --prefix packages/ai-sdk-tools
	npm run check:package --prefix packages/ai-sdk-tools
	node --experimental-strip-types --test integrations/windmill/test/*.test.mts
package: check
	npm run build --prefix integrations/zapier
	npm run package --prefix extensions/call-explorer
