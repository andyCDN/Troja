.PHONY: run test

run:
	python -m streamlit run app.py

test:
	python -m pytest -q
	python -m py_compile app.py simulator.py
