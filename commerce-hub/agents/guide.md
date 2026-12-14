# Commerce Hub floor covering demo

Demonstration only: no real orders, inventory confirmation, payment, or fulfillment.

## Find a floor covering

- Input: Material category or a product the user wants to inspect.
- Example: Open the catalog, select a category, and open a material card to review the demonstration price and description.
- Expected: Example: Scandinavian Oak, laminate, 1,790 RUB per square meter in this demo.
- Limits: Prices, stock status and photos are demonstration data, not a seller quote.
- Visual demo: https://safal207.github.io/test-it-python/commerce-hub/#catalog

## Preview a floor and inspect layers

- Input: One sample floor: product 2 is Scandinavian Oak.
- Example: Switch materials in the furnished room, change to before/after mode, or open the composition section and separate layers.
- Expected: An interactive illustration of floor choice, with an example layer breakdown.
- Limits: Not photo-matching for an actual room, a product data sheet, or an environmental certification.
- Visual demo: https://safal207.github.io/test-it-python/commerce-hub/room.html?product=2

## Calculate floor quantity and cost

- Input: Measured area in square meters and a selectable waste percentage.
- Example: Open the calculator for product 2, enter 20 m² and 10% reserve, then compare the required quantity and estimated cost.
- Expected: 22 m² and 39,380 RUB at the example price. A user can add the estimate to a browser-local demo cart.
- Limits: No real checkout, payment, stock reservation, fulfillment, or seller order is made.
- Visual demo: https://safal207.github.io/test-it-python/commerce-hub/?product=2#calculate
