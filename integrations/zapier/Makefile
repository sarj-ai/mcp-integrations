.PHONY: setup check package
setup:
	npm ci --ignore-scripts
check:
	npm test
	npm run validate
package: check
	npm run build
