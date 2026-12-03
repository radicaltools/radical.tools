---
id: "d345db00-4cb9-40e2-b014-83434e63a864"
type: "scenario"
label: "Empty matrix cell clicked"
given: "the bookstore model open on its matrix view in Designer, where the cell of the row Customer and the column Payment Provider is empty"
then: "the model has one new relation, from the element of the row (customer) to the element of the column (payments), the cell is filled and the opposite cell, the row of Payment Provider and the column of Customer, stays empty; the same click in Viewer adds nothing"
when: "the user clicks that cell"
---
