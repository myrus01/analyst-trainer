PY ?= python

.PHONY: data test-data deps app-deps dev test build

deps:
	$(PY) -m pip install -r data-gen/requirements.txt

data:
	cd data-gen && $(PY) generate_marketplace.py && $(PY) generate_subscriptions.py

test-data:
	cd data-gen && $(PY) -m pytest -q tests

app-deps:
	cd app && npm install

dev:
	cd app && npm run dev

test: test-data
	cd app && npm test

build:
	cd app && npm run build
