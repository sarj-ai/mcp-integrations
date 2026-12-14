.PHONY: setup check test test-host package
setup:
	npm ci --ignore-scripts
check test:
	npm test
test-host:
	npm run test:host
package: check
	npm run package
