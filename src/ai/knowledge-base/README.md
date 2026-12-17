# Assistant knowledge sources

- `products.json` is the supplied fictional product catalogue (14 products).
- `glossary.md` is the project-provided insurance glossary.
- `assistant-data.json` is a derived, searchable summary of the supplied synthetic customer-goal/profile aggregates, advisors, historical consultation slots, premium-rate-table coverage, riders, ULIP funds, mortality charges, and reference assumptions. It omits customer names, health details, and advisor contact details. An individual sample profile is only retrieved when its synthetic profile ID is asked about.
- Exact premium amounts are not derived from this knowledge bundle. A quote may be shown only when the pricing service returns a numeric quote marked with `premiumSource: "premium_rates.csv"`.

Product descriptions and the Saffron Life plans are synthetic sample data. The assistant cites the source document/product name and never treats the examples as real insurer terms.
